// Construit dist/index.mjs : tout le site (code, styles, polices, icônes) dans un seul fichier, que publish.mjs met en ligne.
//   npm run build                              → dist/index.mjs, compressé
//   node build.mjs --sortie=/tmp/site.mjs      → autre destination (contrôle local)
import { build, transform } from 'esbuild';
import { readFile } from 'node:fs/promises';

const sortie = process.argv.find((a) => a.startsWith('--sortie='))?.slice(9) || 'dist/index.mjs';

// Fichiers destinés au navigateur (assets/app.css et assets/app.js) : compressés puis embarqués comme du texte
const navigateur = {
  name: 'navigateur',
  setup(b) {
    b.onLoad({ filter: /[\\/]assets[\\/]app\.(css|js)$/ }, async ({ path }) => {
      const css = path.endsWith('.css');
      const r = await transform(await readFile(path, 'utf8'), { loader: css ? 'css' : 'js', minify: true, target: css ? undefined : 'es2020', charset: 'utf8' });
      return { contents: r.code.trim(), loader: 'text' };
    });
  },
};

await build({
  entryPoints: ['functions/index.js'], outfile: sortie, bundle: true, minify: true, platform: 'node', target: 'node24', format: 'esm', charset: 'utf8',
  loader: { '.txt': 'text', '.svg': 'text', '.woff2': 'binary', '.png': 'binary', '.ico': 'binary' }, plugins: [navigateur],
  absWorkingDir: import.meta.dirname, logLevel: 'warning',
});
console.log('construit', sortie);
