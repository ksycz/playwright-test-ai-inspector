import { expect } from '@playwright/test';
import { Ajv, type ErrorObject } from 'ajv';
import productSchema from './product.schema.json';

export interface ApiProduct {
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  fullDescription: string;
  price: number;
  image: string;
  featured?: boolean;
}

const validateProduct = new Ajv({ allErrors: true }).compile<ApiProduct>(productSchema);

function productLabel(product: unknown, index: number): string {
  const slug =
    product && typeof product === 'object' && 'slug' in product && typeof product.slug === 'string'
      ? ` (${product.slug})`
      : '';
  return `products[${index}]${slug}`;
}

// One line per problem, naming the field: `products[0] (wireless-mouse).price must be number`.
function describeError(label: string, error: ErrorObject): string {
  if (error.keyword === 'required') {
    return `${label}: missing required field "${String(error.params.missingProperty)}"`;
  }
  if (error.keyword === 'additionalProperties') {
    return `${label}: unexpected field "${String(error.params.additionalProperty)}"`;
  }
  const field = error.instancePath.slice(1).replaceAll('/', '.');
  return `${label}.${field} ${error.message ?? 'is invalid'}`;
}

// Checks each product in a response body against product.schema.json at runtime.
// Returns one message per problem; an empty list means every product matches.
export function productSchemaErrors(body: unknown): string[] {
  if (!Array.isArray(body)) return ['response body is not a JSON array'];
  return body.flatMap((product, index) =>
    validateProduct(product)
      ? []
      : (validateProduct.errors ?? []).map((error) => describeError(productLabel(product, index), error)),
  );
}

export function expectProducts(body: unknown): asserts body is ApiProduct[] {
  expect(Array.isArray(body), 'response body is a JSON array').toBe(true);
  expect(productSchemaErrors(body), 'products match tests/api/product.schema.json').toEqual([]);
}
