#!/usr/bin/env node

/**
 * compile-pdf.mjs — LaTeX → PDF via XeLaTeX
 *
 * Usage:
 *   node scripts/compile-pdf.mjs <input.tex> <output.pdf>
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFile, writeFile, mkdir, access, unlink } from 'fs/promises';
import { resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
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

export async function compilePdf({ inputPath, outputPath }) {
  inputPath = resolve(inputPath);
  outputPath = resolve(outputPath);

  await mkdir(dirname(outputPath), { recursive: true });

  const tmpDir = dirname(outputPath);
  const inputBasename = basename(inputPath, '.tex');
  const tmpTex = resolve(tmpDir, `${inputBasename}.tex`);

  if (tmpTex !== inputPath) {
    const content = await readFile(inputPath, 'utf-8');
    await writeFile(tmpTex, content, 'utf-8');
  }

  try {
    await execFileAsync('xelatex', [
      '-interaction=nonstopmode',
      '-halt-on-error',
      `-output-directory=${tmpDir}`,
      tmpTex,
    ], { cwd: tmpDir, timeout: 60000 });
  } catch (err) {
    const logFile = resolve(tmpDir, `${inputBasename}.log`);
    let logContent = '';
    try { logContent = await readFile(logFile, 'utf-8'); } catch {}

    const fatalLines = logContent.split('\n').filter(l => /^!/.test(l.trim()));
    if (fatalLines.length > 0) {
      throw new Error(`XeLaTeX compilation failed:\n${fatalLines.join('\n')}`);
    }

    const stderr = err.stderr || '';
    const stdout = err.stdout || '';
    const combined = (stderr + stdout).split('\n').filter(l => /^!/.test(l.trim()));
    if (combined.length > 0) {
      throw new Error(`XeLaTeX compilation failed:\n${combined.join('\n')}`);
    }

    throw new Error(`XeLaTeX failed: ${err.message}`);
  }

  const generatedPdf = resolve(tmpDir, `${inputBasename}.pdf`);
  if (!(await exists(generatedPdf))) {
    throw new Error('XeLaTeX did not produce a PDF');
  }

  if (generatedPdf !== outputPath) {
    const pdfContent = await readFile(generatedPdf);
    await writeFile(outputPath, pdfContent);
  }

  const auxFiles = ['.aux', '.log', '.out', '.toc'];
  for (const ext of auxFiles) {
    const f = resolve(tmpDir, `${inputBasename}${ext}`);
    if (await exists(f)) await unlink(f).catch(() => {});
  }
  if (generatedPdf !== outputPath && await exists(generatedPdf)) {
    await unlink(generatedPdf).catch(() => {});
  }

  return { outputPath };
}

async function main() {
  const args = process.argv.slice(2);
  let inputPath, outputPath;
  for (const arg of args) {
    if (!inputPath) inputPath = arg;
    else if (!outputPath) outputPath = arg;
  }
  if (!inputPath || !outputPath) {
    console.error('Usage: node scripts/compile-pdf.mjs <input.tex> <output.pdf>');
    process.exit(1);
  }

  const result = await compilePdf({ inputPath, outputPath });
  console.log(result.outputPath);
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`compile-pdf error: ${err.message}`);
    process.exit(1);
  });
}
