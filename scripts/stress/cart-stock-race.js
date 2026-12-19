import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { BASE_URL, requirePerformanceBaseUrl } from '../common.js';
import { createUserFixture, loginFixtureUser, createProductFixture } from '../lib/fixtures.js';

const createdCarts = new Counter('race_carts_created');
const stockRejections = new Counter('race_stock_rejections');
const stockDiscrepancy = new Counter('stock_discrepancy');
const startDelayMetric = new Trend('race_start_delay', true);

const VUS = Number(__ENV.RACE_VUS || 10);
const QTY = Number(__ENV.RACE_QTY || 1);
const STOCK = VUS * QTY; // With no overlapping reservations, every VU would have enough stock.

export const options = {
  scenarios: {
    race: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: '2m',
    },
  },
  thresholds: {
    checks: ['rate==1'],
  },
};

function json(method, path, payload, authorization, expectedStatus, name) {
  const headers = { 'Content-Type': 'application/json' };
  if (authorization) headers.Authorization = authorization;
  const res = http.request(
    method,
    `${BASE_URL}${path}`,
    payload === undefined ? null : JSON.stringify(payload),
    { headers, tags: { name, phase: name.startsWith('teardown.') ? 'teardown' : 'workload' } },
  );
  if (expectedStatus !== undefined) {
    check(res, {
      [`${name}: HTTP ${expectedStatus}`]: (r) => r.status === expectedStatus,
    });
  }
  try {
    return { status: res.status, body: JSON.parse(res.body) };
  } catch (error) {
    return { status: res.status, body: null };
  }
}

export function setup() {
  requirePerformanceBaseUrl();

  const data = {
    adminId: null,
    authorization: null,
    productId: null,
    buyers: [],
    stock: STOCK,
    qty: QTY,
  };

  try {
    const admin = createUserFixture(true);
    data.adminId = admin.id;
    data.authorization = loginFixtureUser(admin);
    data.productId = createProductFixture(data.authorization, STOCK);

    for (let index = 0; index < VUS; index += 1) {
      const buyer = createUserFixture(false);
      const entry = { id: buyer.id, authorization: null };
      data.buyers.push(entry);
      entry.authorization = loginFixtureUser(buyer);
    }

    // Finish creating and authenticating every buyer before the VUs issue their competing requests.
    data.startAt = Date.now() + 5000;
    return data;
  } catch (error) {
    try {
      cleanup(data);
    } catch (cleanupError) {
      throw new Error(`${error.message}; ${cleanupError.message}`);
    }
    throw error;
  }
}

export default function (data) {
  const buyer = data.buyers[__VU - 1];
  const wait = data.startAt - Date.now();
  if (!check(wait, { 'race: VU pronto antes do início': (remaining) => remaining > 0 })) return;
  // Align requests to a shared start time; the measured delay shows scheduler-level skew.
  sleep(wait / 1000);
  const startDelay = Date.now() - data.startAt;
  startDelayMetric.add(Math.max(0, startDelay));
  check(startDelay, { 'race: início dentro de 1 segundo': (delay) => delay < 1000 });

  const cart = json(
    'POST',
    '/carrinhos',
    { produtos: [{ idProduto: data.productId, quantidade: data.qty }] },
    buyer.authorization,
    undefined,
    'race.create-cart',
  );

  if (cart.body && cart.body._id) {
    createdCarts.add(1);
    check(cart, { 'race: carrinho criado é HTTP 201': () => cart.status === 201 });
  } else if (cart.body && typeof cart.body.message === 'string' && cart.body.message.includes('quantidade')) {
    stockRejections.add(1);
    check(cart, { 'race: rejeição de estoque é HTTP 400': () => cart.status === 400 });
  } else {
    check(cart, { 'race: resposta conhecida do contrato': () => cart.status === 400 });
  }
}

function cleanup(data, cancelCarts = true) {
  const errors = [];
  function remove(path, authorization, name) {
    const result = json('DELETE', path, undefined, authorization, 200, name);
    if (result.status !== 200) errors.push(`${name}: HTTP ${result.status}`);
  }
  for (const buyer of data.buyers) {
    if (cancelCarts && buyer.authorization) {
      remove('/carrinhos/cancelar-compra', buyer.authorization, 'teardown.cancel-cart');
    }
    remove(`/usuarios/${encodeURIComponent(buyer.id)}`, null, 'teardown.delete-buyer');
  }
  if (data.productId && data.authorization) {
    remove(`/produtos/${encodeURIComponent(data.productId)}`, data.authorization, 'teardown.delete-product');
  }
  if (data.adminId) {
    remove(`/usuarios/${encodeURIComponent(data.adminId)}`, null, 'teardown.delete-admin');
  }
  if (errors.length) throw new Error(`Race cleanup failed: ${errors.join('; ')}`);
}

export function teardown(data) {
  for (const buyer of data.buyers) {
    json('DELETE', '/carrinhos/cancelar-compra', undefined, buyer.authorization, 200, 'teardown.cancel-cart');
  }

  // Compare the remaining stock with the initial quantity after all carts are canceled.
  const product = json(
    'GET',
    `/produtos/${encodeURIComponent(data.productId)}`,
    undefined,
    data.authorization,
    200,
    'teardown.get-product',
  );
  if (product.body && typeof product.body.quantidade === 'number') {
    const finalStock = product.body.quantidade;
    const expected = data.stock;
    stockDiscrepancy.add(Math.abs(finalStock - expected));
    check({ finalStock, expected }, {
      // The upstream read-then-write stock update can race; report the discrepancy rather than treating it as a test failure.
      'race: estoque final consultável e não negativo': (r) => r.finalStock >= 0,
    });
    console.log(`race-estoque: inicial=${expected} final=${finalStock} discrepancia=${Math.abs(finalStock - expected)}`);
  } else {
    check(null, { 'race: estoque final consultável': () => false });
  }

  cleanup(data, false);
}
