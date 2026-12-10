import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resetState, server, setFault, state } from './fixture-stub.mjs';

const repositoryRoot = process.cwd();
const loadScripts = ['login', 'users', 'products', 'carts']
  .map((type) => `scripts/load/${type}.js`);
const volumeScripts = ['users', 'products', 'carts']
  .map((type) => `scripts/volume/${type}.js`);
const productScripts = ['stress', 'spike', 'endurance', 'scalability']
  .map((profile) => `scripts/${profile}/products.js`);
const k6 = process.env.K6_BIN || 'k6';

function runK6(args, env) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(k6, args, {
      cwd: repositoryRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });

    const timeout = setTimeout(() => {
      child.kill();
      settled = true;
      rejectRun(new Error(`k6 command timed out: ${args.join(' ')}`));
    }, 60000);

    child.once('error', (error) => {
      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        rejectRun(error);
      }
    });
    child.once('close', (status) => {
      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        resolveRun({ status, stdout, stderr });
      }
    });
  });
}

try {
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const missingBaseUrlEnv = { ...process.env };
  delete missingBaseUrlEnv.BASE_URL;

  for (const script of [...loadScripts, 'scripts/stress/cart-stock-race.js']) {
    const missingBaseUrl = await runK6(
      ['run', '--block-hostnames', 'serverest.dev', '--vus', '1', '--iterations', '1', script],
      missingBaseUrlEnv,
    );
    assert.notEqual(missingBaseUrl.status, 0, `${script} must reject an unset BASE_URL`);
    assert.match(
      `${missingBaseUrl.stdout}\n${missingBaseUrl.stderr}`,
      /BASE_URL must be set explicitly/,
    );
    assert.equal(state.users.size, 0, 'Unset BASE_URL must not make any API requests');
  }

  for (const script of [...loadScripts, ...volumeScripts, ...productScripts]) {
    resetState();
    const result = await runK6(['run', '--vus', '1', '--iterations', '1', script], {
      ...process.env,
      BASE_URL: baseUrl,
    });

    if (result.status !== 0) {
      throw new Error(
        `k6 fixture validation failed for ${script}.\n${result.stdout}\n${result.stderr}`,
      );
    }

    assert.equal(state.carts.size, 0, `${script} fixture cleanup left carts behind`);
    assert.equal(state.products.size, 0, `${script} fixture cleanup left products behind`);
    assert.equal(state.users.size, 0, `${script} fixture cleanup left users behind`);
    console.log(`Fixture setup and teardown passed: ${script}`);
  }

  for (const [kind, script] of [
    ['user', 'scripts/load/users.js'],
    ['product', 'scripts/load/products.js'],
    ['cart', 'scripts/load/carts.js'],
    ['product', 'scripts/volume/products.js'],
    ['product', 'scripts/stress/cart-stock-race.js'],
  ]) {
    resetState();
    setFault(`malformed-${kind}`);
    state.users.set('unrelated-user', { _id: 'unrelated-user', email: 'unrelated@example.com' });
    const result = await runK6(['run', '--vus', '1', '--iterations', '1', script], {
      ...process.env,
      BASE_URL: baseUrl,
    });
    assert.notEqual(result.status, 0, `${script} must fail on an invalid creation response`);
    assert.match(result.stderr, /returned invalid JSON/);
    assert.deepEqual([...state.users.keys()], ['unrelated-user'], `${script} must preserve unrelated users`);
    assert.equal(state.products.size, 0, `${script} left products after a partial setup`);
    assert.equal(state.carts.size, 0, `${script} left carts after a partial setup`);
    console.log(`Partial setup cleanup passed: ${script} (${kind})`);
  }

  resetState();
  setFault('delete-user');
  const cleanupFailure = await runK6(
    ['run', '--vus', '1', '--iterations', '1', 'scripts/load/users.js'],
    { ...process.env, BASE_URL: baseUrl },
  );
  assert.notEqual(cleanupFailure.status, 0, 'Cleanup failures must fail the test');
  assert.match(cleanupFailure.stderr, /Test fixture cleanup failed.*received 500/);
  assert.equal(state.users.size, 1, 'Injected cleanup failure should leave the user for diagnosis');
  console.log('Cleanup failure reporting passed');

  resetState();
  setFault('workload-list');
  const workloadFailure = await runK6(
    ['run', '--vus', '1', '--iterations', '1', 'scripts/volume/products.js'],
    { ...process.env, BASE_URL: baseUrl },
  );
  assert.notEqual(workloadFailure.status, 0, 'Workload failure must fail the workload threshold');
  assert.match(`${workloadFailure.stdout}\n${workloadFailure.stderr}`, /phase:workload/);
  assert.equal(state.products.size, 0, 'Workload failure must still clean up products');
  assert.equal(state.users.size, 0, 'Workload failure must still clean up users');
  console.log('Workload threshold and cleanup passed');

  resetState();
  const race = await runK6(['run', 'scripts/stress/cart-stock-race.js'], {
    ...process.env, BASE_URL: baseUrl, RACE_VUS: '2', RACE_QTY: '1',
  });
  if (race.status !== 0) {
    throw new Error(`Race fixture validation failed.\n${race.stdout}\n${race.stderr}`);
  }
  assert.equal(state.carts.size, 0, 'Race cleanup left carts behind');
  assert.equal(state.products.size, 0, 'Race cleanup left products behind');
  assert.equal(state.users.size, 0, 'Race cleanup left users behind');
  console.log('Synchronized race and cleanup passed');
} finally {
  await new Promise((resolveClose, reject) => {
    server.close((error) => (error ? reject(error) : resolveClose()));
  });
}
