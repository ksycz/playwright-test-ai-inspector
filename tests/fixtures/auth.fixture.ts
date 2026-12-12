import { test as base, type Page } from '@playwright/test';
import { validUser } from '../data';
import { LoginPage } from '../pages';

/**
 * Session saved by tests/auth.setup.ts (the `setup` project). Git-ignored: /playwright/.auth/.
 * A describe that needs a signed-in user opts in with test.use({ storageState: AUTH_FILE }).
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

export const authTest = base.extend<AuthFixtures>({
  // A page in its own context that starts from the saved session, on /products (where the
  // login form lands), so tests can mix it with the signed-out `page`.
  loggedInPage: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({ baseURL, storageState: AUTH_FILE });
    const page = await context.newPage();
    await page.goto('/products');
    await use(page);
    await context.close();
  },
});
