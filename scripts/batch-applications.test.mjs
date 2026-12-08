import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import yaml from 'js-yaml';
import { finish, initialize, record } from './batch-applications.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('batch logs survive scratch changes and enforce ordered, complete document bundles', async () => {
  // All fixtures, including pretend final PDFs and batch logs, remain under build/.
  // No real application workflow, output/ copy, or archive operation is invoked.
  await mkdir(resolve(root, 'build'), { recursive: true });
  const scratch = await mkdtemp(resolve(root, 'build', 'batch-helper-test-'));
  const outputs = resolve(scratch, 'output');
  const input = resolve(scratch, 'job-links.txt');
  const resultPath = resolve(scratch, 'result.json');
  const reportPath = resolve(scratch, 'report.json');
  const urls = [
    'https://example.test/unavailable',
    'https://example.test/industry',
    'https://example.test/industry',
    'https://example.test/academic',
    'https://example.test/cv-only',
  ];
  const original = `\uFEFF# comment\r\n\r\nnot-a-url\r\n${urls.join('\r\n')}\r\n`;
  await writeFile(input, original);
  const first = await initialize({ input, 'output-root': outputs });
  const run = resolve(root, first.run);
  const second = await initialize({ input, 'output-root': outputs });
  assert.equal(second.run, `${first.run}-2`, 'same-day runs must not overwrite existing bundles');
  assert.equal(first.entries.length, 6);
  assert.equal(first.entries[0].status, 'failed');
  assert.equal(first.entries[2].url, first.entries[3].url, 'duplicates must remain separate ordered inputs');

  const readResults = async () => JSON.parse(await readFile(resolve(run, 'batch-results.json'), 'utf8'));
  const put = async (value) => {
    await writeFile(resultPath, JSON.stringify(value));
    return record({ run, result: resultPath });
  };
  await assert.rejects(() => finish({ run }), /pending/);
  await assert.rejects(() => put({ index: 3, status: 'failed', reason: 'wrong order', attempts: '1' }), /input order/);
  await put({ index: 2, status: 'failed', reason: 'Two fetch attempts failed', attempts: '2 fetch attempts' });
  assert.equal((await readResults()).entries[1].reason, 'Two fetch attempts failed');

  const cv = resolve(outputs, 'CV-fixture-role-2026-12-08.pdf');
  const letter = resolve(outputs, 'Cover-Letter-fixture-role-2026-12-08.pdf');
  // Deliberately synthetic: these test bundling/signature checks, not a PDF renderer.
  await writeFile(cv, '%PDF-1.4\nsynthetic CV fixture\n%%EOF');
  await writeFile(letter, '%PDF-1.4\nsynthetic letter fixture\n%%EOF');
  await writeFile(reportPath, JSON.stringify({ pageCount: 2, keywordCoveragePct: 75, pdf: { path: cv } }));
  const success = { index: 3, status: 'success', workflow: 'industry', title: 'Fixture — Engineer', cv, report: reportPath, attempts: 'Normal stages', note: 'Cover letter optional; documents validated in fixture' };
  await assert.rejects(() => put(success), /expected letter/);
  assert.deepEqual((await readdir(run)).sort(), ['batch-log.md', 'batch-results.json'], 'missing letters must not leave a bundled CV');
  await assert.rejects(() => put({ ...success, letter: resolve(outputs, 'missing.pdf') }), /ENOENT/);
  assert.equal((await readResults()).entries[2].status, 'pending');
  await writeFile(reportPath, JSON.stringify({ pageCount: 3, pdf: { path: cv } }));
  await assert.rejects(() => put({ ...success, letter }), /pageCount/);
  await writeFile(reportPath, JSON.stringify({ pageCount: 2, pdf: { path: letter } }));
  await assert.rejects(() => put({ ...success, letter }), /matching successful CV report/);
  await writeFile(reportPath, JSON.stringify({ pageCount: 2, keywordCoveragePct: 75, pdf: { path: cv } }));
  await writeFile(letter, 'not a PDF');
  await assert.rejects(() => put({ ...success, letter }), /Not a PDF/);
  await writeFile(letter, '%PDF-1.4\nsynthetic letter fixture\n%%EOF');
  const recorded = await put({ ...success, letter });
  assert.equal(recorded.nextIndex, 4, 'processing continues after a failed item');
  assert.equal(recorded.files.length, 2);
  // Changing the next job's scratch result must not alter a previous durable result.
  await writeFile(resultPath, '{}');
  assert.equal((await readResults()).entries[2].status, 'success');
  const duplicate = await put({ ...success, index: 4, letter });
  assert.ok(duplicate.files.every((file) => file.endsWith('-2.pdf')));
  assert.equal(await readFile(resolve(run, recorded.files[0]), 'utf8'), await readFile(cv, 'utf8'));
  assert.equal(await readFile(resolve(run, duplicate.files[0]), 'utf8'), await readFile(cv, 'utf8'));

  const motivation = resolve(outputs, 'Motivation-Letter-fixture-role-2026-12-08.pdf');
  await writeFile(motivation, '%PDF-1.4\nsynthetic motivation fixture\n%%EOF');
  await assert.rejects(() => put({ ...success, index: 5, workflow: 'academic', letter }), /selected letter type/);
  await put({ ...success, index: 5, workflow: 'academic', letter: motivation });
  await assert.rejects(() => put({ ...success, index: 6, workflow: 'cv-only', note: '' }), /omission reason/);
  await put({ ...success, index: 6, workflow: 'cv-only', note: 'User explicitly requested CV-only' });
  const done = await finish({ run });
  assert.equal(done.succeeded, 4);
  assert.equal(done.failed, 2);
  const log = await readFile(resolve(run, 'batch-log.md'), 'utf8');
  assert.ok(log.includes('Status: complete'));
  assert.ok(log.indexOf('2. **FAILED**') < log.indexOf('3. **SUCCESS**'));
  assert.ok(log.includes('motivation letter'));
  assert.equal(await readFile(input, 'utf8'), original, 'input list must be untouched');
  await assert.rejects(() => put({ ...success, index: 3, letter }), /already complete/);

  const empty = resolve(scratch, 'empty.txt');
  await writeFile(empty, '# no links\n\n');
  const before = await readdir(outputs);
  await assert.rejects(() => initialize({ input: empty, 'output-root': outputs }), /empty/);
  assert.deepEqual(await readdir(outputs), before, 'empty input must not create another folder');
  await assert.rejects(() => initialize({ input, 'output-root': resolve(root, 'user', 'not-an-output-folder') }), /Custom output roots/);

  // Exercise the same CLI used by the agent, without any real applications.
  const cli = spawnSync(process.execPath, ['scripts/batch-applications.mjs', 'status', '--run', run], { cwd: root, encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).status, 'complete');
});

test('project permissions allow every routine batch command without widening shell access', async () => {
  const config = JSON.parse(await readFile(resolve(root, 'opencode.json'), 'utf8'));
  assert.equal(config.permission.skill['batch-applications'], 'allow');
  assert.equal(config.permission.bash['*'], 'ask', 'preserve the existing default');
  const globMatch = (pattern, command) => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(command);
  const commands = [
    'node scripts/state.mjs',
    'node scripts/batch-applications.mjs preflight',
    'node scripts/batch-applications.mjs init --input "job-links.txt"',
    'node scripts/batch-applications.mjs record --run "output/2026-12-08" --result "build/batch-item-result.json"',
    'node scripts/batch-applications.mjs status --run "output/2026-12-08"',
    'node scripts/batch-applications.mjs finish --run "output/2026-12-08"',
    'npm run clean:build',
    'node scripts/run.mjs --company "Example" --role "Engineer" --url "https://example.test" --quiet',
    'node scripts/run.mjs --continue --cover-letter --quiet',
    'node scripts/run.mjs --continue --motivation --quiet',
    'node scripts/run.mjs --continue --skip-cover-letter --quiet',
    'node scripts/validate-cover-letter.mjs build/cover-letter-example.txt',
    'node scripts/validate-motivation-letter.mjs build/motivation-letter-example.txt',
    '$env:Path = "C:\\Users\\haris\\AppData\\Local\\Programs\\MiKTeX\\miktex\\bin\\x64;" + $env:Path; node scripts/run.mjs --continue --cover-letter --quiet',
  ];
  for (const command of commands) {
    let action;
    for (const [pattern, permission] of Object.entries(config.permission.bash)) {
      if (globMatch(pattern, command)) action = permission;
    }
    assert.equal(action, 'allow', command);
  }
  const profile = yaml.load(await readFile(resolve(root, 'user/profile.yml'), 'utf8'));
  assert.equal(profile.preferences.role_selection.always_include.length, 3);
  assert.ok(profile.preferences.role_selection.conditional.every((rule) => rule.role && rule.include_when_jd_mentions.length));
});
