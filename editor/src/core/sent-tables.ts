// The tables every lit material reads (the lamps' rooms and reach, the matrices of the shadows) are one for the whole home,
// and three.js sends them to the graphics card again with every material it draws: about 250 times a frame, and a third of all
// it sends. It remembers what it sent of single values only. Here a table is compared with what its program was sent last, and
// is sent when it differs: the picture is the same, and a frame is ready sooner.
//
// It hangs on how three.js keeps a program's uniforms. Should another version keep them otherwise, no table is found here and
// each is sent every time, as three.js does by itself.
import type * as THREE from 'three';

/** WebGL's names of what a table may be of: numbers, vectors and matrices. A picture is not: sending it also binds it. */
const FLOAT = 0x1406;
const FLOAT_VEC2 = 0x8b50;
const FLOAT_VEC3 = 0x8b51;
const FLOAT_VEC4 = 0x8b52;
const FLOAT_MAT4 = 0x8b5c;
const INT = 0x1404;
const TABLE_TYPES = new Set([FLOAT, FLOAT_VEC2, FLOAT_VEC3, FLOAT_VEC4, FLOAT_MAT4, INT]);

/** A vector or a matrix of three.js: puts its numbers into `array` from `offset` on. */
interface NumbersOwner {
  toArray(array: number[], offset: number): unknown;
}
type Table = ArrayLike<number> | ArrayLike<NumbersOwner>;

/** A program's uniform as three.js keeps it (WebGLUniforms.js); `size`: how many are in a table, a single value has none. */
export interface SentUniform {
  type?: number;
  size?: number;
  setValue(gl: unknown, value: Table, textures: unknown): void;
}

/** A program as three.js keeps it, as far as its uniforms go. */
export interface SentProgram {
  getUniforms(): {seq?: SentUniform[]};
}

const isOfNumbers = (table: Table): table is ArrayLike<number> => typeof table[0] === 'number';

const numbers: number[] = [];
/** The numbers of the table's vectors or matrices in a row; the row is used again for the next table. */
function numbersOf(table: ArrayLike<NumbersOwner>): number[] {
  numbers.length = 0;
  for (let i = 0; i < table.length; i++) table[i].toArray(numbers, numbers.length);
  return numbers;
}

/** Copies a table's numbers into `kept`. → whether any differed from what was there. */
function keep(kept: number[], table: Table): boolean {
  const values = isOfNumbers(table) ? table : numbersOf(table);
  let differs = kept.length !== values.length;
  kept.length = values.length;
  for (let i = 0; i < values.length; i++) {
    if (kept[i] === values[i]) continue;
    kept[i] = values[i];
    differs = true;
  }
  return differs;
}

function sendWhenItDiffers(uniform: SentUniform): void {
  const send = uniform.setValue;
  const sent: number[] = [];
  uniform.setValue = (gl, table, textures) => {
    if (keep(sent, table)) send.call(uniform, gl, table, textures);
  };
}

const seen = new WeakSet<SentProgram>();

/**
 * From now on the programs compiled so far are sent a table only when it differs. To be called before a frame: it looks at the
 * new programs alone, and at their uniforms only as three.js first asks for them, which waits for the program to be compiled.
 */
export function sendTablesOnce(renderer: THREE.WebGLRenderer): void {
  // three.js's own types leave out what a program's uniforms are
  const programs = (renderer.info.programs ?? []) as unknown as SentProgram[];
  for (const program of programs) {
    if (seen.has(program)) continue;
    seen.add(program);
    const {getUniforms} = program;
    program.getUniforms = () => {
      const uniforms = getUniforms.call(program);
      program.getUniforms = getUniforms;
      for (const uniform of uniforms.seq ?? [])
        if (uniform.size !== undefined && TABLE_TYPES.has(uniform.type ?? 0)) sendWhenItDiffers(uniform);
      return uniforms;
    };
  }
}
