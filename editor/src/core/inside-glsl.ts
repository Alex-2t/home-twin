// The shaders' part of the light in the home seen at eye level (bounce-light.ts): the light that comes back from the walls, the
// floor and the furniture, the lamps' shadows, and the reflections of the room one is in. It is in every lit material all the
// time (room-light-mask.ts puts it there), behind htInside: 0 from above, where nothing of it is worked out, 1 inside. A
// material of its own for the view from inside would have to be compiled as one comes in, seconds with nothing moving.

/** How many lamps and windows cast shadows at once. */
export const REACH_LAYERS = 24;
/** How far a lamp's shadow map reaches, metres. */
export const REACH_METRES = 16;

/** Where a direction lies on a lamp's square map (an octahedron laid open, straight down in its middle), and back. */
export const OCTAHEDRON_GLSL = `
vec2 htSquareOf(vec3 way){
  way/=abs(way.x)+abs(way.y)+abs(way.z);
  vec2 at=way.xz;
  if(way.y>0.0)at=(1.0-abs(way.zx))*vec2(way.x>=0.0?1.0:-1.0,way.z>=0.0?1.0:-1.0);
  return at*0.5+0.5;}
vec3 htWayOf(vec2 square){
  vec2 at=square*2.0-1.0;
  vec3 way=vec3(at.x,abs(at.x)+abs(at.y)-1.0,at.y);
  if(way.y>0.0)way.xz=(1.0-abs(way.zx))*vec2(way.x>=0.0?1.0:-1.0,way.z>=0.0?1.0:-1.0);
  return normalize(way);}
`;

/**
 * The light's grids and the lamps' shadow maps, read at a spot of the home (three.js's metres). A space's grid holds, for each
 * of red, green and blue, the average light that comes to a point and which way most of it comes; how much of it a side facing
 * some way takes is Geomerics' reconstruction: never negative, and as sharp as one lamp's when it all comes from one.
 */
export const LIGHT_GRIDS_GLSL = `
uniform highp sampler3D htBounce;
uniform highp sampler2D htSpaces;
uniform highp sampler2DArray htReach;
uniform vec4 htSpacesBox;
uniform vec4 htBounceSize;
uniform vec2 htLayers;
uniform vec4 htReachLamp[${REACH_LAYERS}];
uniform vec4 htReachShade[${REACH_LAYERS}];
${OCTAHEDRON_GLSL}
// the space a spot is in: its grid's first point, its size packed in one number (negative: none), and its own number
vec4 htSpaceAt(vec3 spot){return texture(htSpaces,(vec2(spot.x,-spot.z)-htSpacesBox.xy)*htSpacesBox.zw);}
bool htGridAt(vec3 spot,vec4 space,out vec3 at){
  if(space.z<0.0)return false;
  vec3 size=vec3(mod(space.z,1024.0),mod(floor(space.z/1024.0),64.0),floor(space.z/65536.0));
  vec2 cell=clamp((vec2(spot.x,-spot.z)-space.xy)*htBounceSize.w,vec2(0.0),size.yz-1.0);
  float layer=clamp((spot.y-htLayers.x)*htLayers.y,0.0,htBounceSize.z-1.0);
  at=vec3((size.x+cell.x+0.5)/htBounceSize.x,(cell.y+0.5)/htBounceSize.y,(layer+0.5)/(3.0*htBounceSize.z));
  return true;}
float htTaken(vec4 light,vec3 side){
  float mean=max(light.x,1e-6);
  float most=min(length(light.yzw),mean);
  if(most<1e-6)return mean;
  float even=(1.0-most/mean)/(1.0+most/mean);
  float sharp=1.0+2.0*most/mean;
  float towards=clamp(0.5+0.5*dot(side,light.yzw)/length(light.yzw),0.0,1.0);
  return mean*(even+(1.0-even)*(sharp+1.0)*pow(towards,sharp));}
// the light a side takes from all round, as three.js counts irradiance; mean: how light it is there, whichever way one faces
vec3 htBounced(vec3 at,vec3 side,out float mean){
  vec4 red=texture(htBounce,at);
  vec4 green=texture(htBounce,at+vec3(0.0,0.0,1.0/3.0));
  vec4 blue=texture(htBounce,at+vec3(0.0,0.0,2.0/3.0));
  mean=dot(vec3(red.x,green.x,blue.x),vec3(0.2126,0.7152,0.0722));
  return 3.14159265*vec3(htTaken(red,side),htTaken(green,side),htTaken(blue,side));}
// how much of a lamp's light gets to a spot: past what stands in its way, and out of its own shade
float htReached(int lamp,vec3 spot){
  vec3 way=spot-htReachLamp[lamp].xyz;
  float far=length(way);
  way/=max(far,1e-4);
  vec4 kept=texture(htReach,vec3(htSquareOf(way),float(lamp)));
  // how far it gets that way and how much that differs close by, each kept in two parts: a half float is too coarse for one
  float gets=kept.x+kept.y;
  float squared=kept.z+kept.w;
  float at=(far-0.02)/${REACH_METRES.toFixed(1)};
  float share=1.0;
  if(at>gets){
    float spread=max(squared-gets*gets,2e-7);
    float beyond=at-gets;
    share=clamp((spread/(spread+beyond*beyond)-0.22)/0.78,0.0,1.0);
  }
  vec4 shade=htReachShade[lamp];
  if(shade.w>0.0){
    float up=smoothstep(shade.x-0.16,shade.x+0.13,way.y);
    float down=smoothstep(shade.y-0.16,shade.y+0.13,-way.y);
    share*=mix(shade.z,shade.w,max(up,down));
  }
  return share;}
`;

/**
 * How the home seen at eye level is developed, as a film is: the dark a little deeper, and the light by a lamp or in a window
 * going over into white softly (Hajime Uchimura's curve). From above it is three.js's, which keeps every colour as it is.
 */
export const FILM_GLSL = `
vec3 htFilmed(vec3 seen){
  // a little of the colour goes, as in a photo: a red wall by a lamp is not a red lamp
  vec3 light=mix(vec3(dot(seen,vec3(0.2126,0.7152,0.0722))),seen,0.9);
  const float SLOPE=1.02,TOE=0.2,LINE=0.34,DEEP=1.28;
  const float END=TOE+(1.0-TOE)*LINE/SLOPE;
  const float LAST=TOE+(1.0-TOE)*LINE;
  vec3 deep=TOE*pow(max(light,vec3(0.0))/TOE,vec3(DEEP));
  vec3 middle=TOE+SLOPE*(light-TOE);
  vec3 high=1.0-(1.0-LAST)*exp(-SLOPE/(1.0-LAST)*(light-END));
  vec3 low=1.0-smoothstep(vec3(0.0),vec3(TOE),light);
  vec3 top=step(vec3(END),light);
  return clamp(deep*low+middle*(1.0-low-top)+high*top,0.0,1.0);}
`;

/** For the lit materials: before three.js's own functions. */
export const INSIDE_PARS_GLSL = `
uniform float htInside;
uniform float htFilm;
uniform float htGlow;
uniform float htUsedTo;
uniform vec3 htWhite;
${LIGHT_GRIDS_GLSL}
${FILM_GLSL}
// the room the reflections were taken in: its box, where they were taken, and how light it was there
uniform vec3 htRoomMin;
uniform vec3 htRoomMax;
uniform vec4 htRoomAt;
vec3 htSpot;
vec3 htSide;
vec3 htFace;
float htShare;
vec3 htRoomLight;
float htRoomMean;
float htLampShare(float mask,int lamp){
  if(htInside<=0.0||lamp<0)return mask;
  return mix(mask,htReached(lamp,htSpot+htFace*0.03),htInside);}
// a lamp shines as far as it does: from above its light is kept near it
float htLampRange(float range,int lamp){
  if(htInside<=0.0||lamp<0)return range;
  return htInside>=1.0?0.0:range/(1.0-htInside);}
// the way to look into the reflections taken in the middle of the room, for a mirror that is not there
vec3 htFromRoomMiddle(vec3 way){
  if(htShare<=0.0)return way;
  vec3 from=clamp(htSpot,htRoomMin+0.01,htRoomMax-0.01);
  vec3 safe=mix(vec3(1e-4),way,step(vec3(1e-4),abs(way)));
  vec3 reach=max((htRoomMax-from)/safe,(htRoomMin-from)/safe);
  vec3 seen=from+way*min(min(reach.x,reach.y),reach.z);
  return normalize(mix(way,normalize(seen-htRoomAt.xyz),htShare));}
// a dull thing in a dark corner does not shine as one in the middle of the room does; a mirror there still shows the room
float htShineShare(float roughness){
  if(htShare<=0.0)return 1.0;
  float here=clamp(htRoomMean/max(htRoomAt.w,1e-4),0.0,1.6);
  return mix(1.0,mix(1.0,here,smoothstep(0.05,0.45,roughness)),htShare);}
`;

/** Where the fragment is and which way it faces, before the lights. */
export const INSIDE_SPOT_GLSL = `
    htShare=0.0;
    if(htInside>0.0){
      htSpot=((vec4(geometryPosition,1.0)-viewMatrix[3])*viewMatrix).xyz;
      htSide=normalize((vec4(geometryNormal,0.0)*viewMatrix).xyz);
      // the side as it stands, without its grain: the grain would tear the edges of light and shade
      htFace=normalize((vec4(nonPerturbedNormal,0.0)*viewMatrix).xyz);
      // taken a little before the side: a wall's face belongs to the room it faces
      vec3 before=htSpot+htFace*0.09;
      vec3 at;
      if(htGridAt(before,htSpaceAt(before),at)){
        htShare=htInside;
        htRoomLight=htBounced(at,htSide,htRoomMean);
      }
    }
`;

/** After three.js's own ambient light: in its place, the light that comes back in the room. */
export const INSIDE_AMBIENT_GLSL = `
#if defined( RE_IndirectDiffuse )
    irradiance*=1.0-htShare;
#endif
`;

/**
 * What shines itself (a lampshade, a screen) is made to look lit on the picture, however dark that is developed for the light
 * there is: from above it always is developed the same.
 */
export const INSIDE_GLOW_GLSL = `
#include <emissivemap_fragment>
    totalEmissiveRadiance*=mix(1.0,htGlow,htInside);
`;
/** A lampshade is no lamp: cloth or glass with one in it, lightest where one looks straight at it, its colour to be seen. */
export const INSIDE_SHADE_GLSL = `
#include <emissivemap_fragment>
    if(htInside>0.0){
      float straight=abs(dot(normal,normalize(vViewPosition)));
      float most=max(max(totalEmissiveRadiance.r,totalEmissiveRadiance.g),max(totalEmissiveRadiance.b,1e-4));
      vec3 cloth=pow(totalEmissiveRadiance/most,vec3(1.7))*min(most,1.0);
      totalEmissiveRadiance=mix(totalEmissiveRadiance,cloth*htGlow*(0.2+0.42*straight*straight),htInside);
    }
`;

/** A sheer curtain, before its light: seen along its folds there is more cloth to look through. */
export const INSIDE_SHEER_GLSL = `
    if(htInside>0.0){
      float through=1.0/max(abs(dot(normal,normalize(vViewPosition))),0.22);
      diffuseColor.a=mix(diffuseColor.a,1.0-pow(1.0-diffuseColor.a,through),htInside);
    }
`;
/** And after it: the light that falls on its other side, the window's, comes through. */
export const INSIDE_SHEER_LIGHT_GLSL = `
#include <lights_fragment_end>
    if(htShare>0.0){
      vec3 behind;
      float mean;
      if(htGridAt(htSpot,htSpaceAt(htSpot),behind))
        reflectedLight.indirectDiffuse+=htBounced(behind,-htSide,mean)*BRDF_Lambert(material.diffuseColor)*(0.55*htShare);
    }
`;

// How much of what is lighter than the light the eye is used to is made even, spot by spot.
const EVENED_GLARE = 0.55;
/** Before the picture is developed the eye takes the light of the room it is in for white, more or less. */
export const INSIDE_WHITE_GLSL = `
#if defined( TONE_MAPPING )
    gl_FragColor.rgb*=mix(vec3(1.0),htWhite,htInside);
    // an eye looking through a door into a lighter room sees what is there, where a film shows white
    if(htShare>0.0)
      gl_FragColor.rgb*=mix(1.0,pow(max(htRoomMean/htUsedTo,1.0),-${EVENED_GLARE}),htShare);
    vec3 htFilmSeen=htFilm>0.0?htFilmed(gl_FragColor.rgb*toneMappingExposure):vec3(0.0);
#include <tonemapping_fragment>
    gl_FragColor.rgb=mix(gl_FragColor.rgb,htFilmSeen,htFilm);
#endif
`;

/** three.js's lights_fragment_maps with the room's light and its reflections in place of the studio's. */
export function insideMaps(chunk: string): string {
  return replaced(chunk, [
    [
      'iblIrradiance += getIBLIrradiance( geometryNormal );',
      'iblIrradiance += getIBLIrradiance( geometryNormal ) * ( 1.0 - htShare );\n if ( htShare > 0.0 ) iblIrradiance += htRoomLight * htShare;',
    ],
    ['radiance += iblRadiance;', 'radiance += iblRadiance * htShineShare( material.roughness );'],
    [
      'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );',
      'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * htShineShare( material.clearcoatRoughness );',
    ],
  ]);
}

/** three.js's envmap_physical_pars_fragment looking into the reflections from where the fragment is. */
export function insideReflections(chunk: string): string {
  const looked = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );';
  return replaced(chunk, [[looked, `${looked}\n reflectVec = htFromRoomMiddle( reflectVec );`]]);
}

function replaced(chunk: string, changes: Array<[string, string]>): string {
  let changed = chunk;
  for (const [from, to] of changes) {
    if (!changed.includes(from)) throw new Error('Unsupported Three.js shader: ' + from);
    changed = changed.replace(from, to);
  }
  return changed;
}
