import {DataTexture, LinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace} from 'three';
import type {Object3D} from 'three';

const side = 128;
const bytes = side * side * 3;

// A tiny local RGB print. No URL, EXIF, filename or full-size original in the plan.
export function validPrint(value: unknown): value is string {
  return typeof value === 'string' && value.length === (bytes / 3) * 4 && /^[A-Za-z0-9+/]+$/.test(value);
}
export async function readPrint(file: File, aspect: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d')!;
    const width = Math.min(bitmap.width, bitmap.height * aspect);
    const height = width / aspect;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(
      bitmap,
      (bitmap.width - width) / 2,
      (bitmap.height - height) / 2,
      width,
      height,
      0,
      0,
      side,
      side,
    );
    const data = ctx.getImageData(0, 0, side, side).data;
    let rgb = '';
    for (let i = 0; i < data.length; i += 4) rgb += String.fromCharCode(data[i], data[i + 1], data[i + 2]);
    return btoa(rgb);
  } finally {
    bitmap.close();
  }
}

function printPixels(kind: string, photo?: string): Uint8Array {
  if (validPrint(photo)) return Uint8Array.from(atob(photo), c => c.charCodeAt(0));
  const data = new Uint8Array(bytes);
  for (let i = 0; i < side * side; i++) {
    const x = (i % side) / side;
    const y = Math.floor(i / side) / side;
    let c = 0xf3dec2;
    if (kind === 'arches') {
      const radius = Math.hypot(x - 0.5, Math.min(0, y - 0.55));
      c = radius < 0.12 ? 0x304544 : radius < 0.25 ? 0xbd643e : radius < 0.38 ? 0xd9a151 : 0xf6ebd8;
      if (y > 0.86) c = 0xf6ebd8;
    } else {
      const forest = kind === 'alpine';
      if (Math.hypot(x - 0.69, y - 0.27) < 0.117) c = 0xe4804f;
      for (let j = 0; j < 4; j++) {
        const wave = forest ? Math.abs(Math.sin(x * 5 + j * 2)) * 0.22 : 0.038 * Math.sin(x * 7 + j * 2);
        if (y > 0.34 + j * 0.133 + wave)
          c = (forest ? [0xc89b83, 0x9c7570, 0x445954, 0x233b37] : [0xe6b175, 0x779e97, 0x416579, 0x293c58])[
            j
          ];
      }
    }
    data[i * 3] = c >> 16;
    data[i * 3 + 1] = c >> 8;
    data[i * 3 + 2] = c;
  }
  return data;
}
export function hangPrint(
  group: Object3D,
  kind: string,
  w: number,
  h: number,
  z: number,
  centre: number,
  photo?: string,
  count = 1,
  pitch = 0,
): void {
  const rgb = printPixels(kind, photo);
  const rgba = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    rgba[4 * i] = rgb[i * 3];
    rgba[4 * i + 1] = rgb[i * 3 + 1];
    rgba[4 * i + 2] = rgb[i * 3 + 2];
    rgba[4 * i + 3] = 255;
  }
  const texture = new DataTexture(rgba, side, side);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = true;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  const material = new MeshStandardMaterial({map: texture});
  material.userData.wallPrint = true;
  // Each frame shows its own crop of one shared texture. Baking combines the panes.
  for (let i = 0; i < count; i++) {
    const geometry = new PlaneGeometry(w, h);
    const uv = geometry.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setX(j, (i + uv.getX(j)) / count);
    const panel = new Mesh(geometry, material);
    panel.position.set((i - (count - 1) / 2) * pitch, centre, z);
    group.add(panel);
  }
}
