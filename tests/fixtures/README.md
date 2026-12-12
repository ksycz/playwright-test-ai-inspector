# Fixtures

Custom Playwright fixtures for authenticated sessions and preloaded cart state.

## Usage

Import the extended `test` helper instead of `@playwright/test`:

```ts
import { test, expect } from '../fixtures';
import { CheckoutPage } from '../pages';

test('checkout with logged-in session', async ({ loggedInPage }) => {
  const checkoutPage = new CheckoutPage(loggedInPage);
  await checkoutPage.goto();
  await expect(checkoutPage.heading).toBeVisible();
});
```

## Available fixtures

| Fixture | Description |
|---|---|
| `loggedInPage` | Page in its own context, started from the saved session of the demo user and opened on `/products` |
| `cartWithItem` | Page with `sampleProduct` already added to the cart |

## Helpers

Reusable setup functions are also exported for specs that still use the default Playwright `test`:

- `loginViaUi(page)` — logs in through the login form; use it only where sign-in is what the test checks
- `addSampleProductToCart(page)` — adds the shared sample product via the catalogue
- `addProductAndOpenCart(page)` — adds the sample product and navigates to the cart page

## Signed-in session (storageState)

Following https://playwright.dev/docs/auth, the `setup` project (`tests/auth.setup.ts`, test `P2-M4-04`) signs in through the form once per run and saves the session to `playwright/.auth/user.json` (git-ignored). The `chromium` project depends on it, so it runs first with every command, `--grep` included, and adds one test to each count.

Tests still start signed out. A describe that needs a signed-in user opts in:

```ts
import { addSampleProductToCart, AUTH_FILE } from '../fixtures';

test.describe('signed in (saved session)', () => {
  test.use({ storageState: AUTH_FILE });
  // ...
});
```

Tests that check the sign-in form itself (`tests/smoke/authentication.spec.ts`, `P1-M7-07`, the login journeys in `tests/e2e`) keep signing in through the UI.

## Examples

See `fixtures.spec.ts` for P2-M4 fixture scenarios.
