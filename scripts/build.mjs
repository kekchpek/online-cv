import { copyFile, cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const assetLimit = 25 * 1024 * 1024;
const publicDirectories = ['assets', 'experience', 'open-source', 'projects', 'stats'];
const publicExtensions = new Set([
  '.css', '.gif', '.html', '.ico', '.jpeg', '.jpg', '.js', '.json', '.mjs', '.pdf',
  '.png', '.svg', '.txt', '.wasm', '.webp', '.woff', '.woff2',
]);

async function copyPublicDirectory(relativePath) {
  const entries = await readdir(join(root, relativePath), { withFileTypes: true });
  await mkdir(join(output, relativePath), { recursive: true });

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

    const path = `${relativePath}/${entry.name}`;
    if (entry.isDirectory()) {
      await copyPublicDirectory(path);
    } else if (entry.isFile() && publicExtensions.has(extname(entry.name))) {
      const source = join(root, path);
      const { size } = await stat(source);
      if (size > assetLimit) {
        throw new Error(`${path} exceeds the 25 MiB Cloudflare static asset limit`);
      }
      await copyFile(source, join(output, path));
    }
  }
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await copyFile(join(root, 'index.html'), join(output, 'index.html'));
await copyFile(join(root, "scripts/headers"), join(output, "_headers"));

const rootEntries = await readdir(root, { withFileTypes: true });
for (const directory of publicDirectories) {
  if (rootEntries.some((entry) => entry.name === directory && entry.isDirectory())) {
    await copyPublicDirectory(directory);
  }
}

console.log('Cloudflare static assets are ready in dist.');

// Pages counts its own assets and forwards API requests to the Worker.
const pagesOutput = join(root, 'pages', 'dist');
await rm(pagesOutput, { recursive: true, force: true });
await cp(output, pagesOutput, { recursive: true });
await copyFile(join(root, 'pages', '_routes.json'), join(pagesOutput, '_routes.json'));
const pagesWorker = join(pagesOutput, '_worker.js');
await mkdir(pagesWorker);
await copyFile(join(root, 'pages', '_worker.js'), join(pagesWorker, 'index.js'));
await copyFile(join(root, 'worker', 'traffic.mjs'), join(pagesWorker, 'traffic.mjs'));
