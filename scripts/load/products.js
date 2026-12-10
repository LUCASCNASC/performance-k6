import { sleep } from 'k6';
import { LOAD_OPTIONS, createFixture, teardownFixture } from '../common.js';
import { checkProducts } from '../lib/products-workload.js';

export const options = LOAD_OPTIONS;

export function setup() {
  return createFixture('products');
}

export function teardown(fixture) {
  teardownFixture(fixture);
}

export default function (fixture) {
  checkProducts(fixture, 'load');
  sleep(1);
}
