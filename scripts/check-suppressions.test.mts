import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

// Directives are built by concatenation so this file adds none that the check would count.
const ESLINT_DISABLE = 'eslint-' + 'disable';
const TS_IGNORE = '@ts-' + 'ignore';
const TS_EXPECT_ERROR = '@ts-' + 'expect-error';

function check(diff: string): { status: number | null; stdout: string; stderr: string } {
  return spawnSync('node', ['scripts/check-suppressions.mjs'], { input: diff, encoding: 'utf8' });
}

function diffOf(file: string, hunkStart: number, lines: string[]): string {
  return [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, `@@ -${hunkStart},0 +${hunkStart},${lines.length} @@`, ...lines, ''].join('\n');
}

describe('SUPP: suppression comments added by a pull request', () => {
  it('SUPP-01: an added eslint-disable comment fails and is listed with its file and line', () => {
    const result = check(diffOf('app/src/App.tsx', 10, [`+  // ${ESLINT_DISABLE}-next-line no-console`, '+  console.log(1);']));
    assert.equal(result.status, 1);
    assert.match(result.stdout, new RegExp(`^app/src/App.tsx:10: // ${ESLINT_DISABLE}-next-line no-console$`, 'm'));
  });

  it('SUPP-02: added ts-ignore and ts-expect-error comments fail too', () => {
    const result = check(diffOf('ai/shared/html.mts', 3, [`+// ${TS_IGNORE}`, `+/* ${TS_EXPECT_ERROR} wrong type on purpose */`]));
    assert.equal(result.status, 1);
    assert.match(result.stdout, new RegExp(`ai/shared/html.mts:3: // ${TS_IGNORE}`));
    assert.match(result.stdout, new RegExp(`ai/shared/html.mts:4: /\\* ${TS_EXPECT_ERROR}`));
  });

  it('SUPP-03: a diff with no added suppression passes', () => {
    const result = check(diffOf('app/src/App.tsx', 1, ['+const a = 1;']));
    assert.equal(result.status, 0);
  });

  it('SUPP-04: removed and unchanged suppression lines do not count', () => {
    const diff = [
      'diff --git a/app/src/App.tsx b/app/src/App.tsx',
      '--- a/app/src/App.tsx',
      '+++ b/app/src/App.tsx',
      '@@ -1,3 +1,2 @@',
      `-// ${ESLINT_DISABLE}-next-line no-console`,
      ` // ${TS_IGNORE}`,
      ' const a = 1;',
      '',
    ].join('\n');
    assert.equal(check(diff).status, 0);
  });

  it('SUPP-05: line numbers follow unchanged lines inside the hunk', () => {
    const diff = [
      '--- a/scripts/x.mjs',
      '+++ b/scripts/x.mjs',
      '@@ -20,2 +20,3 @@',
      ' const a = 1;',
      ' const b = 2;',
      `+// ${ESLINT_DISABLE}-line`,
      '',
    ].join('\n');
    assert.match(check(diff).stdout, /scripts\/x\.mjs:22: /);
  });

  it('SUPP-06: docs that mention a directive, and prose after a comment opens, do not count', () => {
    assert.equal(check(diffOf('docs/TESTING.md', 1, [`+An unused \`// ${ESLINT_DISABLE}\` comment fails lint.`])).status, 0);
    assert.equal(check(diffOf('eslint.config.mjs', 1, [`+// An unused ${ESLINT_DISABLE} comment fails lint.`])).status, 0);
  });

});
