import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, checkHistory } from './catalog.mjs';
import { compatibility, parse } from './.sdk/dist/sdk.js';

const original = await build();

test('official views report missing capabilities in both modes', () => {
  const caps = parse('capabilities', readFileSync('.sdk/examples/capabilities.json'));
  for (const mode of ['local', 'hybrid']) {
    for (const [view, permission] of Object.entries({
      controller: 'controller.input', player: 'player.sd', signal: 'signal.wifi', subghz: 'signal.subghz',
    })) {
      const {manifest} = original.releases.find(r => r.manifest.id === 'io.github.gl0wa.' + view);
      const reasons = compatibility(manifest, {...caps, mode});
      assert.deepEqual(reasons, view === 'subghz' ? ['Missing capability ' + permission] : []);
      assert.deepEqual(compatibility(manifest, {...caps, mode, permissions: [permission]}), []);
    }
  }
});

const dice = JSON.parse(readFileSync('.sdk/examples/dice.fcp.json'));
dice.manifest.source = 'https://github.com/example/dice';
const path = 'dice.fcp.json';
const pkg = 'public/' + path;
const pin = {revision: 'a'.repeat(40), path: 'apps/dice.fcp.json'};

function writeJSON(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function modifyJSON(file, change) {
  const data = JSON.parse(readFileSync(file));
  change(data);
  writeJSON(file, data);
}

// Only the capability test and initial validation use the released catalog.
function fixture(name, run) {
  test(name, async t => {
    const cwd = process.cwd();
    const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
    const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'));
    try {
      process.chdir(dir);
      mkdirSync('public');
      writeJSON(pkg, dice);
      writeJSON('provenance.json', {[path]: pin});
      const index = await build({write: true});
      await run(index);
      assert.equal(fetch.mock.callCount(), 0);
    } finally {
      process.chdir(cwd);
      rmSync(dir, {recursive: true, force: true});
    }
  });
}

function git(...args) {
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {encoding: 'utf8'}).trim();
}

function snapshot() {
  git('add', 'public', 'provenance.json');
  git('commit', '-qm', 'Synthetic publication');
  return git('rev-parse', 'HEAD');
}

fixture('protect catalog identity and app ownership across upgrades', previous => {
  for (const [field, value] of Object.entries({
    id: 'org.example.other', publisher: 'Other', source: 'https://github.com/example/other',
  })) {
    assert.throws(() => checkHistory({...previous, [field]: value}, previous), /Catalog .* change/);
  }
  const next = structuredClone(previous);
  const release = next.releases[0];
  release.sha256 = '0'.repeat(64);
  assert.throws(() => checkHistory(next, previous), /Reused version/);
  release.manifest.version = '0.99.99';
  assert.throws(() => checkHistory(next, previous), /Downgrade/);
  release.manifest.version = '2.0.0';
  checkHistory(next, previous);
  release.manifest.author = 'Other';
  assert.throws(() => checkHistory(next, previous), /Author change/);
  release.manifest.author = dice.manifest.author;
  release.manifest.source = 'https://github.com/example/other';
  assert.throws(() => checkHistory(next, previous), /Source change/);
});

fixture('freeze the entire release record even when the digest is unchanged', previous => {
  for (const change of [
    r => { r.size++; },
    r => { r.path = 'renamed.fcp.json'; },
    r => { r.manifest.description = 'Another description'; },
  ]) {
    const next = structuredClone(previous);
    change(next.releases[0]);
    assert.throws(() => checkHistory(next, previous), /Reused version/);
  }
});

fixture('freeze package bytes and source pins even after regenerating the index', async () => {
  git('init', '-q');
  const base = snapshot();
  const bytes = readFileSync(pkg);
  const changed = Buffer.from(bytes);
  changed[1] = 32; // Same length, equivalent JSON, different digest.
  writeFileSync(pkg, changed);
  await assert.rejects(build(), /Stale or modified catalog/);
  await build({write: true});
  await assert.rejects(build({base}), /Reused version/);
  writeFileSync(pkg, bytes);
  await build({write: true});
  for (const delta of [{revision: 'b'.repeat(40)}, {path: 'other.fcp.json'}]) {
    writeJSON('provenance.json', {[path]: {...pin, ...delta}});
    await assert.rejects(build({base}), /Provenance change/);
  }
  writeJSON('provenance.json', {[path]: pin});
  modifyJSON(pkg, p => { p.manifest.version = '1.0.1'; });
  await assert.rejects(build({base, write: true}), /Different bytes for published source pin/);
  writeJSON('provenance.json', {[path]: {...pin, revision: 'b'.repeat(40)}});
  await build({base, write: true});
  await build({base});
});

fixture('require a higher version and the same owner after withdrawal', async () => {
  git('init', '-q');
  snapshot();
  const other = structuredClone(dice);
  other.manifest.id = 'org.example.other';
  writeJSON('public/other.fcp.json', other);
  unlinkSync(pkg);
  const otherPin = {...pin, path: 'other.fcp.json'};
  writeJSON('provenance.json', {'other.fcp.json': otherPin});
  await build({write: true});
  const base = snapshot();
  writeJSON(pkg, dice);
  writeJSON('provenance.json', {'other.fcp.json': otherPin, [path]: pin});
  await assert.rejects(build({base, write: true}), /Withdrawn version/);
  writeJSON('provenance.json', {'other.fcp.json': otherPin, [path]: {...pin, revision: 'b'.repeat(40)}});
  modifyJSON(pkg, p => { p.manifest.version = '2.0.0'; p.manifest.author = 'Other'; });
  await assert.rejects(build({base, write: true}), /Author change/);
  modifyJSON(pkg, p => { p.manifest.author = dice.manifest.author; });
  await build({base, write: true});
});

fixture('reject invisible and directional text before writing or requesting sources', async () => {
  const index = readFileSync('public/catalog.json');
  modifyJSON(pkg, p => { p.manifest.name = '\u200b'; });
  await assert.rejects(build({write: true, sources: true}), /Invisible metadata/);
  writeFileSync(pkg, JSON.stringify(dice).replace('"Roll"', '"Roll\\u200f"'));
  await assert.rejects(build({write: true, sources: true}), /Bidirectional control/);
  assert.deepEqual(readFileSync('public/catalog.json'), index);
  writeJSON(pkg, dice);
  modifyJSON(pkg, p => { p.manifest.name = 'اختبار 🎲'; });
  await build({write: true});
});

fixture('include provenance-only commits in history', async () => {
  git('init', '-q');
  snapshot();
  writeJSON('provenance.json', {[path]: {...pin, path: 'moved.fcp.json'}});
  const base = snapshot();
  writeJSON('provenance.json', {[path]: pin});
  await assert.rejects(build({base}), /Provenance change/);
});

fixture('reject ambiguous ownership of an upstream file', async () => {
  const other = structuredClone(dice);
  other.manifest.id = 'org.example.other';
  writeJSON('public/other.fcp.json', other);
  modifyJSON('provenance.json', p => { p['other.fcp.json'] = pin; });
  await assert.rejects(build({write: true}), /Duplicate source pin/);
});

for (const [name, change, error] of [
  ['unlisted asset', () => writeFileSync('public/script.js', ''), /filenames differ/],
  ['package symlink', () => { unlinkSync(pkg); symlinkSync('catalog.json', pkg); }, /regular file/],
  ['oversize package', () => writeFileSync(pkg, Buffer.alloc(16385)), /bounded regular file/],
  ['stale digest', () => modifyJSON(pkg, p => { p.manifest.name += '2'; }), /Stale or modified catalog/],
  ['wrong permission', () => modifyJSON(pkg, p => { p.manifest.permissions = ['player.sd']; }), /permissions expected/],
  ['missing permission', () => modifyJSON(pkg, p => { p.main = {type: 'player'}; }), /permissions expected/],
  ['unsafe release path', () => modifyJSON('public/catalog.json', c => { c.releases[0].path = '../bad.fcp.json'; }), /path must match/],
  ['altered publisher', () => modifyJSON('public/catalog.json', c => { c.publisher = 'Other'; }), /Stale or modified catalog/],
  ['forged size', () => modifyJSON('public/catalog.json', c => { c.releases[0].size++; }), /Stale or modified catalog/],
  ['source traversal', () => modifyJSON('provenance.json', p => { p[path].path = '../bad.fcp.json'; }), /Invalid source path/],
  ['floating source', () => modifyJSON('provenance.json', p => { p[path].revision = 'main'; }), /Invalid source revision/],
  ['duplicate id', () => {
    writeJSON('public/other.fcp.json', dice);
    modifyJSON('provenance.json', p => { p['other.fcp.json'] = {...pin, path: 'other.fcp.json'}; });
  }, /duplicate app ID/],
]) {
  fixture('reject ' + name, async () => {
    change();
    await assert.rejects(build(), error);
  });
}
