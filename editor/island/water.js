import * as T from 'three';
import {mesh, rand} from './kit.js';

// Two channels of tileable value noise. Hardware filtering averages distant
// ripples instead of letting subpixel highlights flicker on a wall screen.
function turbulence() {
  const data = new Uint8Array(128 * 128 * 2);
  let seed = 3184;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const map = new T.DataTexture(data, 128, 128, T.RGFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// One continuous surface. The longitudinal coordinate is travel time, so the
// ripples on the pond go over the lip and stretch as the current accelerates.
const channel = `
  uniform float time;
  vec3 stream(float u, float age) {
    float f = max(0., age);
    float z = .34 + 3.2 * age;
    float bank = (z + 1.64) / 2.56;
    float pool = 2.04 * sqrt(max(.0001, 1. - bank * bank));
    float width = mix(pool, 1.19, smoothstep(-.45,.04,z));
    float flight = f * f;
    float x = u * (width + .74 * flight);
    float wave = sin(12.*u + 1.3 * sin(4.5*u) + 1.9*(age-time)) + .45*sin(28.*u + 7.*(age-time));
    float lip = smoothstep(-.18,.06,age);
    x += lip * (.035 + .10 * f) * wave + .38 * flight;
    x += f * (.11*sin(6.*u+2.*time)+.07*sin(19.*age-16.*time+4.*u));
    float y = .36 - 13.*flight + .016 * wave + .012*sin(x*7.+time*2.);
    z += lip * (.16*(1.-u*u) + (.052 + .17*f)*wave);
    return vec3(x,y,z);
  }
`;

const surface = `
  uniform float time, daylight, dusk;
  uniform sampler2D eddies, shoreMap;
  varying vec2 lane, pool;
  varying float facing;
  vec2 noise(vec2 p) {return texture2D(eddies,p/128.).rg;}
  void main(){
    float u = lane.x, age = lane.y, f = max(0.,age);
    float crest = smoothstep(-.13,.085,age);
    float drop = smoothstep(.0,.64,f);
    vec2 current = vec2(u,age-time);
    vec2 swell = noise(current * vec2(4.,5.)) - .5;
    vec2 curl = noise(current * vec2(12.,10.) + swell*1.65) - .5;
    vec2 silk = noise(current * vec2(39.,19.) + swell*3. + curl*2.4);
    vec2 fine = noise(current * vec2(92.,43.) + curl*4. + silk*1.65);
    vec3 foam = mix(vec3(.52,.71,.86),vec3(.97,1.,.99),daylight);
    foam *= vec3(1.,1.-.08*dusk,1.-.16*dusk);

    // Shaded margins and reflected sky on the slower, sheltered pool.
    vec2 basin = pool * vec2(.49,.39);
    float bank = smoothstep(.54,1.,length(basin) + .08*curl.x);
    float shallows = smoothstep(.24,1.,length(basin)) + .17*swell.x;
    vec3 deep = mix(vec3(.038,.13,.21),vec3(.036,.32,.35),daylight);
    vec3 clear = mix(vec3(.07,.35,.43),vec3(.16,.69,.66),daylight);
    vec3 pond = mix(deep,clear,.14+.59*shallows+.19*curl.y);
    vec2 wave = noise(pool*vec2(3.,10.) + vec2(time*.55,-time*1.7) + curl + 1.25*swell);
    float reflection = .45*wave.x + .29*silk.y + .26*fine.x;
    vec3 sky = mix(vec3(.25,.4,.64),vec3(.64,.87,.96),daylight);
    sky = mix(sky,vec3(1.,.65,.45),dusk*.6);
    pond = mix(pond,sky,smoothstep(.28,.81,reflection)*(.25+.4*facing));
    pond *= 1.-.42*bank;
    pond += .075 * vec3(.03,.82,.67) * (1.-bank)*(.25+daylight);
    float gleam = smoothstep(.725,.92,reflection);
    pond += foam * (.54*gleam + .23*bank*smoothstep(.6,.81,silk.x));
    // Pale wakes behind the outcrops and bubbles converging at the spillway.
    float wake = smoothstep(-.68,-.05,age) * smoothstep(.48,.92,abs(u));
    float bubbles = smoothstep(.52,.84,silk.x*.57+fine.y*.43+.1*curl.y);
    float distanceToRock = texture2D(shoreMap,pool/6.+.5).r;
    float shore = (1.-smoothstep(.14,.49,distanceToRock+.14*curl.x))*(1.-crest);
    pond *= 1.-shore*.36;
    float foamLine = smoothstep(.51,.76,.47*silk.x+.33*fine.x+.2*wave.x);
    pond = mix(pond,foam,foamLine*(.14+.56*wake+.27*shore+.4*smoothstep(-.4,.02,age)));
    float froth = smoothstep(.34,.62,.36*silk.y+.5*fine.y+.22*curl.x);
    pond = mix(pond,foam,shore*(.13+.72*froth));
    float lip = smoothstep(-.23,.0,age)*(1.-smoothstep(.04,.17,age));
    pond += foam * lip * (.14 + .31*froth);

    // Separate rivulets, with deep blue-green gaps between ribbons of air.
    float vein = u + .074*swell.y + .046*curl.x + .02*silk.y;
    float channels = .5+.27*sin(vein*19.+.95*sin(vein*5.))+.16*sin(vein*43.+2.1);
    float streak = .34*channels + .27*(swell.x+.5) + .14*(curl.y+.5) + .25*silk.x;
    float broken = streak + .12*(fine.x-.5) + drop*(silk.y-.5)*.34;
    float whiteness = smoothstep(.36,.81,broken+.035*drop);
    vec3 fall = mix(clear*.89,foam,whiteness);
    fall = mix(fall,foam,.34*bubbles + .13*drop+.22*froth*lip);
    float ridge = exp(-abs(age-.035)*16.);
    fall += ridge * foam * (.04+.16*bubbles);
    float edge = abs(u) + (.15+.27*f)*swell.x + .1*curl.y;
    float fringe = 1.-smoothstep(.78-.2*f,1.,edge);
    float strands = smoothstep(.19+.32*drop,.59+.13*drop,broken);
    float core = (1.-smoothstep(.08,.65,f))*(1.-smoothstep(.35,.98,abs(u)));
    float opacity = fringe * mix(1.,.12+.80*strands+.32*core,smoothstep(.015,.42,f));
    opacity = min(1.,opacity);
    opacity *= 1.-smoothstep(.32,1.,f + .21*swell.y);
    gl_FragColor = vec4(mix(pond,fall,crest),mix(1.,opacity,crest));
  }
`;

// Bake the distance to the shoreline once instead of testing every stone in
// every fragment. Only the small neighbourhood of each stone needs work.
function shoreDistance(bank) {
  const n = 128;
  const data = new Uint8Array(n * n).fill(255);
  for (const [x, z, r] of bank) {
    const px = (x / 6 + 0.5) * n - 0.5;
    const py = (z / 6 + 0.5) * n - 0.5;
    const span = ((r + 0.65) * n) / 6;
    for (let j = Math.max(0, Math.floor(py - span)); j <= Math.min(n - 1, py + span); j++)
      for (let i = Math.max(0, Math.floor(px - span)); i <= Math.min(n - 1, px + span); i++) {
        const distance = (Math.sqrt((px - i) ** 2 + (py - j) ** 2) * 6) / n - 0.82 * r;
        data[j * n + i] = Math.min(data[j * n + i], Math.max(0, distance) * 255);
      }
  }
  const map = new T.DataTexture(data, n, n, T.RedFormat);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function waterfall(parent, x, z, bank) {
  const uniforms = {
    time: {value: 0},
    daylight: {value: 1},
    dusk: {value: 0},
    shoreMap: {value: shoreDistance(bank)},
    eddies: {value: turbulence()},
    heightPx: {value: 1},
    density: {value: 1},
  };
  const water = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader:
      channel +
      `
      varying vec2 lane, pool;
      varying float facing;
      void main(){
        lane = vec2(uv.x*2.-1.,uv.y*2.41875-1.41875);
        vec3 p = stream(lane.x,lane.y);
        pool = vec2(p.x,p.z+1.64);
        facing = 1.-abs(normalize(normalMatrix*vec3(0.,1.,0.)).z);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: surface,
  });
  const sheet = new T.PlaneGeometry(1, 1, 52, 64);
  sheet.boundingSphere = new T.Sphere(new T.Vector3(0, -6, 0), 9);
  const river = mesh(sheet, water, parent, false);
  river.position.set(x, 0, z);
  river.renderOrder = -4;

  // A single points draw for ballistic droplets and the softer, drifting spray.
  // Size uses the projected metre in both the editor and the perspective study.
  const count = 2800;
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  const points = new T.BufferGeometry();
  const attrs = new T.InterleavedBuffer(seeds, 4);
  points.setAttribute('position', new T.InterleavedBufferAttribute(attrs, 3, 0));
  points.setAttribute('drift', new T.InterleavedBufferAttribute(attrs, 1, 3));
  points.boundingSphere = sheet.boundingSphere;
  const spray = new T.Points(
    points,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader:
        channel +
        `
      uniform float heightPx, density;
      attribute float drift;
      varying float alpha, mist;
      void main(){
        mist = step(.87,drift);
        float f = fract(position.y + time*mix(.95,.64,mist));
        float u = position.x*2.-1.;
        vec3 p = stream(u,f);
        float fan = (.11+position.z*position.z)*(.08+f*1.45);
        p.x += u*fan + .42*mist*f*sin(12.*position.z+time);
        p.y += f*(1.-f)*(drift-.25)*3.8;
        p.z += .08 + f*(position.z-.33)*1.85;
        vec4 eye = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * eye;
        float px = heightPx*.5*projectionMatrix[1][1]*length(modelViewMatrix[1].xyz)/gl_Position.w;
        float size = mix(.019+.020*drift,.36+1.45*f,mist)*px;
        gl_PointSize = clamp(size,1.,mix(7.,96.,mist));
        float fade = smoothstep(0.,.08+.22*mist,f)*(1.-smoothstep(.4,.98,f));
        alpha = mix(.38*min(1.,size*size),.068*min(2.,density),mist)*fade;
      }`,
      fragmentShader: `
      uniform float daylight;
      varying float alpha, mist;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float coverage = max(0.,1.-dot(p,p));
        gl_FragColor=vec4(mix(vec3(.51,.78,.98),vec3(.95,.99,1.),daylight),
          alpha*coverage*mix(1.,coverage*coverage,mist));
      }`,
    }),
  );
  spray.position.copy(river.position);
  spray.renderOrder = -3;
  const size = new T.Vector2();
  spray.onBeforeRender = renderer => {
    uniforms.heightPx.value = renderer.getDrawingBufferSize(size).y;
  };
  parent.add(spray);
  return (t, limit = count, daylight = 1, darkness = 0) => {
    uniforms.time.value = t * 0.52;
    uniforms.daylight.value = daylight;
    uniforms.dusk.value = 1 - daylight - darkness;
    uniforms.density.value = count / Math.max(1, limit);
    points.setDrawRange(0, limit);
  };
}
