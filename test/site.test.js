// The site has no build step, so a wrong path would only show up on the phone.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const text = (file) => readFileSync(join(root, file), 'utf8');
const exists = (file, from) => assert.ok(existsSync(join(root, file)), `${from} points to ${file}, which is missing`);

test('everything the page asks for is there', () => {
  for (const [, path] of text('index.html').matchAll(/(?:href|src)="([^"#:]+)"/g)) exists(path, 'index.html');
  for (const { src } of JSON.parse(text('manifest.webmanifest')).icons) exists(src, 'manifest');
  for (const [, path] of text('css/app.css').matchAll(/url\("([^"]+)"\)/g)) exists(join('css', path), 'app.css');
});

test('every module finds the modules it uses', () => {
  const files = readdirSync(join(root, 'js'), { recursive: true }).filter((file) => file.endsWith('.js'));
  for (const file of files) {
    const from = join('js', file);
    for (const [, path] of text(from).matchAll(/(?:from |import\(|import )'(\.[^']+)'/g)) {
      exists(relative(root, join(root, dirname(from), path)), from);
    }
  }
});

test('nothing on the page asks for money or a paid key', () => {
  const files = readdirSync(join(root, 'js'), { recursive: true }).filter((file) => file.endsWith('.js'));
  for (const file of ['index.html', ...files.map((name) => join('js', name))]) {
    assert.doesNotMatch(text(file), /googleapis|api\.openai|billing|credit card|x-goog-api-key/i, file);
  }
});
