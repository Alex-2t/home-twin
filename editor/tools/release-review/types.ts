// The release review's shapes: the commits it reads, the answers Claude gives back, and how one call went.

/** Which questions a run asks: one call a commit (the manual), one for the release's notes. */
export type ReviewPart = 'commits' | 'notes';

export interface ReviewOptions {
  version: string;
  ref: string;
  /** The release before; the last v* tag before `ref` when not given. */
  from: string | null;
  /** Read the checkout as it is (uncommitted pages too) instead of the committed `ref`. */
  workingTree: boolean;
  only: ReviewPart[];
  model: string;
  effort: string;
  parallel: number;
  out: string | null;
  /** Only list what would be asked. */
  list: boolean;
  /** Ask every commit anew, even one asked before with the same question (memory.ts). */
  again: boolean;
}

export interface CommitInfo {
  sha: string;
  short: string;
  /** The message's first sentence, for headings. */
  subject: string;
  message: string;
  files: string[];
  /** The commit's diff, written where Claude may read it. */
  diffFile: string;
  /** It changes only the maintainers' tooling: not asked of. */
  toolingOnly: boolean;
}

/** A line of the release's code: a file from the repository's root and its line. */
export interface CodePlace {
  file: string;
  line: number;
}

export interface ManualFinding {
  kind: 'wrong' | 'missing';
  file: string;
  line?: number;
  /** "wrong": the page's words that are false, as the page has them. */
  quote?: string;
  /** "wrong": where the code shows what it does instead. */
  code: CodePlace[];
  text: string;
}

export interface CommitAnswer {
  userFacing: boolean;
  summary: string;
  manual: ManualFinding[];
}

export interface NoteClaim {
  /** The line of the notes, as written. */
  line: string;
  verdict: 'true' | 'wrong' | 'unclear';
  /** What in the code shows it. */
  why: string;
  /** Where the code shows it. */
  code: CodePlace[];
}

export interface LeftOut {
  commit: string;
  text: string;
}

export interface NotesAnswer {
  claims: NoteClaim[];
  leftOut: LeftOut[];
}

/** The second reading of a "wrong": is what the page, or the notes' line, says false of the code. */
export interface Verdict {
  verdict: 'confirmed' | 'refuted';
  why: string;
}

/** What became of a "wrong" before it may stop the tag. */
export interface FindingCheck {
  /** Why its evidence does not hold (the words are not on the page, a line of code is not there); null when it holds. */
  unsupported: string | null;
  /** The second reading; null while not asked (its evidence did not hold, or the subscription's limit came first). */
  verification: ClaudeRun<Verdict> | null;
}

/** One `claude -p` call: its answer when it gave one, else why not. */
export interface ClaudeRun<Answer> {
  answer: Answer | null;
  error: string | null;
  /** The subscription's limit was reached: no more calls this run. */
  limitReached: boolean;
  minutes: number;
  tokens: number;
}
