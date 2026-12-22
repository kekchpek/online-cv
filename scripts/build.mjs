import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { GAME_DATA_PATH, GAME_PARTS_PATH, gamePartPath } from '../worker/game.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const assetLimit = 25 * 1024 * 1024;
const chunkSize = 24 * 1024 * 1024;
const publicDirectories = ['assets', 'experience', 'games', 'open-source', 'projects', 'stats'];
const publicExtensions = new Set([
  '.css', '.gif', '.html', '.ico', '.jpeg', '.jpg', '.js', '.json', '.mjs', '.pdf',
  '.png', '.svg', '.txt', '.unityweb', '.wasm', '.webp', '.woff', '.woff2',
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
        if (path === GAME_DATA_PATH.slice(1)) {
          await splitGameData(source, size);
          continue;
        }
        throw new Error(`${path} exceeds the 25 MiB Cloudflare static asset limit`);
      }
      await copyFile(source, join(output, path));
    }
  }
}

async function splitGameData(source, size) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(source)) hash.update(bytes);

  const partsDirectory = join(output, GAME_PARTS_PATH.slice(1));
  const count = Math.ceil(size / chunkSize);
  await mkdir(partsDirectory, { recursive: true });

  for (let index = 0; index < count; index += 1) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, size) - 1;
    await pipeline(
      createReadStream(source, { start, end }),
      createWriteStream(join(output, gamePartPath(index).slice(1))),
    );
  }

  const manifest = { size, count, etag: `"${hash.digest('hex')}"` };
  await writeFile(join(partsDirectory, 'manifest.json'), JSON.stringify(manifest));
  console.log(`Split the Unity data file into ${count} parts (${size} bytes).`);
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

// Pages counts its own assets. The existing Worker streams the game data,
// counts those requests, and handles the private dashboard API.
const pagesOutput = join(root, 'pages', 'dist');
await rm(pagesOutput, { recursive: true, force: true });
await cp(output, pagesOutput, {
  recursive: true,
  filter: path => path !== join(output, '_unity')
});
await copyFile(join(root, 'pages', '_routes.json'), join(pagesOutput, '_routes.json'));
const pagesWorker = join(pagesOutput, '_worker.js');
await mkdir(pagesWorker);
await copyFile(join(root, 'pages', '_worker.js'), join(pagesWorker, 'index.js'));
for (const name of ['game.mjs', 'traffic.mjs']) {
  await copyFile(join(root, 'worker', name), join(pagesWorker, name));
}
