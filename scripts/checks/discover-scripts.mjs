import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

// These root directories contain support code or examples, not runnable k6 scenarios.
const excludedDirectories = new Set(['checks', 'course', 'lib']);

export async function discoverScripts(scriptsRoot) {
  const scripts = [];

  async function visit(directory, root = false) {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!root || !excludedDirectories.has(entry.name)) await visit(path);
      } else if (!root && entry.isFile() && entry.name.endsWith('.js')) {
        scripts.push(path);
      }
    }
  }

  await visit(scriptsRoot, true);
  if (scripts.length === 0) throw new Error(`No k6 scenarios found in ${scriptsRoot}`);
  return scripts.sort();
}
