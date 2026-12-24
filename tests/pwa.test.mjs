// Le service worker doit mettre en cache tous les fichiers de l'app, sinon elle casse hors ligne.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

test('le service worker met en cache chaque fichier de l\'app', async () => {
  const sw = await readFile(join(ROOT, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]));
  const files = [
    ...(await walk(join(ROOT, 'js'))), ...(await walk(join(ROOT, 'css'))), ...(await walk(join(ROOT, 'icons'))),
  ].map((p) => relative(ROOT, p).split(sep).join('/'));
  for (const f of files) assert.ok(listed.has(f), `${f} manque dans sw.js`);
  for (const f of listed) if (f) await readFile(join(ROOT, f)); // chaque fichier listé existe
});

test('les écrans se chargent sans erreur de syntaxe', async () => {
  globalThis.navigator ??= {};
  for (const f of ['ui/screens/home.js', 'ui/screens/courses.js', 'ui/screens/play.js', 'ui/screens/round.js', 'ui/screens/analysis.js']) {
    await import(new URL(`../js/${f}`, import.meta.url));
  }
});
