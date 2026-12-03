import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, copyFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { build } from 'esbuild';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.apk': 'application/vnd.android.package-archive',
};
const assets = {};

async function addAsset(filename, url) {
  const data = await readFile(filename);
  assets[url] = {
    mime: MIME[extname(filename)] ?? 'application/octet-stream',
    base64: data.toString('base64'),
    etag: '"' + createHash('sha256').update(data).digest('hex').slice(0, 24) + '"',
    size: data.length,
  };
}

async function collect(directory, prefix = '/') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = join(directory, entry.name);
    const url = prefix + entry.name;
    if (entry.isDirectory()) {
      await collect(filename, url + '/');
      continue;
    }
    await addAsset(filename, url);
  }
}
await collect('dist/client');
try {
  await addAsset('android/releases/Paso-Clinico.apk', '/descargar/Paso-Clinico.apk');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
await build({
  entryPoints: ['worker/index.ts'],
  outfile: 'dist/server/index.js',
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  minify: true,
  define: { ASSETS: JSON.stringify(assets) },
});
await mkdir('dist/.openai', { recursive: true });
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
