// Lint gate for the whole repo: the app, the AI tooling, the scripts and the Playwright tests.
// The Playwright block catches tests that can pass without checking anything.
// It fails CI (unlike the convention review in ai/pr-review, which only comments).
import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default [
  {
    // Output that tools write, not code anyone edits. Most of these are in .gitignore too.
    ignores: [
      'app/dist/**', // Vite build output
      'playwright-report/**', // HTML report, bundled JS
      'blob-report/**',
      'test-results/**',
      'ai-reports/**',
      'reports/**', // Stryker mutation report
      '.stryker-tmp/**', // Stryker's sandbox copy of the repo
      '.playwright-browsers/**',
      '.playwright-mcp/**',
    ],
  },
  {
    // A disable comment that no longer suppresses anything fails lint, so stale ones get removed.
    // noInlineConfig stays off: some disables are legitimate.
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  // ESLint's own recommended rules for every source file (debugger, empty blocks, unreachable code...).
  { files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'], ...js.configs.recommended },
  // TypeScript-ESLint's recommended rules for every source file. Not type-aware: the root and
  // the app use different TypeScript versions, and lint stays fast without a type check.
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'],
  })),
  {
    files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'],
    rules: {
      // A leading underscore marks an argument or variable as unused on purpose (a callback
      // parameter a signature needs), and `const { dropped, ...rest } = x` is how a test omits
      // a field.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  {
    // These regexes match control characters on purpose: they strip or reject them from
    // untrusted text (redirect targets, generated test code, Playwright's coloured output).
    files: ['app/src/utils/redirectPath.ts', 'ai/explorer/draft.mts', 'scripts/tests-audit.mts'],
    rules: { 'no-control-regex': 'off' },
  },
  // The app is React with hooks (context providers, pages): hooks called conditionally or with
  // missing effect dependencies break at runtime, not at build time.
  { files: ['app/src/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
  {
    files: ['tests/**/*.ts'],
    ignores: ['tests/reporters/**'],
    plugins: { playwright },
    rules: {
      // A test with no assertion runs clean and proves nothing.
      // Helpers that assert count as assertions: expectSomething(...) by name, and the shared
      // purchase journey (tests/e2e/helpers/purchase-journey.ts, eight assertions inside).
      'playwright/expect-expect': [
        'error',
        { assertFunctionPatterns: ['^expect[A-Z]'], assertFunctionNames: ['completeGuestPurchaseJourney'] },
      ],
      // `expect(locator).toBeVisible()` without await can still be running when the test ends,
      // so its failure is lost. Same for page actions.
      'playwright/missing-playwright-await': 'error',
      'playwright/valid-expect': 'error',
      'playwright/no-standalone-expect': 'error',
      // An assertion inside an if may never run.
      'playwright/no-conditional-expect': 'error',
      // test.only skips the rest of the suite in CI.
      'playwright/no-focused-test': 'error',
      // Fixed sleeps make tests slow and flaky; wait for a locator or a response instead.
      'playwright/no-wait-for-timeout': 'error',
      // Every test title starts with its ID (P2-M6-05: ...); the run summary and failure trends
      // group by it, and a title without one can't be found in the roadmap tables.
      'playwright/valid-title': ['error', { mustMatch: { test: '^P\\d+-M\\d+-\\d+: ' } }],
      // Retrying web-first assertions instead of reading a value once and comparing it.
      'playwright/prefer-web-first-assertions': 'error',
    },
  },
];
