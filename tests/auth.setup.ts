import { test as setup, expect } from '@playwright/test';
import { validUser } from './data';
import { AUTH_FILE, loginViaUi } from './fixtures/auth.fixture';
import { LoginPage } from './pages';

// Runs once per `npx playwright test`, before the chromium project (see `dependencies` in
// playwright.config.ts). Signs in through the form and saves the session for the tests that
// opt in with test.use({ storageState: AUTH_FILE }). https://playwright.dev/docs/auth
setup('P2-M4-04: sign in once and save the session', async ({ page }) => {
  const loginPage = new LoginPage(page);
  await loginViaUi(page);

  await expect(loginPage.welcomeMessage(validUser.username)).toBeVisible();
  await page.context().storageState({ path: AUTH_FILE });
});
