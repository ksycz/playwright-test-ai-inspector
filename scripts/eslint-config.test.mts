import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ESLint } from 'eslint';

// Lints sample specs with the real eslint.config.mjs, so a config change that stops the
// rules from applying (wrong glob, rule switched off) fails here instead of passing silently.
const eslint = new ESLint();

async function rulesFor(code: string, filePath = 'tests/e2e/sample.spec.ts'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.map((message) => message.ruleId ?? message.message);
}

const header = "import { test, expect } from '@playwright/test';\n";

describe('LINT: Playwright test lint gate', () => {
  it('LINT-01: a test without any assertion fails', async () => {
    const rules = await rulesFor(`${header}test('P0-M0-01: x', async ({ page }) => { await page.goto('/'); });`);
    assert.ok(rules.includes('playwright/expect-expect'), rules.join(', '));
  });

  it('LINT-02: a web-first assertion without await fails', async () => {
    const rules = await rulesFor(
      `${header}test('P0-M0-01: x', async ({ page }) => { expect(page.getByRole('button')).toBeVisible(); });`,
    );
    assert.ok(rules.includes('playwright/missing-playwright-await'), rules.join(', '));
  });

  it('LINT-03: test.only and waitForTimeout fail', async () => {
    const rules = await rulesFor(
      `${header}test.only('x', async ({ page }) => { await page.waitForTimeout(500); await expect(page).toHaveURL('/'); });`,
    );
    assert.ok(rules.includes('playwright/no-focused-test'), rules.join(', '));
    assert.ok(rules.includes('playwright/no-wait-for-timeout'), rules.join(', '));
  });

  it('LINT-04: an assertion inside an if fails', async () => {
    const rules = await rulesFor(
      `${header}test('P0-M0-01: x', async ({ page }) => { if (await page.title()) { await expect(page).toHaveURL('/'); } });`,
    );
    assert.ok(rules.includes('playwright/no-conditional-expect'), rules.join(', '));
  });

  it('LINT-05: a helper named expectSomething counts as an assertion', async () => {
    const rules = await rulesFor(
      `${header}import type { Page } from '@playwright/test';\nasync function expectHome(p: Page) { await expect(p).toHaveURL('/'); }\ntest('P0-M0-01: x', async ({ page }) => { await expectHome(page); });`,
    );
    assert.deepEqual(rules, []);
  });

  it('LINT-07: a test title without an ID fails, one with an ID passes', async () => {
    const body = "async ({ page }) => { await page.goto('/'); await expect(page.getByRole('heading')).toBeVisible(); }";
    assert.deepEqual(await rulesFor(`${header}test('no id here', ${body});`), ['playwright/valid-title']);
    assert.deepEqual(await rulesFor(`${header}test('P2-M6-05: has an id', ${body});`), []);
  });

  it('LINT-08: an eslint-disable comment that suppresses nothing fails', async () => {
    // Built by concatenation so this file holds no directive the suppression check would count.
    const directive = 'eslint-' + 'disable-next-line playwright/no-wait-for-timeout';
    const code = `${header}test('P0-M0-01: x', async ({ page }) => {\n  // ${directive}\n  await expect(page).toHaveURL('/');\n});`;
    const [result] = await eslint.lintText(code, { filePath: 'tests/e2e/sample.spec.ts' });
    // ESLint's default only warns, and a warning doesn't fail `eslint`; severity 2 is an error.
    assert.deepEqual(
      result!.messages.map((message) => ({ severity: message.severity, message: message.message })),
      [
        {
          severity: 2,
          message: "Unused eslint-disable directive (no problems were reported from 'playwright/no-wait-for-timeout').",
        },
      ],
    );
  });

  it('LINT-09: app code, AI tooling, scripts and root configs are linted too', async () => {
    const files = ['app/src/sample.tsx', 'ai/shared/sample.mts', 'scripts/sample.mjs', 'tests/reporters/sample.ts', 'sample.config.ts'];
    for (const filePath of files) {
      assert.deepEqual(await rulesFor('const unused = 1;\n', filePath), ['@typescript-eslint/no-unused-vars'], filePath);
    }
  });

  it('LINT-10: build output and reports are not linted', async () => {
    for (const filePath of ['app/dist/assets/index.js', 'playwright-report/trace/index.js', 'reports/mutation/x.js']) {
      assert.ok(await eslint.isPathIgnored(filePath), filePath);
    }
  });

  it('LINT-11: ESLint\'s core recommended rules apply to every source file', async () => {
    for (const filePath of ['scripts/sample.mjs', 'ai/shared/sample.mts', 'app/src/sample.tsx']) {
      assert.deepEqual(await rulesFor('export function f() {\n  debugger;\n}\n', filePath), ['no-debugger'], filePath);
    }
  });

  it('LINT-12: React hooks rules apply to the app', async () => {
    const code = "import { useState } from 'react';\nexport function C({ on }: { on: boolean }) {\n  if (on) {\n    useState(0);\n  }\n  return null;\n}\n";
    assert.deepEqual(await rulesFor(code, 'app/src/sample.tsx'), ['react-hooks/rules-of-hooks']);
  });

  it('LINT-06: a well-formed test passes', async () => {
    const rules = await rulesFor(
      `${header}test('P0-M0-01: x', async ({ page }) => { await page.goto('/'); await expect(page.getByRole('heading')).toBeVisible(); });`,
    );
    assert.deepEqual(rules, []);
  });
});
