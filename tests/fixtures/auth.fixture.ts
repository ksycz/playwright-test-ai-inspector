import { test as base, type Page } from '@playwright/test';
import { validUser } from '../data';
import { LoginPage } from '../pages';
import { LOGIN_VIA_UI } from './login-mode';

export { LOGIN_VIA_UI } from './login-mode';

/**
 * Session saved by tests/auth.setup.ts (the `setup` project). Git-ignored: /playwright/.auth/.
 * A describe that needs a signed-in user calls useSignedInSession().
 * Relative to the repo root, where every npm script runs Playwright.
 */
export const AUTH_FILE = 'playwright/.auth/user.json';

export type AuthFixtures = {
  loggedInPage: Page;
};

/** Signs in through the login form. Use it where the sign-in itself is under test. */
export async function loginViaUi(page: Page) {
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login(validUser.username, validUser.password);
}

/**
 * Call inside a test.describe whose tests need a signed-in user. Normally they start from the
 * saved session; in seeded-bug and drift runs (LOGIN_VIA_UI) each test signs in through the form.
 */
export function useSignedInSession() {
  if (LOGIN_VIA_UI) {
    base.beforeEach(async ({ page }) => {
      await loginViaUi(page);
    });
  } else {
    base.use({ storageState: AUTH_FILE });
  }
}

export const authTest = base.extend<AuthFixtures>({
  // A page in its own context that starts from the saved session, on /products (where the
  // login form lands), so tests can mix it with the signed-out `page`.
  loggedInPage: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({
      baseURL,
      storageState: LOGIN_VIA_UI ? undefined : AUTH_FILE,
    });
    const page = await context.newPage();
    if (LOGIN_VIA_UI) await loginViaUi(page);
    else await page.goto('/products');
    await use(page);
    await context.close();
  },
});
