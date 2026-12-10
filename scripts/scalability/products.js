import {
  createFixture,
  SCALABILITY_OPTIONS,
  teardownFixture,
} from '../common.js';
import { checkProducts } from '../lib/products-workload.js';

export const options = SCALABILITY_OPTIONS;

export function setup() {
  return createFixture('products');
}

export function teardown(fixture) {
  teardownFixture(fixture);
}

export default function (fixture) {
  checkProducts(fixture, 'scalability');
}
