// The file roof-skeleton.js beside the bundles (build.ts builds it from this one): CGAL's straight skeleton, compiled to
// WebAssembly (the npm package @matthewjacobson/str8), as core/roof-skeleton.ts asks for it. Started as a background worker
// it builds the skeleton of the outlines it is sent, so an outline CGAL never finishes cannot freeze the page; imported on
// the page itself (where a worker cannot start) it gives the builder to call there.

import {buildFromPolygon, init} from '@matthewjacobson/str8';
import type {Point} from './types.ts';
import {firstSkeleton, type ChosenSkeleton} from './roof-shape.ts';

export {buildFromPolygon, init};

/** The outlines offered for one skeleton (SkeletonOf, core/roof-shape.ts), and the number its answer carries. */
export interface SkeletonRequest {
  id: number;
  outlines: Point[][][];
}

/** What the worker says: it is ready, it could not start, or the skeleton built (null when no outline has one). */
export type SkeletonAnswer = {ready: true} | {failed: string} | {id: number; chosen: ChosenSkeleton | null};

/** What this file needs of a worker's global scope. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<SkeletonRequest>) => void) | null;
  postMessage(answer: SkeletonAnswer, transfer?: Transferable[]): void;
}

const inWorker = 'WorkerGlobalScope' in globalThis;

if (inWorker) {
  const scope = globalThis as unknown as WorkerScope;
  init().then(
    () => scope.postMessage({ready: true}),
    (error: unknown) => scope.postMessage({failed: String(error)}),
  );
  scope.onmessage = event => {
    const {id, outlines} = event.data;
    const chosen = firstSkeleton(outlines, rings => buildFromPolygon(rings));
    // the vertices are the skeleton's own array: handed over, not copied
    const vertices = chosen?.skeleton.vertices;
    const transfer = vertices instanceof Float32Array ? [vertices.buffer as ArrayBuffer] : [];
    scope.postMessage({id, chosen}, transfer);
  };
}
