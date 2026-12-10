import http from 'k6/http';
import { BASE_URL } from './config.js';
import { checkJsonResponse } from './response-checks.js';

export function checkProducts(fixture, profile) {
  const productsResponse = http.get(`${BASE_URL}/produtos`, {
    tags: { phase: 'workload', name: `${profile}.products.list` },
  });
  checkJsonResponse(
    productsResponse,
    'Listagem de produtos',
    (body) => Number.isInteger(body.quantidade) && Array.isArray(body.produtos),
  );

  const productResponse = http.get(`${BASE_URL}/produtos/${encodeURIComponent(fixture.productId)}`, {
    tags: { phase: 'workload', name: `${profile}.products.get` },
  });
  checkJsonResponse(
    productResponse,
    'Consulta de produto por ID',
    (body) => typeof body._id === 'string' && typeof body.nome === 'string',
  );
}
