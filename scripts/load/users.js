import http from 'k6/http';
import { sleep } from 'k6';
import { BASE_URL, LOAD_OPTIONS, checkJsonResponse, createFixture, teardownFixture } from '../common.js';

export const options = LOAD_OPTIONS;

export function setup() {
  return createFixture('users');
}

export function teardown(fixture) {
  teardownFixture(fixture);
}

export default function (fixture) {
  const usersResponse = http.get(`${BASE_URL}/usuarios`, {
    tags: { phase: 'workload', name: 'load.users.list' },
  });
  checkJsonResponse(
    usersResponse,
    'Listagem de usuários',
    (body) => Number.isInteger(body.quantidade) && Array.isArray(body.usuarios),
  );

  const userResponse = http.get(`${BASE_URL}/usuarios/${encodeURIComponent(fixture.user.id)}`, {
    tags: { phase: 'workload', name: 'load.users.get' },
  });
  checkJsonResponse(
    userResponse,
    'Consulta de usuário por ID',
    (body) => typeof body._id === 'string' && typeof body.email === 'string',
  );

  sleep(1);
}
