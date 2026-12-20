// The shapes the release check's steps hand to its runner (index.ts).

/** How a step went: `warn` is something to look at that does not stop the release, `skip` a step not run. */
export type StepStatus = 'pass' | 'fail' | 'warn' | 'skip';

/** What a step found: its status and a line for each thing it checked or found. */
export interface StepResult {
  status: StepStatus;
  lines: string[];
}

/** What every step reads. */
export interface ReleaseContext {
  /** The version being released, without the v: `0.8.0`. */
  version: string;
  /** The checkout the check was started in. */
  repository: string;
  /** The commit being released (HEAD), unpacked: the steps build and test this, not the working tree. */
  tree: string;
  /** Where the release's files go: the zip, the Home Assistant configs. */
  workFolder: string;
}

/** A finished zip of the release, as release.yml makes it. */
export interface ReleaseZip {
  file: string;
  /** The frontend's build id (build.json): the integration serves the files at /home_twin_static/<build>/. */
  build: string;
}

/** The answer of a command run to its end. */
export interface CommandResult {
  code: number;
  output: string;
}
