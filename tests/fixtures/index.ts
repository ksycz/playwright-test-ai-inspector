import { mergeTests, type Page } from '@playwright/test';
import { CartPage } from '../pages';
import { authTest } from './auth.fixture';
import { addSampleProductToCart, cartTest } from './cart.fixture';

export const test = mergeTests(authTest, cartTest);

export { expect } from '@playwright/test';
export { AUTH_FILE, LOGIN_VIA_UI, loginViaUi, useSignedInSession } from './auth.fixture';
export { addSampleProductToCart } from './cart.fixture';

export async function addProductAndOpenCart(page: Page) {
  await addSampleProductToCart(page);
  const cartPage = new CartPage(page);
  await cartPage.goto();
}
