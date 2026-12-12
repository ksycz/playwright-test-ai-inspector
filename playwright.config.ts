import { defineConfig, devices } from '@playwright/test';

// Same rule as tests/fixtures/login-mode.ts. Kept inline: scripts/playwright-config.test.mts loads
// this file with plain Node, which can't resolve an extensionless import.
const LOGIN_VIA_UI = !!process.env.VITE_SEEDED_BUGS || process.env.LOGIN_VIA_UI === '1';

/**
 * Artifact policy (P2-M7):
 * - test-results/  — per-test output (screenshots, videos, traces, error context)
 *                   and playwright-results.json (JSON reporter for flaky analysis)
 * - playwright-report/ — HTML report from the html reporter
 *
 * Trace strategy: retain-on-failure (records every test, keeps the trace only when it fails).
 * No retries, locally or on CI: a failure fails the run on its first attempt, and its trace is kept.
 * failOnFlakyTests stays on in CI as a guard: if someone runs with --retries, a test that passes
 *                   only on a retry still fails the run, so it can't merge green.
 * Screenshot/video: only retained on failure to keep local runs lightweight.
 * Flaky analysis: npm run analyze:flaky (reads test-results/playwright-results.json)
 *
 * Visual regression (Phase 6):
 * - Tagged @visual suite via `npm run test:visual`
 * - Baselines committed next to specs (*-snapshots/)
 * - Animations disabled; modest maxDiffPixelRatio for CI vs local font AA
 */
export default defineConfig({
  testDir: './tests',
  // Reporter unit tests live next to the reporter and use node:test, not Playwright.
  testIgnore: '**/reporters/**',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Only matters when a run passes --retries: a test that passes only on a retry fails the run.
  failOnFlakyTests: !!process.env.CI,
  // Two workers per CI job. In CI the e2e, api and visual jobs start only after the smoke job
  // passes (needs: smoke in .github/workflows/playwright.yml).
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ['./tests/reporters/readable.ts'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['json', { outputFile: 'test-results/playwright-results.json' }],
  ],
  // One baseline set per project (omit OS platform from path).
  snapshotPathTemplate:
    '{testDir}/{testFileDir}/{testFileName}-snapshots/{arg}{-projectName}{ext}',
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      // Loose by default so a local run on another OS (different fonts) doesn't fail. CI renders
      // in the same image as the baselines and sets VISUAL_MAX_DIFF_RATIO=0.02 to catch real changes.
      maxDiffPixelRatio: Number(process.env.VISUAL_MAX_DIFF_RATIO ?? 0.1),
    },
  },
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  // `setup` signs in once and saves playwright/.auth/user.json (https://playwright.dev/docs/auth).
  // Tests start signed out; describes that need a session call useSignedInSession(). Seeded-bug
  // and drift runs (LOGIN_VIA_UI, see tests/fixtures/login-mode.ts) skip setup and sign in
  // through the form in each test, so one broken login doesn't skip the whole run.
  projects: [
    ...(LOGIN_VIA_UI
      ? []
      : [{ name: 'setup', testMatch: /auth\.setup\.ts$/, use: { ...devices['Desktop Chrome'] } }]),
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: LOGIN_VIA_UI ? [] : ['setup'],
    },
  ],
  webServer: {
    command: 'npm run dev --prefix app',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
  },
});
