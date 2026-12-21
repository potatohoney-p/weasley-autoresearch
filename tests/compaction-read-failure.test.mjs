import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import fsModule from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';
import autoresearchExtension from '../extensions/weasley-autoresearch/index.ts';
import { autoresearchSummaryPathsFor, buildAutoresearchCompactionSummary } from '../extensions/weasley-autoresearch/compaction.ts';

const log = JSON.stringify({ type: 'config', name: 'Preserved goal', metricName: 'time', bestDirection: 'lower' }) + '\n' + JSON.stringify({ run: 1, commit: 'abc1234', metric: 42, status: 'keep', description: 'baseline', timestamp: 1, metrics: {} }) + '\n';
function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'autoresearch-compaction-read-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cwd, '.auto'));
  fs.writeFileSync(path.join(cwd, '.auto', 'log.jsonl'), log);
  fs.writeFileSync(path.join(cwd, '.auto', 'prompt.md'), 'Preserve these rules.');
  fs.writeFileSync(path.join(cwd, '.auto', 'ideas.md'), 'Preserve this idea.');
  return cwd;
}
function breakSource(cwd, name) {
  const file = path.join(cwd, '.auto', name);
  const previous = fs.readFileSync(file);
  fs.unlinkSync(file); fs.mkdirSync(file);
  return () => { fs.rmdirSync(file); fs.writeFileSync(file, previous); };
}
const event = { preparation: { firstKeptEntryId: 'keep-entry', tokensBefore: 12345 } };
async function harness(cwd, active = true) {
  execFileSync('git', ['init', '--quiet'], { cwd });
  execFileSync('git', ['-c', 'user.name=Test Fixture', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '--quiet', '-m', 'fixture'], { cwd });
  const handlers = new Map(); const notices = []; const sent = [];
  let activeTools = [];
  autoresearchExtension({
    on: (name, callback) => handlers.set(name, callback),
    registerTool() {}, registerCommand() {}, registerShortcut() {}, appendEntry() {},
    getActiveTools: () => activeTools,
    setActiveTools: value => { activeTools = value; },
    sendUserMessage: value => sent.push(value),
  });
  const ctx = {
    cwd, hasUI: true, isIdle: () => true, hasPendingMessages: () => false,
    sessionManager: { getSessionId: () => cwd, getBranch: () => active ? [] : [{ type: 'custom', customType: 'weasley-autoresearch.activation', data: { version: 1, workDir: cwd, active: false } }] },
    ui: { setWidget() {}, notify: (message, level) => notices.push({ message, level }) },
  };
  await handlers.get('session_start')({}, ctx);
  return { ctx, notices, sent, handlers, compact: () => handlers.get('session_before_compact')(event, ctx) };
}

for (const name of ['log.jsonl', 'prompt.md', 'ideas.md']) {
  test(`summary refuses unreadable ${name} instead of silently omitting persisted state`, t => {
    const cwd = fixture(t); breakSource(cwd, name);
    assert.throws(() => buildAutoresearchCompactionSummary(autoresearchSummaryPathsFor(cwd)), /compaction.*source|source.*compaction/i);
    assert.equal(fs.statSync(path.join(cwd, '.auto', name)).isDirectory(), true);
  });
  test(`registered compaction cancels unreadable ${name} and retries after external repair`, async t => {
    const cwd = fixture(t); const h = await harness(cwd); const repair = breakSource(cwd, name);
    const failed = await h.compact();
    assert.deepEqual(failed, { cancel: true });
    assert.match(h.notices.at(-1).message, /compaction.*cancel/i);
    assert.equal(h.notices.at(-1).level, 'error');
    assert.deepEqual(h.sent, []);
    repair(); const result = await h.compact();
    assert.equal(result.cancel, undefined);
    assert.equal(result.compaction.firstKeptEntryId, 'keep-entry');
    assert.equal(result.compaction.tokensBefore, 12345);
    assert.match(result.compaction.summary, /Goal: Preserved goal/);
    assert.match(result.compaction.summary, /Runs so far: 1/);
    assert.match(result.compaction.summary, /Preserve these rules/);
    assert.match(result.compaction.summary, /Preserve this idea/);
    assert.equal(fs.readFileSync(path.join(cwd, '.auto', 'log.jsonl'), 'utf8'), log);
  });
}
test('absent optional files still produce a summary and inactive sessions do not override compaction', async t => {
  const cwd = fixture(t); const h = await harness(cwd, false);
  breakSource(cwd, 'log.jsonl');
  assert.equal(await h.compact(), undefined);
  fs.rmdirSync(path.join(cwd, '.auto', 'log.jsonl'));
  fs.unlinkSync(path.join(cwd, '.auto', 'prompt.md')); fs.unlinkSync(path.join(cwd, '.auto', 'ideas.md'));
  const summary = buildAutoresearchCompactionSummary(autoresearchSummaryPathsFor(cwd));
  assert.match(summary, /Runs so far: 0/);
});
test('notification failure cannot turn a canceled compaction into an unhandled extension error', async t => {
  const cwd = fixture(t); const h = await harness(cwd); breakSource(cwd, 'log.jsonl');
  h.ctx.hasUI = false;
  h.ctx.ui.notify = () => { throw new Error('notification unavailable'); };
  assert.deepEqual(await h.compact(), { cancel: true });
});

test('dangling source links are not mistaken for absent optional files', { skip: process.platform === 'win32' ? 'symlink privileges differ on Windows' : false }, t => {
  const cwd = fixture(t); const file = path.join(cwd, '.auto', 'log.jsonl');
  fs.unlinkSync(file); fs.symlinkSync('missing-log-target', file);
  assert.throws(() => buildAutoresearchCompactionSummary(autoresearchSummaryPathsFor(cwd)), /compaction source/);
  assert.equal(fs.readlinkSync(file), 'missing-log-target');
});
test('non-directory source ancestors fail explicitly rather than becoming empty history', t => {
  const cwd = fixture(t); const parent = path.join(cwd, 'not-a-directory'); fs.writeFileSync(parent, 'untouched');
  const paths = autoresearchSummaryPathsFor(cwd); paths.jsonlPath = path.join(parent, 'log.jsonl');
  assert.throws(() => buildAutoresearchCompactionSummary(paths), /compaction source/);
  assert.equal(fs.readFileSync(parent, 'utf8'), 'untouched');
});
// POSIX reports ENOTDIR for these layouts, but Windows reports ENOENT. Both
// must fail closed instead of looking like an absent optional source.
test('non-directory ancestor further up the source path fails explicitly', t => {
  const cwd = fixture(t); const parent = path.join(cwd, 'not-a-directory'); fs.writeFileSync(parent, 'untouched');
  const paths = autoresearchSummaryPathsFor(cwd); paths.jsonlPath = path.join(parent, 'missing', 'log.jsonl');
  assert.throws(() => buildAutoresearchCompactionSummary(paths), /compaction source/);
  assert.equal(fs.readFileSync(parent, 'utf8'), 'untouched');
});
test('current layout replaced by a regular file cannot fall back to legacy rules', t => {
  const cwd = fixture(t); fs.rmSync(path.join(cwd, '.auto'), { recursive: true });
  fs.writeFileSync(path.join(cwd, '.auto'), 'not a directory');
  fs.writeFileSync(path.join(cwd, 'autoresearch.md'), 'stale legacy rules');
  assert.throws(() => autoresearchSummaryPathsFor(cwd), /compaction source/);
  assert.equal(fs.readFileSync(path.join(cwd, '.auto'), 'utf8'), 'not a directory');
  assert.equal(fs.readFileSync(path.join(cwd, 'autoresearch.md'), 'utf8'), 'stale legacy rules');
});
// The tests above only reach the Windows error shape on the Windows CI job.
// Rewrite ENOTDIR to ENOENT, as Windows reports it, so every platform checks
// that the ENOENT path still fails closed. Successful calls are unchanged.
function simulateWindowsNotDirErrors(t) {
  const originals = {};
  for (const name of ['readFileSync', 'lstatSync', 'statSync']) {
    const original = originals[name] = fsModule[name];
    fsModule[name] = function (...args) {
      try { return original.apply(this, args); } catch (error) {
        if (error?.code === 'ENOTDIR') error.code = 'ENOENT';
        throw error;
      }
    };
  }
  syncBuiltinESMExports();
  t.after(() => { Object.assign(fsModule, originals); syncBuiltinESMExports(); });
}
test('simulated Windows ENOENT under a non-directory source ancestor fails explicitly', t => {
  const cwd = fixture(t); const parent = path.join(cwd, 'not-a-directory'); fs.writeFileSync(parent, 'untouched');
  const paths = autoresearchSummaryPathsFor(cwd); paths.jsonlPath = path.join(parent, 'missing', 'log.jsonl');
  simulateWindowsNotDirErrors(t);
  assert.throws(() => fs.lstatSync(paths.jsonlPath), { code: 'ENOENT' });
  assert.throws(() => buildAutoresearchCompactionSummary(paths), /compaction source/);
  assert.equal(fs.readFileSync(parent, 'utf8'), 'untouched');
});
test('simulated Windows ENOENT for a regular-file layout cannot select legacy rules', t => {
  const cwd = fixture(t); fs.rmSync(path.join(cwd, '.auto'), { recursive: true });
  fs.writeFileSync(path.join(cwd, '.auto'), 'not a directory');
  fs.writeFileSync(path.join(cwd, 'autoresearch.md'), 'stale legacy rules');
  simulateWindowsNotDirErrors(t);
  assert.throws(() => autoresearchSummaryPathsFor(cwd), /compaction source/);
  assert.equal(fs.readFileSync(path.join(cwd, 'autoresearch.md'), 'utf8'), 'stale legacy rules');
});
test('missing directory ancestors remain absent optional sources', t => {
  const cwd = fixture(t);
  const paths = autoresearchSummaryPathsFor(cwd);
  paths.jsonlPath = path.join(cwd, 'missing-directory', 'log.jsonl');
  paths.ideasPath = path.join(cwd, 'missing-directory', 'nested', 'ideas.md');
  const summary = buildAutoresearchCompactionSummary(paths);
  assert.match(summary, /Runs so far: 0/);
  assert.match(summary, /Preserve these rules/);
  assert.doesNotMatch(summary, /Preserve this idea/);
});
test('cancellation clears pending compaction continuation instead of rescheduling it on agent_end', async t => {
  const cwd = fixture(t); const h = await harness(cwd);
  t.after(() => h.handlers.get('session_shutdown')({}, h.ctx));
  await h.handlers.get('session_compact')({}, h.ctx);
  breakSource(cwd, 'log.jsonl');
  assert.deepEqual(await h.compact(), { cancel: true });
  await h.handlers.get('agent_end')({}, h.ctx);
  await new Promise(resolve => setTimeout(resolve, 900));
  assert.deepEqual(h.sent, []);
});

for (const legacy of ['autoresearch.jsonl', 'autoresearch.md', 'autoresearch.ideas.md']) {
  test(`dangling legacy ${legacy} cannot disappear during compaction path selection`, { skip: process.platform === 'win32' ? 'symlink privileges differ on Windows' : false }, t => {
    const cwd = fixture(t); fs.rmSync(path.join(cwd, '.auto'), { recursive: true });
    fs.symlinkSync('missing-target', path.join(cwd, legacy));
    assert.throws(() => buildAutoresearchCompactionSummary(autoresearchSummaryPathsFor(cwd)), /compaction source/);
    assert.equal(fs.readlinkSync(path.join(cwd, legacy)), 'missing-target');
  });
}
test('sole dangling current source prevents fallback to readable stale legacy rules', { skip: process.platform === 'win32' ? 'symlink privileges differ on Windows' : false }, t => {
  const cwd = fixture(t); fs.rmSync(path.join(cwd, '.auto'), { recursive: true }); fs.mkdirSync(path.join(cwd, '.auto'));
  fs.symlinkSync('missing-current-rules', path.join(cwd, '.auto', 'prompt.md'));
  fs.writeFileSync(path.join(cwd, 'autoresearch.md'), 'stale legacy rules');
  const paths = autoresearchSummaryPathsFor(cwd);
  assert.equal(paths.mdPath, path.join(cwd, '.auto', 'prompt.md'));
  assert.throws(() => buildAutoresearchCompactionSummary(paths), /compaction source/);
  assert.equal(fs.readFileSync(path.join(cwd, 'autoresearch.md'), 'utf8'), 'stale legacy rules');
});

test('dangling current layout directory cannot fall back to legacy rules', { skip: process.platform === 'win32' ? 'symlink privileges differ on Windows' : false }, t => {
  const cwd = fixture(t); fs.rmSync(path.join(cwd, '.auto'), { recursive: true });
  fs.symlinkSync('missing-current-directory', path.join(cwd, '.auto'));
  fs.writeFileSync(path.join(cwd, 'autoresearch.md'), 'stale legacy rules');
  assert.throws(() => autoresearchSummaryPathsFor(cwd), /compaction source/);
  assert.equal(fs.readlinkSync(path.join(cwd, '.auto')), 'missing-current-directory');
});
