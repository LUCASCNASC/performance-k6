import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { discoverScripts } from './discover-scripts.mjs';

test('discovers nested scenarios while excluding support and local course files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'k6-discovery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const directory of ['new-profile/nested', 'lib', 'checks', 'course']) {
    await mkdir(join(root, directory), { recursive: true });
  }
  for (const file of ['new-profile/nested/scenario.js', 'lib/helper.js', 'checks/helper.js', 'course/example.js', 'common.js']) {
    await writeFile(join(root, file), '');
  }
  assert.deepEqual(await discoverScripts(root), [join(root, 'new-profile/nested/scenario.js')]);
});

test('fails when no scenarios exist', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'k6-discovery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(discoverScripts(root), /No k6 scenarios found/);
});
