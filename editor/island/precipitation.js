import * as T from 'three';

// One small instanced quad, no per-drop matrices, textures or JS simulation.
// Most of the shower is beyond the house. Use the same depth buffer for the
// settled capture and for the full scene while the user orbits the camera.
export function precipitation(effects) {
  const plane = new T.PlaneGeometry();
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  const uniforms = {
    time: {value: 0},
    aspect: {value: 1},
    snow: {value: 0},
    night: {value: 0},
    nearDrop: {value: -5},
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time, aspect, snow, night, nearDrop;
      varying vec2 local;
      varying float opacity;
      float hash(float x) {
        x = fract(x * .1031);
        x *= x + 33.33;
        return fract(x * (x + x));
      }
      void main() {
        float i = float(gl_InstanceID) + 1.;
        float phase = hash(i);
        float depth = hash(i+1129.);
        bool flake = hash(i+2531.) < snow;
        float speed = (.7 + .6*depth) * (.8 + .39*hash(i+903.));
        float fall = time * speed * (flake ? .096 : 1.07);
        float y = 1. - fract(phase + fall);
        float drift = flake ? .023*sin(time*speed + phase*30.) + .047*fall : -.145*fall;
        float x = fract(hash(i+365.) + drift/aspect);
        vec2 size = flake ? vec2(.0022 + .0057*depth*depth) : vec2(.0018,.014 + .022*depth);
        local = position.xy*2.;
        vec2 offset = position.xy*size;
        if(!flake) offset.x += .145*offset.y;
        vec2 screen = (vec2(x,y)-.5)*2.1 + 2.*offset/vec2(aspect,1.);
        float z = mix(-110.,nearDrop,depth);
        gl_Position = vec4(screen, (projectionMatrix*vec4(0.,0.,z,1.)).z, 1.);
        opacity = (flake ? .92 : .45) * (.45+.55*depth) * (1.-.29*night);
        if (depth > .72) opacity *= .72;
      }`,
    fragmentShader: `
      varying vec2 local;
      varying float opacity;
      void main(){
        float alpha = 1.-smoothstep(.04,1.,dot(local,local));
        gl_FragColor=vec4(.91,.97,1.,alpha*opacity);
      }`,
  });
  const drops = new T.Mesh(geometry, material);
  drops.name = 'Island precipitation';
  drops.frustumCulled = false;
  drops.renderOrder = 4;
  effects.add(drops);
  return (seconds, weather, darkness, aspect, limit, interior) => {
    drops.visible = weather.precipitation > 0;
    if (!drops.visible) return;
    geometry.instanceCount = Math.round(limit * weather.precipitation * Math.min(1.4, aspect / 1.5));
    // Keep snow and rain in the sky behind a cutaway, out of the open rooms.
    uniforms.nearDrop.value = interior ? -70 : -5;
    uniforms.time.value = seconds;
    uniforms.aspect.value = aspect;
    uniforms.night.value = darkness;
    uniforms.snow.value = weather.snow;
  };
}
