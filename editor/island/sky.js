import * as T from 'three';
import {rand, range, halo} from './kit.js';

// Bake a cloud bank once per light preset. March down through a turbulent height field,
// comparing each sample with a second one a short distance towards the sun.
const fragment = `
varying vec2 uv0;
uniform sampler2D noiseMap;
uniform float aspect;
uniform float daylight, darkness, dawn, cover, fog;
uniform bool dream;
uniform bool compact;
float n(vec2 p){
  vec2 f=fract(p); f=f*f*(3.-2.*f);
  return texture2D(noiseMap,(floor(p)+f+.5)/256.).r;
}
float fb(vec2 p){
  float a=0.,k=.52;
  for(int i=0;i<7;i++){
    a+=k*n(p);
    p=mat2(1.74,1.09,-1.09,1.74)*p+12.3;
    k*=.49;
  }
  return a;
}
void main(){
 vec2 uv=uv0, p=vec2(uv.x*aspect,uv.y);
 vec3 zenith=mix(mix(vec3(.18,.09,.38),vec3(.09,.43,.72),daylight),vec3(.024,.035,.126),darkness);
 vec3 horizon=mix(mix(vec3(1.,.57,.48),vec3(.86,.96,1.),daylight),vec3(.28,.34,.61),darkness);
 vec3 shadow=mix(mix(vec3(.27,.15,.44),vec3(.39,.56,.76),daylight),vec3(.052,.08,.22),darkness);
 vec3 lit=mix(mix(vec3(1.,.74,.5),vec3(1.),daylight),vec3(.51,.69,.89),darkness);
 zenith=mix(zenith,vec3(.12,.28,.54),dawn);
 horizon=mix(horizon,vec3(1.,.79,.58),dawn);
 shadow=mix(shadow,vec3(.41,.36,.57),dawn);
 float gray=max(0.,cover);
 vec3 cloudLight=mix(vec3(.71,.79,.86),vec3(.19,.24,.38),darkness);
 vec3 overcast=mix(vec3(.28,.39,.53),vec3(.045,.075,.15),darkness);
 zenith=mix(zenith,overcast,gray);
 horizon=mix(horizon,cloudLight,gray);
 shadow=mix(shadow,overcast*.76,gray);
 lit=mix(lit,cloudLight,gray);
 float h=smoothstep(.45,1.04,uv.y);
 vec3 col=mix(horizon,zenith,h);
 float haze=fb(p*vec2(4.,17.)+14.);
 col=mix(col,lit,(.37+.25*cover)*smoothstep(.47,.91,haze));
 if(darkness>0.){
   vec3 twilight=col;
   float band=exp(-6.*abs(uv.y-.45*uv.x-.5));
   col+=band*vec3(.16,.12,.23)*fb(p*5.);
   vec2 grid=p*154.;
   float star=n(floor(grid));
   col+=smoothstep(.93,1.,star)*exp(-length(fract(grid)-.5)*13.)*2.;
   col=mix(twilight,col,darkness);
 }
 float transmission=1.;
 if(dream){
   vec3 before=col;
   // Stratosphere and the slant of a dusty ice ring
   float ht=smoothstep(.46,.95,p.y);
   vec2 grid = p*112.;
   float star = n(floor(grid)+15.);
   col+=vec3(.95,.86,.98)*ht*smoothstep(.88,1.,star)*exp(-length(fract(grid)-.5)*9.)*1.8;
   vec2 delta=p-(compact?vec2(aspect*.685,.635):vec2(aspect*.334,.775));
   vec2 axis=mat2(.938,-.347,.347,.938)*delta;
   vec2 q=axis/(compact?.108:.124);
   float disc=length(q);
   vec3 ice = vec3(.32,1.,.88);
   col+=ice*exp(-abs(disc-1.)*5.)*.14;
   float ring=length(vec2(q.x,q.y*5.6));
   if(disc<1.){
     vec3 norm=vec3(q,sqrt(1.-disc*disc));
     float a=dot(norm,normalize(vec3(-.83,.12,.45)));
     float detail=fb(vec2(3.*q.x,29.*q.y)+3.*fb(q*3.));
     vec3 planet=mix(vec3(.19,.105,.36),ice,smoothstep(-.27,1.,a)*(.62+.6*detail));
     planet+=ice*pow(disc,12.)*.39;
     col=mix(col,planet,.92);
     transmission=0.;
   }
   if((disc>1.||q.y<0.) && ring>1.28 && ring<2.1){
     float dust=n(vec2(ring*64.,3.));
     transmission*=.25;
     col=mix(col,mix(ice,vec3(1.,.86,.74),dust),(.42+.5*dust)*(1.-smoothstep(1.75,2.1,ring))*(1.-.8*step(1.62,ring)*step(ring,1.68)));
   }
   col=mix(before,col,smoothstep(.0,.67,darkness));
 }
 // High wisps and a deeper, backlit sea below.
 for(int layer=0;layer<2;layer++){
   vec2 q=layer==0?p*vec2(3.1,6.8)+24.:p*vec2(3.6,6.8)+4.;
   float y=layer==0?.76+.85*abs(uv.y-.75):.48+.96*(uv.y-.44);
   float bank=fb(q);
   if(layer==0)y-=.125+.22*cover;
   if(bank<y-.17)continue;
   float alpha=0.;
   vec3 sum=vec3(0.);
   for(int j=0;j<36;j++){
     float z=float(j)/35.;
     vec2 a=q+vec2(.14,.65)*z;
     float edge=fb(a)-y-1.56*(z-.45)*(z-.45);
     float density=clamp(edge*4.,0.,.95);
     if(density>0.){
       float sunLight=clamp(.55+4.*(edge-fb(a+vec2(-.067,.116))+y+1.56*(z-.45)*(z-.45))-.56*edge+.46*z,0.,1.);
       vec3 color=mix(shadow,lit,sunLight);
       sum+=(1.-alpha)*density*color;
       alpha+=(1.-alpha)*density;
       if(alpha>.99)break;
     }
   }
   float fade=layer==0?.57+.35*cover:(1.-smoothstep(.14,.69,uv.y))*.91;
   transmission*=1.-alpha*fade;
   col=col*(1.-alpha*fade)+sum*fade;
 }
 col=mix(col,cloudLight,.83*fog*(1.-.33*smoothstep(.3,1.,uv.y)));
 col*=1.-.32*dot(uv-.5,uv-.5);
 gl_FragColor=vec4(col,transmission);
}`;
export function sky(renderer, scene) {
  const bytes = Uint8Array.from({length: 65536}, () => Math.floor(rand() * 256));
  const noise = new T.DataTexture(bytes, 256, 256, T.RedFormat);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.minFilter = noise.magFilter = T.LinearFilter;
  noise.needsUpdate = true;
  const target = new T.WebGLRenderTarget(1, 1, {depthBuffer: false});
  const mat = new T.ShaderMaterial({
    fragmentShader: fragment,
    vertexShader: 'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
    uniforms: {
      compact: {value: false},
      dream: {value: false},
      daylight: {value: 0},
      dawn: {value: 0},
      cover: {value: 0},
      fog: {value: 0},
      darkness: {value: 0},
      aspect: {value: 1},
      noiseMap: {value: noise},
    },
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const bg = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        background: {value: target.texture},
        crop: {value: 1},
        aspect: mat.uniforms.aspect,
        daylight: mat.uniforms.daylight,
        orb: {value: new T.Vector4()},
        moon: {value: false},
      },
      depthWrite: false,
      depthTest: false,
      vertexShader: mat.vertexShader,
      // Only this cheap pass follows the camera. Cloud marching stays cached.
      fragmentShader: `
        varying vec2 uv0;
        uniform sampler2D background;
        uniform float crop, aspect, daylight;
        uniform vec4 orb;
        uniform bool moon;
        void main(){
          vec2 uv=vec2(uv0.x,1.-(1.-uv0.y)*crop);
          vec4 bank=texture2D(background,uv);
          vec3 col=bank.rgb;
          vec2 p=(uv-orb.xy)*vec2(aspect,1.);
          float r=length(p);
          vec3 glow=moon?vec3(.34,.56,1.):mix(vec3(1.,.46,.1),vec3(1.,.94,.8),daylight);
          vec3 disc=moon?vec3(.91,.96,1.):mix(vec3(1.,.95,.64),vec3(1.),daylight);
          float strength=moon?.19*(1.-cos(6.283185*orb.w)):1.;
          vec3 halo=glow*strength*(.31*exp(-r*3.8)+.69*exp(-r*14.));
          vec3 sky=col+halo*(1.-daylight*col);
          if(r<.044){
            if(moon){
              vec2 q=p/.043;
              vec3 normal=vec3(q,sqrt(max(0.,1.-dot(q,q))));
              float angle=orb.w*6.283185;
              float lit=smoothstep(-.035,.035,dot(normal,vec3(sin(angle),0.,-cos(angle))));
              disc=mix(col*.63,disc,lit);
            }
            sky=mix(sky,disc,1.-smoothstep(.041,.044,r));
          }
          gl_FragColor=vec4(mix(col,sky,orb.z*bank.a),1.);
        }`,
    }),
  );
  bg.frustumCulled = false;
  bg.renderOrder = -1000;
  scene.add(bg);
  const paint = (
    mode,
    width = innerWidth,
    height = innerHeight,
    dream = false,
    resolution = 1920,
    canvasHeight = height,
    sample,
  ) => {
    bg.material.uniforms.crop.value = canvasHeight / height;
    mat.uniforms.compact.value = canvasHeight > height;
    const k = Math.min(1.5, resolution / width, (resolution * 0.625) / height);
    target.setSize(Math.ceil(width * k), Math.ceil(height * k));
    mat.uniforms.aspect.value = width / height;
    mat.uniforms.cover.value = sample?.weather?.cover ?? 0;
    mat.uniforms.fog.value = sample?.weather?.fog ?? 0;
    mat.uniforms.dawn.value = sample?.dawn ?? 0;
    mat.uniforms.daylight.value = sample?.daylight ?? (mode === 1 ? 1 : 0);
    mat.uniforms.darkness.value = sample?.darkness ?? (mode === 2 ? 1 : 0);
    if (!sample)
      paint.orb(mode === 2 ? 0.148 : 0.53, [0.6, 0.79, 0.706][mode], {
        night: mode === 2,
        visibility: 1,
        phase: 0.5,
      });
    mat.uniforms.dream.value = dream;
    renderer.setRenderTarget(target);
    renderer.render(quad, new T.Camera());
    renderer.setRenderTarget(null);
    return target.texture;
  };
  paint.orb = (x, y, sample) => {
    bg.material.uniforms.orb.value.set(x, y, sample.visibility, sample.phase);
    bg.material.uniforms.moon.value = sample.night;
  };
  return paint;
}

// A wing can be just one pixel thick. Filter its curved silhouette through
// mipmaps so the tip doesn't blink as it passes between pixel centres.
function flock() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(200, 0, 0, -200, 8, 72);
  ctx.fillStyle = 'black';
  ctx.fillRect(-1, -1, 2, 2);
  ctx.fillStyle = 'white';
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(0.18, 0.31, 0.55, 0.21);
  ctx.quadraticCurveTo(0.26, 0.22, 0, -0.07);
  ctx.fill();
  const material = new T.MeshBasicMaterial({
    color: 0x392f45,
    side: T.DoubleSide,
    fog: false,
    transparent: true,
    depthWrite: false,
    alphaMap: new T.CanvasTexture(canvas),
  });
  material.forceSinglePass = true;
  const wing = new T.PlaneGeometry(0.64, 0.48).translate(0.28, 0.12, 0);
  const wings = new T.InstancedMesh(wing, material, 14);
  wings.name = 'Island birds';
  wings.frustumCulled = false;
  wings.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return wings;
}

// One batch of camera-facing billboards. Only the clock and tint change.
function cloudBank() {
  const material = new T.ShaderMaterial({
    uniforms: {time: {value: 0}, tint: {value: new T.Color()}, halo: {value: halo}},
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      varying vec2 st;
      void main() {
        st=uv;
        float i=float(gl_InstanceID);
        float a=i*2.41+time*.013;
        vec3 center=vec3((12.+mod(i,5.))*cos(a),sin(i)*1.84,13.*sin(a));
        vec4 eye=modelViewMatrix*vec4(center,1.);
        mat4 world=modelMatrix*instanceMatrix;
        eye.xy+=position.xy*vec2(length(world[0].xyz),length(world[1].xyz));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform sampler2D halo;
      uniform vec3 tint;
      varying vec2 st;
      void main(){
        gl_FragColor=vec4(tint,.49*texture2D(halo,st).a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const clouds = new T.InstancedMesh(new T.PlaneGeometry(), material, 42);
  clouds.position.y = -10.3;
  clouds.frustumCulled = false;
  const matrix = new T.Matrix4();
  for (let i = 0; i < clouds.count; i++)
    clouds.setMatrixAt(i, matrix.makeScale(range(12, 28), range(6, 15), 1));
  return clouds;
}

export function atmosphere(scene, horizon) {
  const wings = flock(),
    mist = cloudBank(),
    bird = new T.Object3D();
  if (horizon) wings.renderOrder = -100;
  (horizon ?? scene).add(wings);
  scene.add(mist);
  const fog = mist.material.uniforms.tint.value;
  const noon = new T.Color(0xd2eaff);
  const midnight = new T.Color(0x51529c);
  return (t, mode, count = 42, aspect, compact, sample) => {
    const weather = sample?.weather;
    mist.position.y = -10.3 + (weather?.fog ?? 0) * 8.2;
    mist.count = count;
    mist.material.uniforms.time.value = t;
    fog
      .setHex(0xffc2b3)
      .lerp(noon, sample?.daylight ?? (mode === 1 ? 1 : 0))
      .lerp(midnight, sample?.darkness ?? (mode === 2 ? 1 : 0));
    wings.visible = mode !== 2 && !(weather?.precipitation || weather?.fog);
    if (!wings.visible) return;
    const phase = t * 0.095;
    for (let i = 0; i < 7; i++) {
      let bank = 0;
      if (horizon) {
        const center = aspect * (0.39 + 0.26 * Math.sin(phase));
        const x = center + (i - 3) * 0.039;
        const y = (compact ? 0.61 : 0.82) + 0.038 * Math.cos(phase * 2 + i * 0.2) - Math.abs(i - 3) * 0.018;
        bird.position.set(x, y, 0);
        bank = 0.12 * Math.sin(phase * 2 + i);
        bird.scale.setScalar(0.023 + 0.005 * Math.cos(phase + i * 0.48));
      } else {
        const a = t * 0.098 + i * 0.048 + 2.15;
        bird.position.set(32 * Math.cos(a), 6 + Math.sin(i * 4) * 0.85 + Math.sin(a * 5), 32 * Math.sin(-a));
      }
      const flap = 0.28 * Math.sin(t * 4 + i * 4);
      for (let side = 0; side < 2; side++) {
        bird.rotation.set(0, side * Math.PI, bank + (side ? -flap : flap), 'ZYX');
        bird.updateMatrix();
        wings.setMatrixAt(i * 2 + side, bird.matrix);
      }
    }
    wings.instanceMatrix.needsUpdate = true;
  };
}
