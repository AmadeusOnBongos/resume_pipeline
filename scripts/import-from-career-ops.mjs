#!/usr/bin/env node

import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { copyFile, mkdir, access } from 'fs/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const srcRoot = resolve(projectRoot, '..'); // intended: when nested inside career-ops
  const mappings = [
    { from: resolve(srcRoot, 'cv.md'), to: resolve(projectRoot, 'user', 'cv.md') },
    { from: resolve(srcRoot, 'config', 'profile.yml'), to: resolve(projectRoot, 'user', 'profile.yml') },
    { from: resolve(srcRoot, 'article-digest.md'), to: resolve(projectRoot, 'user', 'article-digest.md'), optional: true }
  ];

  await mkdir(resolve(projectRoot, 'user'), { recursive: true });

  const copied = [];
  const skipped = [];

  for (const m of mappings) {
    const ok = await exists(m.from);
    if (!ok) {
      if (m.optional) { skipped.push(m.from); continue; }
      throw new Error(`Expected source file not found: ${m.from}`);
    }
    await copyFile(m.from, m.to);
    copied.push({ from: m.from, to: m.to });
  }

  console.log(JSON.stringify({ copied, skipped }, null, 2));
}

main().catch((err) => {
  console.error(`import-from-career-ops error: ${err.message}`);
  process.exit(1);
});
