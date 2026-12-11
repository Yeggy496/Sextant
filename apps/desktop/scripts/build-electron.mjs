import { build } from 'esbuild';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

await build({
  entryPoints: [path.join(root, 'electron/main.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: path.join(root, 'dist-electron/main.cjs'),
  external: ['electron', 'mammoth', 'xlsx', 'pdfjs-dist'],
  alias: {
    '@sextant/core': path.resolve(root, '../../packages/core/src/index.ts')
  },
  sourcemap: true
});

await build({
  entryPoints: [path.join(root, 'electron/preload.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: path.join(root, 'dist-electron/preload.cjs'),
  external: ['electron'],
  sourcemap: true
});

console.log('[esbuild] Built Electron main.cjs & preload.cjs');
