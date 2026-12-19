import http from 'k6/http';
import { requirePerformanceBaseUrl } from './config.js';

function requestJson(method, path, expectedStatus, payload, authorization, name, phase = 'setup') {
  const headers = { 'Content-Type': 'application/json' };
  if (authorization) {
    headers.Authorization = authorization;
  }

  const response = http.request(
    method,
    `${requirePerformanceBaseUrl()}${path}`,
    payload === undefined ? null : JSON.stringify(payload),
    { headers, tags: { name: `fixture.${name}`, phase } },
  );

  if (response.status !== expectedStatus) {
    const error = new Error(`${method} ${path} expected HTTP ${expectedStatus}, received ${response.status}`);
    error.status = response.status;
    throw error;
  }

  try {
    return JSON.parse(response.body);
  } catch (error) {
    const parseError = new Error(`${method} ${path} returned invalid JSON`);
    parseError.status = response.status;
    throw parseError;
  }
}

function recoverAmbiguousCreate(error, cleanup) {
  // A create may have succeeded even when its response was lost or malformed; reconcile only ambiguous outcomes instead of retrying the POST.
  if (error.status === 0 || error.status >= 500 || error.status === 201) {
    try {
      cleanup();
    } catch (cleanupError) {
      throw new Error(`${error.message}; ambiguous creation cleanup failed: ${cleanupError.message}`);
    }
  }
  throw error;
}

function deleteMatchingRecord(collection, field, value, authorization) {
  const result = requestJson(
    'GET', `/${collection}?${field}=${encodeURIComponent(value)}`, 200,
    undefined, authorization, `${collection}.recover`,
  );
  if (!Array.isArray(result[collection])) {
    throw new Error(`GET /${collection} returned an invalid collection`);
  }
  const matches = result[collection].filter((record) => record[field] === value);
  // Delete only a single exact match so recovery cannot remove another test's data.
  if (matches.length > 1 || matches.some((record) => typeof record._id !== 'string' || !record._id)) {
    throw new Error(`Cannot safely identify ${collection} fixture for cleanup`);
  }
  if (matches.length === 1) {
    requestJson('DELETE', `/${collection}/${encodeURIComponent(matches[0]._id)}`,
      200, undefined, authorization, `${collection}.recover-delete`);
  }
}

export function createUserFixture(admin) {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const user = {
    nome: `k6 test ${uniqueId}`,
    email: `k6-${uniqueId}@example.com`,
    password: `k6-${uniqueId}`,
    administrador: admin ? 'true' : 'false',
  };
  try {
    const response = requestJson('POST', '/usuarios', 201, user, null, 'users.create');
    if (typeof response._id !== 'string' || response._id.length === 0) {
      const error = new Error('POST /usuarios did not return a user ID');
      error.status = 201;
      throw error;
    }
    return Object.assign({}, user, { id: response._id });
  } catch (error) {
    recoverAmbiguousCreate(error, () => deleteMatchingRecord('usuarios', 'email', user.email, null));
  }
}

export function loginFixtureUser(user, phase = 'setup') {
  const response = requestJson(
    'POST',
    '/login',
    200,
    { email: user.email, password: user.password },
    null,
    'login',
    phase,
  );

  if (typeof response.authorization !== 'string' || response.authorization.length === 0) {
    throw new Error('POST /login did not return an authorization token');
  }

  return response.authorization;
}

export function createProductFixture(authorization, quantity = 100) {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const product = {
    nome: `k6 test product ${uniqueId}`,
    preco: 10,
    descricao: `Temporary k6 fixture ${uniqueId}`,
    quantidade: quantity,
  };
  try {
    const response = requestJson('POST', '/produtos', 201, product, authorization, 'products.create');
    if (typeof response._id !== 'string' || response._id.length === 0) {
      const error = new Error('POST /produtos did not return a product ID');
      error.status = 201;
      throw error;
    }
    return response._id;
  } catch (error) {
    recoverAmbiguousCreate(error, () => deleteMatchingRecord('produtos', 'nome', product.nome, authorization));
  }
}

function createCartFixture(productId, authorization) {
  try {
    const response = requestJson(
      'POST',
      '/carrinhos',
      201,
      { produtos: [{ idProduto: productId, quantidade: 1 }] },
      authorization,
      'carts.create',
    );

    if (typeof response._id !== 'string' || response._id.length === 0) {
      const error = new Error('POST /carrinhos did not return a cart ID');
      error.status = 201;
      throw error;
    }
    return response._id;
  } catch (error) {
    recoverAmbiguousCreate(error, () => requestJson(
      'DELETE', '/carrinhos/cancelar-compra', 200, undefined, authorization, 'carts.recover',
    ));
  }
}

export function teardownFixture(fixture) {
  if (!fixture) {
    throw new Error('Cannot clean up a missing test fixture');
  }
  if (!fixture.user) {
    return;
  }

  const errors = [];
  let authorization;
  const attempt = (name, action) => {
    try {
      action();
    } catch (error) {
      errors.push(`${name}: ${error.message}`);
    }
  };

  if (fixture.productId || fixture.cartId) {
    attempt('authenticate for cleanup', () => {
      authorization = loginFixtureUser(fixture.user, 'teardown');
    });
  }

  // Cancel carts before deleting their product or owner so the API can restore stock and allow deletion.
  if (fixture.cartId && authorization) {
    attempt('cancel cart', () => {
      requestJson('DELETE', '/carrinhos/cancelar-compra', 200, undefined, authorization, 'carts.cancel', 'teardown');
    });
  }

  if (fixture.productId && authorization) {
    attempt('delete product', () => {
      requestJson(
        'DELETE',
        `/produtos/${encodeURIComponent(fixture.productId)}`,
        200,
        undefined,
        authorization,
        'products.delete',
        'teardown',
      );
    });
  }

  attempt('delete user', () => {
    requestJson(
      'DELETE',
      `/usuarios/${encodeURIComponent(fixture.user.id)}`,
      200,
      undefined,
      null,
      'users.delete',
      'teardown',
    );
  });

  if (errors.length > 0) {
    throw new Error(`Test fixture cleanup failed: ${errors.join('; ')}`);
  }
}

export function createFixture(type) {
  if (!['login', 'users', 'products', 'carts'].includes(type)) {
    throw new Error(`Unknown test fixture type: ${type}`);
  }

  requirePerformanceBaseUrl();
  const fixture = { user: null, productId: null, cartId: null };

  try {
    fixture.user = createUserFixture(type !== 'users');

    if (type === 'products' || type === 'carts') {
      const authorization = loginFixtureUser(fixture.user);
      fixture.productId = createProductFixture(authorization);

      if (type === 'carts') {
        fixture.cartId = createCartFixture(fixture.productId, authorization);
      }
    }

    return fixture;
  } catch (error) {
    try {
      teardownFixture(fixture);
    } catch (cleanupError) {
      throw new Error(`${error.message}; setup cleanup also failed: ${cleanupError.message}`);
    }

    throw error;
  }
}

export function createVolumeFixture(type, recordCount) {
  if (!['users', 'products', 'carts'].includes(type)) {
    throw new Error(`Unknown volume fixture type: ${type}`);
  }
  if (!Number.isInteger(recordCount) || recordCount < 1 || recordCount > 25) {
    throw new Error('Volume fixture record count must be between 1 and 25');
  }

  requirePerformanceBaseUrl();
  const fixture = {
    admin: null,
    users: [],
    products: [],
    carts: [],
  };

  try {
    let adminAuthorization;

    if (type !== 'users') {
      fixture.admin = createUserFixture(true);
      adminAuthorization = loginFixtureUser(fixture.admin);
    }

    if (type === 'users') {
      for (let index = 0; index < recordCount; index += 1) {
        fixture.users.push(createUserFixture(false));
      }
    } else if (type === 'products') {
      for (let index = 0; index < recordCount; index += 1) {
        fixture.products.push(createProductFixture(adminAuthorization));
      }
    } else {
      const product = createProductFixture(adminAuthorization, recordCount);
      fixture.products.push(product);

      for (let index = 0; index < recordCount; index += 1) {
        const user = createUserFixture(false);
        const cart = { user, cartId: null };
        fixture.carts.push(cart);

        const authorization = loginFixtureUser(user);
        cart.cartId = createCartFixture(product, authorization);
      }
    }

    return fixture;
  } catch (error) {
    try {
      teardownVolumeFixture(fixture);
    } catch (cleanupError) {
      throw new Error(`${error.message}; volume fixture cleanup also failed: ${cleanupError.message}`);
    }

    throw error;
  }
}

export function teardownVolumeFixture(fixture) {
  if (!fixture) {
    throw new Error('Cannot clean up a missing volume fixture');
  }

  const errors = [];
  const attempt = (name, action) => {
    try {
      action();
    } catch (error) {
      errors.push(`${name}: ${error.message}`);
    }
  };

  for (const cart of fixture.carts) {
    // Each cart belongs to its own user; cancel it before removing that user.
    if (cart.cartId) {
      attempt(`cancel cart ${cart.cartId}`, () => {
        const authorization = loginFixtureUser(cart.user, 'teardown');
        requestJson(
          'DELETE',
          '/carrinhos/cancelar-compra',
          200,
          undefined,
          authorization,
          'carts.cancel',
          'teardown',
        );
      });
    }

    attempt(`delete user ${cart.user.id}`, () => {
      requestJson(
        'DELETE',
        `/usuarios/${encodeURIComponent(cart.user.id)}`,
        200,
        undefined,
        null,
        'users.delete',
        'teardown',
      );
    });
  }

  for (const user of fixture.users) {
    attempt(`delete user ${user.id}`, () => {
      requestJson(
        'DELETE',
        `/usuarios/${encodeURIComponent(user.id)}`,
        200,
        undefined,
        null,
        'users.delete',
        'teardown',
      );
    });
  }

  let productsCleaned = true;
  let adminAuthorization;
  if (fixture.products.length > 0) {
    try {
      if (!fixture.admin) {
        throw new Error('Cannot authenticate without the volume fixture admin');
      }
      adminAuthorization = loginFixtureUser(fixture.admin, 'teardown');
    } catch (error) {
      errors.push(`authenticate volume fixture admin for cleanup: ${error.message}`);
      productsCleaned = false;
    }
  }

  if (adminAuthorization) {
    for (const productId of fixture.products) {
      try {
        requestJson(
          'DELETE',
          `/produtos/${encodeURIComponent(productId)}`,
          200,
          undefined,
          adminAuthorization,
          'products.delete',
          'teardown',
        );
      } catch (error) {
        errors.push(`delete product ${productId}: ${error.message}`);
        productsCleaned = false;
      }
    }
  }

  // Keep the admin until product cleanup succeeds because it is required to authorize those deletions.
  if (fixture.admin && productsCleaned) {
    attempt(`delete admin ${fixture.admin.id}`, () => {
      requestJson(
        'DELETE',
        `/usuarios/${encodeURIComponent(fixture.admin.id)}`,
        200,
        undefined,
        null,
        'users.delete',
        'teardown',
      );
    });
  }

  if (errors.length > 0) {
    throw new Error(`Volume fixture cleanup failed: ${errors.join('; ')}`);
  }
}
