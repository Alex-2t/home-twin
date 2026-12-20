import {build} from 'esbuild';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const result = await build({
  absWorkingDir: process.cwd(),
  entryPoints: ['main.js'],
  bundle: true,
  minify: true,
  write: false,
  loader: {'.webp': 'dataurl', '.css': 'text'},
  target: 'es2022',
  legalComments: 'inline',
});
mkdirSync('../dist/island', {recursive: true});
writeFileSync(
  '../dist/island/index.html',
  readFileSync('index.html', 'utf8').replace(
    '<!-- bundle -->',
    () => '<script>' + result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  ),
);
