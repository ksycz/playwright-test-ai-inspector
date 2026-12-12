/**
 * True when tests must sign in through the form instead of reusing the session saved by the
 * `setup` project. Seeded-bug and drift runs (VITE_SEEDED_BUGS, `npm run tests:audit`,
 * `npm run locator:eval`) set it, so a planted login bug fails each test on its own instead of
 * failing setup and skipping every test, and the drift scores in docs/ROADMAP.md stay comparable.
 * Read by playwright.config.ts (drops the setup project) and by the auth fixture.
 */
export const LOGIN_VIA_UI = !!process.env.VITE_SEEDED_BUGS || process.env.LOGIN_VIA_UI === '1';
