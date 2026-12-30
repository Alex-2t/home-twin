import {CEILING_RANGE} from './geometry.ts';
import type {AoUniforms} from './surfaces.ts';
import type {Room} from './types.ts';

const MIN_CEILING_METRES = CEILING_RANGE[0];
const HEIGHT_STEP_METRES = (CEILING_RANGE[1] - MIN_CEILING_METRES) / 15;

// The room mask already has the point on each lit surface in world space,
// including instanced furniture. Read the room at that point, just inside
// the visible face of a partition. Work in display colours so the same
// reading looks alike in a sunlit kitchen and by a dark bedside lamp.
export const CLIMATE_GLSL = `
  if (isOrthographic && htClimate > 0) {
    vec3 face = (vec4(geometryNormal, 0.0) * viewMatrix).xyz;
    vec2 point = (confinedPosition + face.xz * 0.045) * vec2(1.0, -1.0);
    vec2 uv = (point - htAoBox.xy) * htAoBox.zw;
    ivec2 size = textureSize(htAoB, 0);
    ivec2 pixel = clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1);
    ivec2 bytes = ivec2(texelFetch(htAoB, pixel, 0).ba * 255.0 + 0.5);
    vec3 tint = vec3(bytes.x >> 4, bytes.x & 15, bytes.y >> 4) / 15.0;
    vec3 luma = vec3(0.2126, 0.7152, 0.0722);
    float grey = dot(gl_FragColor.rgb, luma);
    float level = ((vec4(geometryPosition, 1.0) - viewMatrix[3]) * viewMatrix).y;
    vec3 tone = vec3(0.96, 0.99, 1.05) * (0.012 + 0.49 * grey);
    if (bytes.x + bytes.y > 0 && level >= -0.01 && all(greaterThanEqual(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))) {
      float ceiling = ${MIN_CEILING_METRES} + ${HEIGHT_STEP_METRES.toFixed(3)} * float(bytes.y & 15);
      float pool = 1.0 - smoothstep(0.0, ceiling, level);
      // Suppress the small colour casts of nearly grey four-bit swatches.
      vec3 colour = tint - vec3(dot(tint, luma));
      float strength = smoothstep(0.045, 0.20, length(colour));
      tone += 0.025 + 0.035 * pool + 0.055 * grey;
      tone += strength * (0.046 + colour * (0.25 + 0.46 * grey + 0.14 * pool));
      if (htClimate == 2) tone *= 1.32;
    } else if (htClimate == 2) tone *= 0.53;
    gl_FragColor.rgb = tone;
  }`;

export interface RoomLight {
  color: string;
  ceiling: number;
}

// The two faces of a partition share one material. The shading map's two spare bytes
// hold the light on each side. Four bits per channel leave four for ceiling height:
// even detached buildings at different heights get the glow at their own wall tops.
function packLight({color, ceiling}: RoomLight): number {
  const rgb = parseInt(color.slice(1), 16);
  const red = Math.round((rgb >> 16) / 17);
  const green = Math.round(((rgb >> 8) & 255) / 17);
  const blue = Math.round((rgb & 255) / 17);
  const height = Math.round((ceiling - MIN_CEILING_METRES) / HEIGHT_STEP_METRES);
  return (red << 12) | (green << 8) | (blue << 4) | height;
}

export function wallBounce(
  shading: AoUniforms,
  rooms: Room[],
  lights: ReadonlyMap<string, RoomLight> | null,
): void {
  if (!lights) return;
  const texture = shading.htAoB.value;
  const {width, height, data} = texture.image;
  const {x, y, z, w} = shading.htAoBox.value;
  if (!data || width < 2) return;
  for (let i = 2; i < data.length; i += 4) {
    data[i] = 0;
    data[i + 1] = 0;
  }
  for (const room of rooms) {
    const light = lights.get(room.id);
    if (!light || room.solid || room.polygon.length < 3) continue;
    const packed = packLight(light);
    const outline = room.polygon.map(([u, v]) => [(u - x) * z * width, (v - y) * w * height]);
    const rows = outline.map(point => point[1]);
    const firstRow = Math.max(0, Math.floor(Math.min(...rows)));
    const end = Math.min(height, Math.ceil(Math.max(...rows)));
    for (let row = firstRow; row < end; row++) {
      // Walk between pairs of edge crossings, including in a concave room.
      const crossings: number[] = [];
      const line = row + 0.5;
      for (let i = 0; i < outline.length; i++) {
        const [ax, ay] = outline[i];
        const [bx, by] = outline[(i + 1) % outline.length];
        const crosses = (ay <= line && by > line) || (by <= line && ay > line);
        if (!crosses) continue;
        crossings.push(Math.ceil(ax + ((line - ay) * (bx - ax)) / (by - ay) - 0.5));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const right = Math.min(width, crossings[i + 1]);
        for (let col = Math.max(0, crossings[i]); col < right; col++) {
          const at = (row * width + col) * 4;
          data[at + 2] = packed >> 8;
          data[at + 3] = packed & 255;
        }
      }
    }
  }
  texture.needsUpdate = true;
}
