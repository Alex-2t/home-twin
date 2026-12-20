import * as T from 'three';

// Only the projection's vertical offset changes as the island floats. Capture the
// actual house once per settled view, then translate its color AND depth together.
// Depth lets spray, mist and airflow cross in front of or behind the house.
export function islandCache({renderer, scene, camera}, effects) {
  const size = new T.Vector2();
  const clear = new T.Color();
  const projection = new T.Matrix4();
  const aa = renderer.getContext().getContextAttributes()?.antialias;
  const uniforms = {
    colorMap: {value: null},
    depthMap: {value: null},
    shift: {value: 0},
    crop: {value: 1},
    tap: {value: new T.Vector2()},
  };
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      defines: aa ? {SMOOTH_CAPTURE: 1} : {},
      transparent: true,
      premultipliedAlpha: true,
      toneMapped: false,
      vertexShader: `
      varying vec2 st;
      uniform float shift, crop;
      void main() {
        st = vec2(uv.x, .5 + (uv.y - .5 - shift) * crop);
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
      fragmentShader: `
      varying vec2 st;
      uniform sampler2D colorMap, depthMap;
      uniform vec2 tap;
      void main() {
        #ifdef SMOOTH_CAPTURE
        vec2 flip = vec2(tap.x, -tap.y);
        gl_FragColor = .25 * (texture2D(colorMap, st + tap) + texture2D(colorMap, st - tap)
                            + texture2D(colorMap, st + flip) + texture2D(colorMap, st - flip));
        #else
        gl_FragColor = texture2D(colorMap, st);
        #endif
        gl_FragDepth = texture2D(depthMap, st).r;
      }`,
    }),
  );
  quad.frustumCulled = false;
  quad.renderOrder = -50;
  quad.visible = false;
  effects.add(quad);

  let target;
  let valid = false;
  // Powered furniture stays in its original parent for raycasts and lighting.
  // A spare camera layer draws only moving appliances, lights and scenery.
  const moving = [];
  const channel = 31;
  const include = o => {
    if (!o.layers.isEnabled(channel)) moving.push(o.layers);
  };
  function release() {
    valid = false;
    moving.length = 0;
    target?.dispose();
    target = undefined;
    uniforms.colorMap.value = uniforms.depthMap.value = null;
  }
  function capture(lift, running) {
    moving.length = 0;
    const hidden = [];
    if (running.size) {
      effects.traverse(include);
      scene.traverseVisible(o => {
        if (o.isLight) include(o);
      });
      for (const item of running) {
        if (!item.visible) continue;
        item.traverse(include);
        hidden.push(item);
        item.visible = false;
      }
    }
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    projection.copy(camera.projectionMatrix);
    // Keep a strip above and below the viewport for close zooms. Remove the
    // current lift from the capture, without changing ray casting between frames.
    const p = camera.projectionMatrix.elements;
    p[5] *= uniforms.crop.value;
    p[13] = (p[13] - lift) * uniforms.crop.value;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    effects.visible = false;
    try {
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      valid = true;
    } finally {
      renderer.setRenderTarget(null);
      renderer.setClearColor(clear, alpha);
      effects.visible = true;
      for (const item of hidden) item.visible = true;
      camera.projectionMatrix.copy(projection);
      camera.projectionMatrixInverse.copy(projection).invert();
    }
  }
  function render(lift, settled, running) {
    if (!settled) {
      valid = false;
      renderer.render(scene, camera);
      return;
    }
    renderer.getDrawingBufferSize(size);
    // One slightly larger capture instead of a persistent 4x MSAA framebuffer
    // and resolve buffers. Bound the extra color + depth storage to ~34 MB.
    const padded = size.y + 2 * Math.ceil(size.y * 0.01);
    const scale = aa ? Math.min(1.5, Math.sqrt(4200000 / (size.x * padded))) : 1;
    const w = Math.ceil(size.x * scale);
    const h = Math.ceil(padded * scale);
    if (target && (target.width !== w || target.height !== h)) release();
    if (!w || !h || w * h > 4300000 || Math.max(w, h) > renderer.capabilities.maxTextureSize) {
      renderer.render(scene, camera);
      return;
    }
    if (!target) {
      target = new T.WebGLRenderTarget(w, h, {
        depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType),
        colorSpace: renderer.outputColorSpace,
        internalFormat: 'RGBA8',
      });
      // Three's display-target path preserves the canvas tone mapping and sRGB
      // shaders. RGBA8 stores the already encoded result without a second transfer.
      target.isXRRenderTarget = true;
      uniforms.colorMap.value = target.texture;
      uniforms.depthMap.value = target.depthTexture;
    }
    if (!valid) {
      uniforms.crop.value = size.y / padded;
      const offset = aa ? 0.23 : 0;
      uniforms.tap.value.set(offset / size.x, offset / padded);
      capture(lift, running);
    }
    uniforms.shift.value = lift / 2;
    quad.visible = true;
    const mask = camera.layers.mask;
    try {
      if (running.size) {
        for (const layers of moving) layers.enable(channel);
        camera.layers.set(channel);
        renderer.render(scene, camera);
      } else renderer.render(effects, camera);
    } finally {
      for (const layers of moving) layers.disable(channel);
      camera.layers.mask = mask;
      quad.visible = false;
    }
  }
  return {render, release};
}
