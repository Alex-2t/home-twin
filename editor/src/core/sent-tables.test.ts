import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {sendTablesOnce} from './sent-tables.ts';
import type {SentProgram, SentUniform} from './sent-tables.ts';

const FLOAT = 0x1406;
const FLOAT_VEC4 = 0x8b52;
const SAMPLER_2D = 0x8b5e;

/** A program whose uniforms count how often they are sent. */
class Program implements SentProgram {
  sent = 0;
  uniform: SentUniform;
  constructor(type: number, size?: number) {
    this.uniform = {type, size, setValue: () => (this.sent += 1)};
  }
  getUniforms(): {seq: SentUniform[]} {
    return {seq: [this.uniform]};
  }
  send(table: unknown): void {
    this.getUniforms().seq[0].setValue(null, table as number[], null);
  }
}

const rendererOf = (...programs: Program[]): THREE.WebGLRenderer =>
  ({info: {programs}}) as unknown as THREE.WebGLRenderer;

test('a table goes to a program once, and again only when a number in it is another', () => {
  const program = new Program(FLOAT, 3);
  sendTablesOnce(rendererOf(program));
  const reach = new Float32Array([1, 2, 3]);
  program.send(reach);
  program.send(reach);
  program.send([1, 2, 3]);
  assert.equal(program.sent, 1);
  reach[2] = 4;
  program.send(reach);
  program.send(reach);
  assert.equal(program.sent, 2);
});

test('a change within the same vectors is noticed', () => {
  const program = new Program(FLOAT_VEC4, 2);
  sendTablesOnce(rendererOf(program));
  const rooms = [new THREE.Vector4(1, 2, 3, 4), new THREE.Vector4(5, 6, 7, 8)];
  program.send(rooms);
  program.send(rooms);
  assert.equal(program.sent, 1);
  rooms[1].w = 9;
  program.send(rooms);
  assert.equal(program.sent, 2);
});

test('each program is sent the table, also one compiled later', () => {
  const [first, later] = [new Program(FLOAT, 1), new Program(FLOAT, 1)];
  sendTablesOnce(rendererOf(first));
  first.send([1]);
  sendTablesOnce(rendererOf(first, later));
  for (const program of [first, later]) {
    program.send([1]);
    program.send([1]);
    assert.equal(program.sent, 1);
  }
});

test('single values and pictures are left to three.js: sending a picture also binds it', () => {
  const [single, pictures] = [new Program(FLOAT), new Program(SAMPLER_2D, 2)];
  sendTablesOnce(rendererOf(single, pictures));
  for (const program of [single, pictures]) {
    program.send([1]);
    program.send([1]);
    assert.equal(program.sent, 2);
  }
});

test('three.js keeps its uniforms the way this hangs on', () => {
  // with another way the tables would quietly be sent every time again
  const folder = new URL('../../node_modules/three/src/renderers/webgl/', import.meta.url);
  const uniforms = readFileSync(new URL('WebGLUniforms.js', folder), 'utf8');
  const tableUniform = /class PureArrayUniform \{[\s\S]*?\n\}/.exec(uniforms)?.[0] ?? '';
  for (const own of ['this.type = activeInfo.type', 'this.size = activeInfo.size', 'this.setValue = '])
    assert.ok(tableUniform.includes(own), own);
  assert.ok(uniforms.includes('u.setValue( gl, v.value, textures )'));
  assert.ok(readFileSync(new URL('WebGLProgram.js', folder), 'utf8').includes('this.getUniforms = function'));
});
