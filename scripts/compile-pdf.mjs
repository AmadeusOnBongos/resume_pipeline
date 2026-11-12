#!/usr/bin/env node

/**
 * compile-pdf.mjs — LaTeX → PDF via XeLaTeX
 *
 * Usage:
 *   node scripts/compile-pdf.mjs <input.tex> <output.pdf>
 *
 * All LaTeX scratch is created under build/; only the final PDF is written to
 * the requested output path.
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

export async function compilePdf({ inputPath, outputPath, maxPages = null }) {
  inputPath = resolve(inputPath);
  outputPath = resolve(outputPath);

  await mkdir(dirname(outputPath), { recursive: true });

  const scratchDir = resolve(projectRoot, 'build');
  await mkdir(scratchDir, { recursive: true });

  const inputBasename = basename(inputPath, '.tex');
  const tmpTex = resolve(scratchDir, `${inputBasename}.tex`);
  const copiedInput = tmpTex !== inputPath;

  if (copiedInput) {
    const content = await readFile(inputPath, 'utf-8');
    await writeFile(tmpTex, content, 'utf-8');
  }

  const generatedPdf = resolve(scratchDir, `${inputBasename}.pdf`);
  const logFile = resolve(scratchDir, `${inputBasename}.log`);

  const cleanup = async () => {
    const files = [
      generatedPdf,
      logFile,
      ...['.aux', '.out', '.toc', '.xdv', '.synctex.gz', '.bbl', '.blg', '.fls', '.fdb_latexmk']
        .map(ext => resolve(scratchDir, `${inputBasename}${ext}`)),
    ];
    if (copiedInput) files.push(tmpTex);
    for (const f of files) {
      if (f === outputPath || f === inputPath) continue;
      if (await exists(f)) await unlink(f).catch(() => {});
    }
  };

  try {
    let compileStdout = '';
    try {
      const result = await execFileAsync('xelatex', [
        '-interaction=nonstopmode',
        '-halt-on-error',
        `-output-directory=${scratchDir}`,
        tmpTex,
      ], { cwd: scratchDir, timeout: 60000 });
      compileStdout = result.stdout || '';
    } catch (err) {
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

    if (!(await exists(generatedPdf))) {
      throw new Error('XeLaTeX did not produce a PDF');
    }

    if (generatedPdf !== outputPath) {
      const pdfContent = await readFile(generatedPdf);
      await writeFile(outputPath, pdfContent);
    }

    // XeLaTeX reports the true page count in its stdout/log; PDF object parsing is
    // unreliable for xdvipdfmx output. Fall back to the raw PDF scan only if needed.
    let pageCount = 0;
    const stdoutMatch = compileStdout.match(/Output written on[\s\S]*?\((\d+)\s*p\s*a\s*g\s*e\s*s?/);
    if (stdoutMatch) pageCount = Number(stdoutMatch[1]);
    if (!pageCount) {
      try {
        const logContent = await readFile(logFile, 'utf-8');
        const match = logContent.match(/Output written on[\s\S]*?\((\d+)\s*p\s*a\s*g\s*e\s*s?/);
        if (match) pageCount = Number(match[1]);
      } catch {
        /* fall through to PDF scan */
      }
    }
    if (!pageCount) {
      const pdfString = (await readFile(outputPath)).toString('latin1');
      pageCount = (pdfString.match(/\/Type\s*\/Page[^s]/g) || []).length;
    }

    if (maxPages != null && pageCount > maxPages) {
      throw new Error(`PDF has ${pageCount} pages, exceeding the ${maxPages}-page limit: ${outputPath}`);
    }

    return { outputPath, pageCount };
  } finally {
    await cleanup();
  }
}

async function main() {
  const args = process.argv.slice(2);
  let inputPath, outputPath;
  let maxPages = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--max-pages') {
      maxPages = Number(args[i + 1]);
      i += 1;
      continue;
    }
    if (arg.startsWith('--max-pages=')) {
      maxPages = Number(arg.split('=')[1]);
      continue;
    }
    if (!inputPath) inputPath = arg;
    else if (!outputPath) outputPath = arg;
  }
  if (!inputPath || !outputPath) {
    console.error('Usage: node scripts/compile-pdf.mjs <input.tex> <output.pdf> [--max-pages N]');
    process.exit(1);
  }

  const result = await compilePdf({ inputPath, outputPath, maxPages });
  console.log(`${result.outputPath} (${result.pageCount} page${result.pageCount === 1 ? '' : 's'})`);
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`compile-pdf error: ${err.message}`);
    process.exit(1);
  });
}
