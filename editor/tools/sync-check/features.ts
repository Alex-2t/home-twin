// The features the manual has to tell of, read from the code rather than kept in a list by hand (a list kept by hand is
// one more thing to forget): every field of the plan file (types.ts, the same part plan-format.test.ts guards) and every
// step of the editor (src/editor/modes/).
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type {Feature} from './types.ts';

const TYPES_FILE = 'editor/src/core/types.ts';
const MODES_FOLDER = 'editor/src/editor/modes';
// the part of types.ts that is the plan file (as in plan-format.test.ts)
const PLAN_FILE_FROM = '// ---------- the plan file: rooms and openings ----------';
const PLAN_FILE_TO = "// ---------- what the plan's geometry gives back ----------";

/** Every feature of the code under `root`: the plan file's fields, then the editor's steps. */
export function codeFeatures(root: string): Feature[] {
  return [...planFields(root), ...editorSteps(root)];
}

/**
 * The plan file's fields as `Type.field`, and a field of an inline shape inside one as `Type.field.inner`
 * (`Plan.storey.haFloor`), so a field added deep in the plan is found too.
 */
export function planFields(root: string): Feature[] {
  const source = fs.readFileSync(path.join(root, TYPES_FILE), 'utf8');
  const start = source.indexOf(PLAN_FILE_FROM);
  const end = source.indexOf(PLAN_FILE_TO);
  if (start < 0 || end <= start) {
    throw new Error(`${TYPES_FILE} no longer has the lines “${PLAN_FILE_FROM}” and “${PLAN_FILE_TO}”`);
  }
  const file = ts.createSourceFile(TYPES_FILE, source, ts.ScriptTarget.Latest, true);
  const features: Feature[] = [];
  const lineOf = (node: ts.Node): number => file.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  // a union of shapes ({id; type?: undefined} | {id; type: 'entities'; …}) names a field more than once
  const seen = new Set<string>();

  const addMembers = (prefix: string, members: ts.NodeArray<ts.TypeElement>): void => {
    for (const member of members) {
      if (!ts.isPropertySignature(member)) continue;
      const id = `${prefix}.${member.name.getText(file)}`;
      if (!seen.has(id)) features.push({id, file: TYPES_FILE, line: lineOf(member)});
      seen.add(id);
      if (member.type) addInlineShapes(id, member.type);
    }
  };
  // an inline shape anywhere in a field's type: {…}, {…}[], Record<string, {…}>, {…} | null
  const addInlineShapes = (prefix: string, node: ts.Node): void => {
    if (ts.isTypeLiteralNode(node)) {
      addMembers(prefix, node.members);
      return;
    }
    ts.forEachChild(node, child => addInlineShapes(prefix, child));
  };

  for (const statement of file.statements) {
    const inPlanFile = statement.getStart() > start && statement.getStart() < end;
    if (!inPlanFile) continue;
    if (ts.isInterfaceDeclaration(statement)) {
      addMembers(statement.name.text, statement.members);
    } else if (ts.isTypeAliasDeclaration(statement)) {
      addInlineShapes(statement.name.text, statement.type);
    }
  }
  return features;
}

/** The editor's steps as `step:<name>`, one per file of src/editor/modes/. */
export function editorSteps(root: string): Feature[] {
  const folder = path.join(root, MODES_FOLDER);
  return fs
    .readdirSync(folder)
    .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .sort()
    .map(name => ({id: `step:${name.replace(/\.ts$/, '')}`, file: `${MODES_FOLDER}/${name}`, line: 1}));
}
