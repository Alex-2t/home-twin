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

export interface ManualFinding {
  kind: 'wrong' | 'missing';
  file: string;
  line?: number;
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
}

export interface LeftOut {
  commit: string;
  text: string;
}

export interface NotesAnswer {
  claims: NoteClaim[];
  leftOut: LeftOut[];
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
