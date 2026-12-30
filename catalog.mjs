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
  assert.match(pin.revision, /^[a-f0-9]{40}$/, 'Invalid source revision');
  assert.match(pin.path, /^(?:[a-zA-Z0-9_-]+\/)*[a-z0-9][a-z0-9._-]*\.fcp\.json$/, 'Invalid source path');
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

// The SDK permits arbitrary display text. Check decoded values, including
// escaped characters in action labels and extensions, before publication.
function checkMetadata(value) {
  if (typeof value === 'string') {
    assert.ok(/[^\s\p{Default_Ignorable_Code_Point}]/u.test(value), 'Invisible metadata');
    assert.ok(!/\p{Bidi_Control}/u.test(value), 'Bidirectional control in metadata');
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) checkMetadata(child);
  }
}

export function checkHistory(current, previous, {pins, previousPins, withdrawn} = {}) {
  for (const field of ['id', 'publisher', 'source']) {
    assert.equal(current[field], previous[field], 'Catalog ' + field + ' change');
  }
  for (const next of current.releases) {
    const {id, source, author, version} = next.manifest;
    const old = previous.releases.find(r => r.manifest.id === id);
    if (!old) {
      withdrawn?.add(id);
      continue;
    }
    assert.equal(source, old.manifest.source, 'Source change for ' + id);
    assert.equal(author, old.manifest.author, 'Author change for ' + id);
    assert.ok(versionNumber(version) >= versionNumber(old.manifest.version), 'Downgrade of ' + id);
    if (version === old.manifest.version) {
      assert.ok(!withdrawn?.has(id), 'Withdrawn version of ' + id);
      assert.deepEqual(next, old, 'Reused version of ' + id);
      if (pins) assert.deepEqual(pins[next.path], previousPins[old.path], 'Provenance change for ' + id);
    }
  }
}

function checkPublishedHistory(base, index, pins, checks) {
  assert.match(base, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git', args);
  assert.equal(git('rev-parse', '--is-shallow-repository').toString().trim(), 'false', 'Fetch full catalog history');
  const history = git('log', '--first-parent', '--format=%H', base, '--', 'public/catalog.json', 'provenance.json');
  // Walk newest first. An intervening absence requires a higher version on return.
  const withdrawn = new Set();
  for (const sha of history.toString().split('\n').filter(Boolean)) {
    const previous = parse('catalog', git('show', sha + ':public/catalog.json'));
    const previousPins = JSON.parse(git('show', sha + ':provenance.json'));
    checkHistory(index, previous, {pins, previousPins, withdrawn});
    for (const release of previous.releases) {
      const url = sourceURL(release, previousPins[release.path]);
      if (checks.has(url)) {
        assert.equal(checks.get(url).sha256, release.sha256, 'Different bytes for published source pin ' + url);
      }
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
  assert.deepEqual(Object.keys(pins).sort(), files, 'Package and provenance filenames differ');
  const releases = [];
  const checks = new Map();
  for (const path of files) {
    const bytes = read('public/' + path, 16384);
    const release = await makeRelease(bytes, path);
    const url = sourceURL(release, pins[path]);
    assert.ok(!checks.has(url), 'Duplicate source pin');
    checkMetadata(await verifyPackage(bytes, release));
    checks.set(url, {bytes, sha256: release.sha256});
    releases.push(release);
  }
  const expected = Buffer.from(JSON.stringify({...identity, releases}, null, 2) + '\n');
  const index = parse('catalog', expected);
  if (base) checkPublishedHistory(base, index, pins, checks);
  if (!write) {
    const actual = read('public/catalog.json', 262144);
    parse('catalog', actual);
    assert.ok(expected.equals(actual), 'Stale or modified catalog. Review changes and run node catalog.mjs --write');
  }
  if (sources) {
    for (const [url, {bytes}] of checks) await compareSource(url, bytes);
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
