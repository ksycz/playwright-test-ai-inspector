import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkLockfileChanges, gateNewDependencies, type Lockfile, type RegistryLookup } from './gate.mts';

const now = new Date('2026-11-06T12:00:00.000Z');
const empty = {};

function lookupThatShouldNotBeCalled(): RegistryLookup {
  return async () => {
    throw new Error('registry lookup should not run when there are no new dependencies');
  };
}

describe('P9-M1 new-dependency gate', () => {
  it('P9-M1-01: no new dependencies passes without contacting the registry', async () => {
    const manifest = {
      dependencies: { react: '^19.0.0' },
      devDependencies: { typescript: '^5.0.0' },
    };

    const result = await gateNewDependencies({
      pairs: [
        { label: 'package.json', base: manifest, head: manifest },
        { label: 'app/package.json', base: empty, head: empty },
      ],
      lookup: lookupThatShouldNotBeCalled(),
      now,
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.violations, []);
  });

  it('P9-M1-02: unknown package fails and names the package', async () => {
    const result = await gateNewDependencies({
      pairs: [
        {
          label: 'package.json',
          base: empty,
          head: { dependencies: { 'not-a-real-package-xyz': '1.0.0' } },
        },
      ],
      lookup: async (name) => {
        assert.equal(name, 'not-a-real-package-xyz');
        return { ok: false, status: 404 };
      },
      now,
    });

    assert.equal(result.ok, false);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]!.rule, 'not-found');
    assert.match(result.violations[0]!.message, /not-a-real-package-xyz/);
  });

  it('P9-M1-03: package younger than the age threshold fails', async () => {
    const created = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();

    const result = await gateNewDependencies({
      pairs: [
        {
          label: 'app/package.json',
          base: empty,
          head: { dependencies: { 'brand-new-pkg': '1.0.0' } },
        },
      ],
      lookup: async () => ({
        ok: true,
        info: { created, weeklyDownloads: 50_000 },
      }),
      now,
      minAgeDays: 7,
    });

    assert.equal(result.ok, false);
    assert.ok(result.violations.some((violation) => violation.rule === 'too-young'));
    assert.match(result.violations.map((violation) => violation.message).join('\n'), /brand-new-pkg/);
  });

  it('P9-M1-04: version bump of an existing dependency is not treated as new', async () => {
    const result = await gateNewDependencies({
      pairs: [
        {
          label: 'package.json',
          base: { dependencies: { lodash: '4.17.20' } },
          head: { dependencies: { lodash: '4.17.21' } },
        },
      ],
      lookup: lookupThatShouldNotBeCalled(),
      now,
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.violations, []);
  });

  it('P9-M1-05: package below the weekly download threshold fails', async () => {
    const created = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const result = await gateNewDependencies({
      pairs: [
        {
          label: 'package.json',
          base: empty,
          head: { devDependencies: { 'obscure-helper': '0.1.0' } },
        },
      ],
      lookup: async () => ({
        ok: true,
        info: { created, weeklyDownloads: 12 },
      }),
      now,
      minAgeDays: 7,
      minWeeklyDownloads: 1000,
    });

    assert.equal(result.ok, false);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]!.rule, 'low-downloads');
    assert.match(result.violations[0]!.message, /obscure-helper/);
  });
});

const registryEntry = (name: string, version: string) => ({
  version,
  resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`,
  integrity: `sha512-${name}-${version}`,
});

const baseLock: Lockfile = {
  lockfileVersion: 3,
  packages: {
    '': { name: 'shop', dependencies: { lodash: '^4.17.21' } },
    'node_modules/lodash': registryEntry('lodash', '4.17.21'),
    'node_modules/fsevents': { ...registryEntry('fsevents', '2.3.3'), optional: true },
  },
};

function withEntry(key: string, entry: Record<string, unknown>): Lockfile {
  return { ...baseLock, packages: { ...baseLock.packages, [key]: entry } };
}

describe('P9-M1 lockfile check', () => {
  it('P9-M1-06: unchanged lockfile passes and lists no new packages', () => {
    const result = checkLockfileChanges([{ label: 'package-lock.json', base: baseLock, head: baseLock }]);

    assert.equal(result.ok, true);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.newPackages, []);
  });

  it('P9-M1-07: swapped resolved host on an existing entry fails and names the entry', () => {
    const head = withEntry('node_modules/lodash', {
      ...registryEntry('lodash', '4.17.21'),
      resolved: 'https://evil.example.com/lodash/-/lodash-4.17.21.tgz',
    });

    const result = checkLockfileChanges([{ label: 'package-lock.json', base: baseLock, head }]);

    assert.equal(result.ok, false);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]!.rule, 'lockfile-resolved');
    assert.equal(result.violations[0]!.packageName, 'node_modules/lodash');
    assert.equal(
      result.violations[0]!.message,
      'package-lock.json: node_modules/lodash: resolved "https://evil.example.com/lodash/-/lodash-4.17.21.tgz" is not an https URL on registry.npmjs.org',
    );
  });

  it('P9-M1-08: a lookalike registry host fails', () => {
    const head = withEntry('node_modules/lodash', {
      ...registryEntry('lodash', '4.17.21'),
      resolved: 'https://registry.npmjs.org.evil.example/lodash/-/lodash-4.17.21.tgz',
    });

    const result = checkLockfileChanges([{ label: 'app/package-lock.json', base: baseLock, head }]);

    assert.equal(result.ok, false);
    assert.equal(result.violations[0]!.rule, 'lockfile-resolved');
    assert.match(result.violations[0]!.message, /^app\/package-lock\.json: node_modules\/lodash: /);
  });

  it('P9-M1-09: http resolved URL fails', () => {
    const head = withEntry('node_modules/lodash', {
      ...registryEntry('lodash', '4.17.21'),
      resolved: 'http://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz',
    });

    const result = checkLockfileChanges([{ label: 'package-lock.json', base: baseLock, head }]);

    assert.equal(result.ok, false);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]!.rule, 'lockfile-resolved');
  });

  it('P9-M1-10: changed entry without integrity fails and names the entry', () => {
    const { integrity: _dropped, ...noIntegrity } = registryEntry('lodash', '4.17.22');
    const head = withEntry('node_modules/lodash', noIntegrity);

    const result = checkLockfileChanges([{ label: 'package-lock.json', base: baseLock, head }]);

    assert.equal(result.ok, false);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]!.rule, 'lockfile-integrity');
    assert.equal(result.violations[0]!.message, 'package-lock.json: node_modules/lodash: integrity is missing');
  });

  it('P9-M1-11: new transitive package from the registry passes and is listed', () => {
    const head = withEntry('node_modules/lodash/node_modules/@scope/tiny', registryEntry('@scope/tiny', '1.0.0'));

    const result = checkLockfileChanges([{ label: 'app/package-lock.json', base: baseLock, head }]);

    assert.equal(result.ok, true);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.newPackages, ['app/package-lock.json: @scope/tiny@1.0.0 (node_modules/lodash/node_modules/@scope/tiny)']);
  });

  it('P9-M1-12: root, workspace link and bundled entries need no resolved or integrity; a missing base lockfile makes every entry new', () => {
    const head: Lockfile = {
      lockfileVersion: 3,
      packages: {
        '': { name: 'shop', version: '2.0.0' },
        'node_modules/lodash': registryEntry('lodash', '4.17.21'),
        'node_modules/local-lib': { resolved: 'packages/local-lib', link: true },
        'node_modules/npm/node_modules/abbrev': { version: '1.0.0', inBundle: true },
      },
    };

    const result = checkLockfileChanges([{ label: 'package-lock.json', base: {}, head }]);

    assert.equal(result.ok, true);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.newPackages, ['package-lock.json: lodash@4.17.21 (node_modules/lodash)']);
  });
});
