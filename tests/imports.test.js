import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function routeFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) routeFiles(path, found);
    else if (entry.name === 'route.js') found.push(path);
  }
  return found;
}

test('every api route resolves its relative lib imports', () => {
  const files = routeFiles(resolve(root, 'app/api'));
  assert.ok(files.length > 0, 'expected api routes');
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const matches = source.match(/from '(\.\.?\/[^']+)'/g) || [];
    for (const match of matches) {
      const specifier = match.replace(/^from '/, '').replace(/'$/, '');
      const target = resolve(dirname(file), specifier);
      assert.ok(
        existsSync(target),
        `${file.replace(`${root}/`, '')} imports ${specifier} which does not exist`,
      );
    }
  }
});
