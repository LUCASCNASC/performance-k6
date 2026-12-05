import http from 'k6/http';
import { sleep } from 'k6';
import { BASE_URL, LOAD_OPTIONS, checkJsonResponse, createFixture, teardownFixture } from '../common.js';

export const options = LOAD_OPTIONS;

export function setup() {
  return createFixture('carts');
}

export function teardown(fixture) {
  teardownFixture(fixture);
}

export default function (fixture) {
  const cartsResponse = http.get(`${BASE_URL}/carrinhos`, {
    tags: { phase: 'workload', name: 'load.carts.list' },
  });
  checkJsonResponse(
    cartsResponse,
    'Listagem de carrinhos',
    (body) => Number.isInteger(body.quantidade) && Array.isArray(body.carrinhos),
  );

  const cartResponse = http.get(`${BASE_URL}/carrinhos/${encodeURIComponent(fixture.cartId)}`, {
    tags: { phase: 'workload', name: 'load.carts.get' },
  });
  checkJsonResponse(
    cartResponse,
    'Consulta de carrinho por ID',
    (body) => typeof body._id === 'string' && Array.isArray(body.produtos),
  );

  sleep(1);
}
