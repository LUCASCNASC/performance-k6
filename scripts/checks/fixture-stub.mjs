import { createServer } from 'node:http';

let nextId = 1;
// One-shot faults let the validation exercise malformed responses and failed workload/cleanup paths.
let fault = null;
export const state = {
  users: new Map(),
  products: new Map(),
  carts: new Map(),
  tokens: new Map(),
};

export function resetState() {
  nextId = 1;
  fault = null;
  for (const collection of Object.values(state)) {
    collection.clear();
  }
}

export function setFault(value) {
  fault = value;
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

function sendCreated(response, kind, id) {
  if (fault === `malformed-${kind}`) {
    fault = null;
    response.writeHead(201, { 'Content-Type': 'application/json' });
    response.end('{');
    return;
  }
  sendJson(response, 201, { message: 'Cadastro realizado com sucesso', _id: id });
}

function authorizedUser(request) {
  return state.tokens.get(request.headers.authorization);
}

export const server = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  const body = rawBody ? JSON.parse(rawBody) : {};
  const { pathname, searchParams } = new URL(request.url, 'http://127.0.0.1');
  const parts = pathname.split('/').filter(Boolean);

  if (request.method === 'POST' && pathname === '/usuarios') {
    const id = `user-${nextId++}`;
    state.users.set(id, { ...body, _id: id });
    sendCreated(response, 'user', id);
    return;
  }

  if (request.method === 'POST' && pathname === '/login') {
    const user = [...state.users.values()].find(
      (candidate) => candidate.email === body.email && candidate.password === body.password,
    );
    if (!user) {
      sendJson(response, 401, { message: 'Email e/ou senha inválidos' });
      return;
    }

    const token = `token-${user._id}`;
    state.tokens.set(token, user);
    sendJson(response, 200, {
      message: 'Login realizado com sucesso',
      authorization: token,
    });
    return;
  }

  if (request.method === 'POST' && pathname === '/produtos') {
    if (authorizedUser(request)?.administrador !== 'true') {
      sendJson(response, 401, { message: 'Token não autorizado' });
      return;
    }

    const id = `product-${nextId++}`;
    state.products.set(id, { ...body, _id: id });
    sendCreated(response, 'product', id);
    return;
  }

  if (request.method === 'POST' && pathname === '/carrinhos') {
    const user = authorizedUser(request);
    if (!user) {
      sendJson(response, 401, { message: 'Token não autorizado' });
      return;
    }

    const id = `cart-${nextId++}`;
    state.carts.set(id, { ...body, _id: id, idUsuario: user._id });
    sendCreated(response, 'cart', id);
    return;
  }

  if (request.method === 'GET' && parts.length === 1 && parts[0] === 'usuarios') {
    const usuarios = [...state.users.values()].filter(
      (user) => !searchParams.has('email') || user.email === searchParams.get('email'),
    );
    sendJson(response, 200, { quantidade: usuarios.length, usuarios });
    return;
  }

  if (request.method === 'GET' && parts[0] === 'usuarios' && parts.length === 2) {
    const user = state.users.get(parts[1]);
    sendJson(response, user ? 200 : 400, user || { message: 'Usuário não encontrado' });
    return;
  }

  if (request.method === 'GET' && parts.length === 1 && parts[0] === 'produtos') {
    if (fault === 'workload-list') {
      fault = null;
      sendJson(response, 500, { message: 'Injected workload failure' });
      return;
    }
    const produtos = [...state.products.values()].filter(
      (product) => !searchParams.has('nome') || product.nome === searchParams.get('nome'),
    );
    sendJson(response, 200, { quantidade: produtos.length, produtos });
    return;
  }

  if (request.method === 'GET' && parts[0] === 'produtos' && parts.length === 2) {
    const product = state.products.get(parts[1]);
    sendJson(response, product ? 200 : 400, product || { message: 'Produto não encontrado' });
    return;
  }

  if (request.method === 'GET' && parts.length === 1 && parts[0] === 'carrinhos') {
    const carrinhos = [...state.carts.values()];
    sendJson(response, 200, { quantidade: carrinhos.length, carrinhos });
    return;
  }

  if (request.method === 'GET' && parts[0] === 'carrinhos' && parts.length === 2) {
    const cart = state.carts.get(parts[1]);
    sendJson(response, cart ? 200 : 400, cart || { message: 'Carrinho não encontrado' });
    return;
  }

  if (request.method === 'DELETE' && pathname === '/carrinhos/cancelar-compra') {
    const user = authorizedUser(request);
    const cart = [...state.carts.entries()].find(([, candidate]) => candidate.idUsuario === user?._id);
    if (!cart) {
      sendJson(response, 200, { message: 'Não foi encontrado carrinho para esse usuário' });
      return;
    }

    state.carts.delete(cart[0]);
    sendJson(response, 200, { message: 'Registro excluído com sucesso. Estoque dos produtos reabastecido' });
    return;
  }

  if (request.method === 'DELETE' && parts[0] === 'produtos' && parts.length === 2) {
    if (authorizedUser(request)?.administrador !== 'true') {
      sendJson(response, 401, { message: 'Token não autorizado' });
      return;
    }

    if ([...state.carts.values()].some((cart) => cart.produtos.some((item) => item.idProduto === parts[1]))) {
      sendJson(response, 400, { message: 'Produto em carrinho' });
      return;
    }
    state.products.delete(parts[1]);
    sendJson(response, 200, { message: 'Registro excluído com sucesso' });
    return;
  }

  if (request.method === 'DELETE' && parts[0] === 'usuarios' && parts.length === 2) {
    if (fault === 'delete-user') {
      fault = null;
      sendJson(response, 500, { message: 'Injected cleanup failure' });
      return;
    }
    if ([...state.carts.values()].some((cart) => cart.idUsuario === parts[1])) {
      sendJson(response, 400, { message: 'Usuário em carrinho' });
      return;
    }
    state.users.delete(parts[1]);
    sendJson(response, 200, { message: 'Registro excluído com sucesso' });
    return;
  }

  sendJson(response, 404, { message: `Unhandled mock route: ${request.method} ${pathname}` });
});

