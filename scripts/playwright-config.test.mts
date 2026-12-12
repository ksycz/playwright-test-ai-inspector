import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

// playwright.config.ts reads CI when it loads, so each case loads it in a fresh process.
function loadConfig(ci: boolean): { retries?: number; failOnFlakyTests?: boolean } {
  const env = { ...process.env };
  delete env.CI;
  if (ci) env.CI = 'true';
  const out = execFileSync(
    'node',
    [
      '--experimental-strip-types',
      '--no-warnings',
      '--input-type=module',
      '-e',
      "const { default: c } = await import('./playwright.config.ts'); console.log(JSON.stringify({ retries: c.retries, failOnFlakyTests: c.failOnFlakyTests }));",
    ],
    { env, encoding: 'utf8' },
  );
  return JSON.parse(out);
}

test('CI retries a failed test to tell flaky from broken, and still fails the run on a flaky test', () => {
  const config = loadConfig(true);
  assert.equal(config.retries, 2);
  assert.equal(config.failOnFlakyTests, true);
});

test('locally there are no retries, so there is no flaky result to fail on', () => {
  const config = loadConfig(false);
  assert.equal(config.retries, 0);
  assert.equal(config.failOnFlakyTests, false);
});
