import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { makeRelease, parse, verifyPackage } from './.sdk/dist/sdk.js';

const identity = {
  schemaVersion: '1.0.0',
  id: 'io.github.gl0wa.official',
  name: 'FlipperCast Official',
  publisher: 'gl0wa',
  source: 'https://github.com/gl0wa/flippercast-catalog',
};

function read(path, limit) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && stat.size <= limit, 'Expected bounded regular file at ' + path);
  return readFileSync(path);
}

function sourceURL({manifest}, pin) {
  assert.deepEqual(Object.keys(pin).sort(), ['path', 'revision']);
  assert.match(pin.revision, /^[a-f0-9]{40}$/);
  assert.match(pin.path, /^(?:[a-zA-Z0-9_-]+\/)*[a-z0-9][a-z0-9._-]*\.fcp\.json$/);
  assert.ok(pin.path.length <= 200);
  assert.match(manifest.source, /^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/);
  return manifest.source.replace('github.com/', 'raw.githubusercontent.com/') + '/' + pin.revision + '/' + pin.path;
}

// Only the explicit provenance check contacts GitHub. Never execute upstream files.
async function compareSource(url, bytes) {
  const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(15000)});
  assert.equal(response.status, 200, 'Could not retrieve ' + url);
  let offset = 0;
  for await (const part of response.body) {
    assert.ok(bytes.subarray(offset, offset + part.length).equals(part), 'Source mismatch at ' + url);
    offset += part.length;
  }
  assert.equal(offset, bytes.length, 'Truncated source at ' + url);
  console.log('Matched', url);
}

function versionNumber(version) {
  return version.split('.').reduce((n, part) => n * 100000 + Number(part), 0);
}

// Check all published versions, including withdrawn IDs.
export function checkHistory(current, previous) {
  for (const old of previous.releases) {
    const {id, source, version} = old.manifest;
    const next = current.releases.find(r => r.manifest.id === id);
    if (!next) continue;
    assert.equal(next.manifest.source, source, 'Source change for ' + id);
    assert.ok(versionNumber(next.manifest.version) >= versionNumber(version), 'Downgrade of ' + id);
    if (version === next.manifest.version) {
      assert.equal(next.sha256, old.sha256, 'Reused version of ' + id);
    }
  }
}

export async function build({write = false, sources = false, base} = {}) {
  assert.ok(lstatSync('public').isDirectory());
  const files = readdirSync('public').filter(path => path !== 'catalog.json').sort();
  assert.ok(files.length > 0 && files.length <= 64);
  const raw = read('provenance.json', 65536);
  const pins = JSON.parse(raw);
  assert.ok(raw.equals(Buffer.from(JSON.stringify(pins, null, 2) + '\n')), 'Use canonical provenance JSON');
  assert.deepEqual(Object.keys(pins).sort(), files);
  const releases = [];
  const checks = [];
  for (const path of files) {
    const bytes = read('public/' + path, 16384);
    const release = await makeRelease(bytes, path);
    checks.push({url: sourceURL(release, pins[path]), bytes});
    releases.push(release);
  }
  const expected = Buffer.from(JSON.stringify({...identity, releases}, null, 2) + '\n');
  const index = parse('catalog', expected);
  if (base) {
    assert.match(base, /^[a-f0-9]{40}$/);
    const git = (...args) => execFileSync('git', args);
    const history = git('log', '--first-parent', '--format=%H', base, '--', 'public/catalog.json');
    for (const sha of history.toString().trim().split('\n').filter(Boolean)) {
      checkHistory(index, parse('catalog', git('show', sha + ':public/catalog.json')));
    }
  }
  if (!write) {
    const actual = read('public/catalog.json', 262144);
    parse('catalog', actual);
    assert.ok(expected.equals(actual), 'Stale or modified catalog. Review changes and run node catalog.mjs --write');
  }
  for (const [i, release] of index.releases.entries()) {
    await verifyPackage(checks[i].bytes, release);
    if (sources) await compareSource(checks[i].url, checks[i].bytes);
  }
  if (write) {
    const file = 'public/catalog.json';
    if (readdirSync('public').includes('catalog.json')) read(file, 262144);
    writeFileSync(file, expected);
  }
  return index;
}

if (import.meta.main) {
  const index = await build({
    write: process.argv.includes('--write'),
    sources: process.argv.includes('--sources'),
    base: process.env.BASE_SHA,
  });
  console.log('Verified', index.releases.length, 'releases');
}
