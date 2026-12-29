import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, checkHistory } from './catalog.mjs';
import { compatibility, parse } from './.sdk/dist/sdk.js';

const original = await build();
const first = original.releases[0];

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

test('reject republishing, downgrades and source takeover', () => {
  const next = structuredClone(original);
  const release = next.releases[0];
  release.sha256 = '0'.repeat(64);
  assert.throws(() => checkHistory(next, original), /Reused version/);
  release.manifest.version = '0.99.99';
  assert.throws(() => checkHistory(next, original), /Downgrade/);
  release.manifest.version = '2.0.0';
  checkHistory(next, original);
  release.manifest.source = 'https://github.com/example/other';
  assert.throws(() => checkHistory(next, original), /Source change/);
});

function modifyJSON(path, change) {
  const data = JSON.parse(readFileSync(path));
  change(data);
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

const pkg = 'public/' + first.path;
for (const [name, change] of Object.entries({
  'unlisted asset': () => writeFileSync('public/script.js', ''),
  'package symlink': () => { unlinkSync(pkg); symlinkSync('catalog.json', pkg); },
  'oversize package': () => writeFileSync(pkg, Buffer.alloc(16385)),
  'stale digest': () => modifyJSON(pkg, value => { value.manifest.name += '2'; }),
  'missing permission': () => modifyJSON(pkg, value => { value.manifest.permissions = []; }),
  'unsafe release path': () => modifyJSON('public/catalog.json', c => { c.releases[0].path = '../bad.fcp.json'; }),
  'source traversal': () => modifyJSON('provenance.json', p => { p[first.path].path = '../bad.fcp.json'; }),
  'floating source': () => modifyJSON('provenance.json', p => { p[first.path].revision = 'main'; }),
  'duplicate id': () => modifyJSON('public/' + original.releases[1].path, p => { p.manifest.id = first.manifest.id; }),
})) {
  test('reject ' + name, async () => {
    const cwd = process.cwd();
    const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
    try {
      cpSync('public', join(dir, 'public'), {recursive: true});
      cpSync('provenance.json', join(dir, 'provenance.json'));
      process.chdir(dir);
      change();
      await assert.rejects(build());
    } finally {
      process.chdir(cwd);
      rmSync(dir, {recursive: true, force: true});
    }
  });
}
