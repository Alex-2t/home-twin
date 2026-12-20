import * as T from 'three';
// The herd crosses a plane of mist beyond the buildings. Dimensions in body units.
export function travelers(background) {
  const sky = new T.Group();
  sky.name = 'High tide';

  const crop = {value: 1};
  const twilight = {value: 1};
  const vars = {haze: {value: 0}, back: {value: null}};
  const material = new T.ShaderMaterial({
    uniforms: vars,
    vertexShader: `
   varying vec3 vN,vC;
   varying float altitude; varying vec2 screen;
   void main() {
     vec3 s=vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz));
     vN=normalize(normalMatrix*mat3(instanceMatrix)*(normal/s));
     vC=instanceColor;
     vec4 local=instanceMatrix*vec4(position,1.);
     altitude=local.y;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(local.xyz,1.); screen=gl_Position.xy*.5+.5;
   }`,
    fragmentShader: `
   varying vec3 vN,vC;
   varying float altitude; varying vec2 screen;
   uniform sampler2D back;
   uniform float haze, crop, twilight;
   void main(){
     vec3 n=normalize(vN);
     float l=dot(n,normalize(vec3(-.69,.56,.44)));
     float rim=pow(1.-max(0.,n.z),3.);
     vec3 lit=vC*(.57+.26*smoothstep(-.18,-.14,l)+.25*smoothstep(.53,.56,l));
     if(vC.g>.85)lit=vC;
     else lit=mix(lit,vec3(1.,.72,.62),rim*smoothstep(-.15,.35,l)*.78);
     vec3 mist=texture2D(back,vec2(screen.x,1.-(1.-screen.y)*crop)).rgb; float veil=1.-smoothstep(.02,2.15,altitude);
     gl_FragColor=vec4(mix(lit,mist,1.-twilight*(1.-haze)*(1.-veil)),1.);
   }`,
  });
  const orb = new T.SphereGeometry(1, 12, 8),
    distantOrb = new T.SphereGeometry(1, 8, 6),
    bone = new T.CylinderGeometry(0.73, 1, 1, 7);
  const draft = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    v = new T.Vector3(),
    tint = new T.Color();
  const sin = Math.sin,
    cos = Math.cos,
    tau = Math.PI * 2;
  function walker(size, offset, base, veil, compactOffset = offset) {
    const animal = new T.Group();
    sky.add(animal);
    const mat = material.clone();
    mat.uniforms.crop = crop;
    mat.uniforms.twilight = twilight;
    mat.uniforms.haze.value = veil;
    mat.uniforms.back.value = background;
    const batch = geo => {
      const b = new T.InstancedMesh(geo, mat, 48);
      b.instanceMatrix.setUsage(T.DynamicDrawUsage);
      b.raycast = () => {};
      b.frustumCulled = false;
      animal.add(b);
      return b;
    };
    const balls = batch(size > 0.035 ? orb : distantOrb),
      limbs = batch(bone);
    const part = (b, c, x, y, z, sx, sy, sz) => {
      draft.position.set(x, y, z);
      draft.scale.set(sx, sy, sz);
      draft.updateMatrix();
      b.setMatrixAt(b.count, draft.matrix);
      if (!b.userData.painted) b.setColorAt(b.count, tint.setHex(c, T.LinearSRGBColorSpace));
      b.count++;
    };
    const oval = (c, x, y, z, sx, sy, sz, angle = 0) => {
      draft.rotation.set(0, 0, angle);
      part(balls, c, x, y, z, sx, sy, sz);
    };
    const link = (c, x, y, z, X, Y, Z, r) => {
      v.set(X - x, Y - y, Z - z);
      const len = v.length();
      draft.quaternion.setFromUnitVectors(up, v.normalize());
      part(limbs, c, (x + X) / 2, (y + Y) / 2, (z + Z) / 2, r, len + 0.022, r);
    };
    const plum = 0x282047,
      ink = 0x1a1738,
      skin = 0x315064,
      mint = 0x77ffe3,
      melon = 0xff8c67,
      gold = 0xffe995;
    return (time, aspect, visible, editorStart) => {
      animal.visible = visible;
      if (!visible) return;
      balls.count = limbs.count = 0;
      const k = size * Math.min(1, aspect / 0.95);
      const cycle = (5.6 * size) / 0.039;
      const t = time / cycle + offset * 7.5;
      const margin = 3 * k,
        span = aspect + 2 * margin;
      const start = editorStart ?? (crop.value > 1 ? compactOffset : offset);
      const x = start * aspect - (((time * k * 2.05) / cycle) % span);
      animal.position.set(x < -margin ? x + span : x, base - (crop.value > 1 ? 0.093 : 0), veil * -1.15);
      animal.scale.setScalar(k);
      animal.rotation.y = 0.205;
      const hip = 3.45 + 0.054 * sin(2 * tau * t),
        head = hip + 1.09 + 0.108 * sin(tau * t);
      // Alternating feet, planted through 60% of the stride. Two rigid links meet at a flexing knee.
      for (const side of [-1, 1])
        for (const front of [-1, 1]) {
          const phase = (t + (front > 0 ? 0.22 : 0) + (side > 0 ? 0.5 : 0)) % 1;
          const swing = Math.max(0, (phase - 0.6) / 0.4);
          const d = 2.05 * (phase - 0.3 - swing * swing * (3 - 2 * swing));
          const z = side * 0.39,
            X = front * 0.75,
            Y = hip - 0.12;
          const foot = front * 0.92 + d,
            level = 0.105 + 0.49 * sin(Math.PI * swing) ** 2;
          const dx = foot - X,
            dy = level - Y,
            len = Math.hypot(dx, dy);
          const bend = Math.sqrt(Math.max(0, 1.785 ** 2 - (len * len) / 4)) * -front;
          const jx = (X + foot) / 2 + (dy / len) * bend,
            jy = (Y + level) / 2 - (dx / len) * bend;
          const c = side < 0 ? ink : plum;
          link(c, X, Y, z, jx, jy, z, 0.135);
          oval(c, jx, jy, z, 0.122, 0.123, 0.11);
          link(c, jx, jy, z, foot, level, z, 0.099);
          oval(c, foot - 0.059, level, z, 0.203, 0.105, 0.139);
          oval(0x55b6aa, jx, jy, z + 0.07, 0.061, 0.069, 0.055);
        }
      // Mantle, dorsal plates and trailing tendrils
      oval(plum, 0, hip, 0.01, 1.26, 0.63, 0.55, 0.015);
      oval(skin, 0.078, hip + 0.23, 0.015, 1.27, 0.56, 0.59, -0.09);
      for (let j = -3; j <= 3; j++) {
        const a = j * 0.29,
          f = 1 - Math.abs(j) / 5;
        oval(
          j % 2 ? 0x417c83 : 0x44647b,
          a,
          hip + 0.58 - 0.29 * a * a,
          0.025,
          0.184,
          0.66 * f,
          0.245,
          -a * 0.63 + 0.16,
        );
        oval(mint, a, hip + 0.13 - 0.15 * a * a, 0.566 - 0.148 * a * a, 0.053, 0.048, 0.043);
      }
      for (let j = 0; j < 2; j++) {
        let x0 = 0.97,
          y0 = hip + 0.13,
          z0 = 0.12 * j;
        for (let i = 0; i < 10; i++) {
          const ang = -0.52 + 0.65 * sin(t * tau - i * 0.43 + j * 0.39) + 0.26 * j;
          const x1 = x0 + 0.16 * cos(ang),
            y1 = y0 + 0.16 * sin(ang);
          link(plum, x0, y0, z0, x1, y1, z0, 0.056 - i * 0.003);
          x0 = x1;
          y0 = y1;
        }
        oval(j ? gold : mint, x0, y0, z0, 0.105, 0.105, 0.105);
      }
      const hx = -1.58 + 0.1 * cos(t * tau);
      link(skin, -0.83, hip + 0.21, 0, hx, head, 0, 0.385);
      oval(plum, hx - 0.094, head, 0.04, 0.62, 0.432, 0.385, 0.104);
      oval(skin, hx - 0.064, head + 0.118, 0.082, 0.591, 0.344, 0.366, 0.09);
      oval(ink, hx - 0.278, head + 0.045, 0.397, 0.16, 0.177, 0.072);
      oval(gold, hx - 0.306, head + 0.061, 0.452, 0.097, 0.116, 0.044);
      oval(ink, hx - 0.342, head + 0.064, 0.482, 0.027, 0.084, 0.022);
      for (const sign of [-1, 1]) {
        const xx = hx + sign * 0.2,
          yy = head + 0.27;
        const tip = xx + 0.4 * sign + 0.12 * sin(t * 4.73 + sign);
        link(plum, xx, yy, 0, tip, yy + 0.62, 0, 0.044);
        oval(mint, tip, yy + 0.62, 0, 0.098, 0.139, 0.096, -sign * 0.42);
        oval(melon, hx + 0.39, head + 0.21, sign * 0.19, 0.14, 0.38, 0.15, -1.03);
      }
      for (const b of [balls, limbs]) {
        b.instanceMatrix.needsUpdate = true;
        if (!b.userData.painted) {
          b.instanceColor.needsUpdate = true;
          b.userData.painted = true;
        }
      }
    };
  }
  // Keep the closest pair when the scenery budget shrinks.
  const herd = [
    walker(0.051, 0.548, 0.53, 0.23, 0.275),
    walker(0.042, 0.21, 0.545, 0.33, 0.734),
    walker(0.033, 0.425, 0.54, 0.27, 0.379),
    walker(0.03, 0.93, 0.589, 0.45),
    walker(0.026, 0.092, 0.592, 0.57),
    walker(0.022, 0.684, 0.585, 0.55),
  ];
  // In the editor the controls cover the left sky. Start the closest walker to the right of the home.
  const editorStarts = [0.91, 0.36, 0.56, 0.1, 0.76, 0.45];
  return {
    group: sky,
    draw(time, w, h, visible, count, darkness, editing, fog = 0) {
      twilight.value = T.MathUtils.smoothstep(darkness, 0, 0.45) * (1 - 0.7 * fog);
      crop.value = h / visible;
      herd.forEach((step, i) => step(time, w / visible, i < count, editing ? editorStarts[i] : undefined));
    },
  };
}
