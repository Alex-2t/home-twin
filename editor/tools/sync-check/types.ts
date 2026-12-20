// The shapes the sync check's parts hand to its runner (index.ts).

/**
 * What a finding is:
 * - `wrong`: the text says what the code no longer has (a button the editor does not show, a link to a heading that is
 *   gone, a feature mapped that the plan no longer has);
 * - `missing`: something the code has that the text does not tell yet (a feature in no manual page, a link to a page not
 *   written, a call to our server the README does not name, the release notes of a version).
 */
export type FindingKind = 'wrong' | 'missing';

/** One thing to fix, with where it is and what to do. */
export interface Finding {
  kind: FindingKind;
  /** The file to fix, from the repository's root. */
  file: string;
  /** The line in that file, when there is one. */
  line?: number;
  text: string;
}

/** What a check reads: the repository's root (the working tree, or a pushed commit unpacked by the pre-push hook). */
export interface CheckContext {
  root: string;
  /** The version being released (`0.8.0`), when the check runs for a release; its notes must then be written. */
  release?: string;
}

/** A feature found in the code: a field of the plan file or a step of the editor. */
export interface Feature {
  /** `Plan.roof`, `Opening.garage`, `Plan.storey.haFloor`, `step:outside`. */
  id: string;
  /** Where it is declared, from the repository's root. */
  file: string;
  line: number;
}

/** What a feature is mapped to in docs/manual/coverage.json. */
export type CoverageEntry = {kind: 'page'; page: string} | {kind: 'later'; page: string} | {kind: 'internal'};
