import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { render } from '../scripts/directory.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const catalog = JSON.parse(read('catalog.json'));
const commons = catalog.connectors[0];
const html = read('index.html');
const readme = read('README.md');
const script = html.match(/<script>([^]*?)<\/script>/)[1];

test('the catalog reproduces both committed files exactly', () => {
  assert.deepEqual(render(catalog), { 'index.html': html, 'README.md': readme });
  const revised = render({ connectors: [{ ...commons, example: 'Try another question.' }] });
  for (const text of Object.values(revised)) {
    assert.ok(text.includes('Try another question.'));
    assert.ok(!text.includes(commons.example));
  }
});

test('the only listing is the read-only public Commons service', () => {
  assert.equal(catalog.connectors.length, 1);
  assert.equal(commons.endpoint, 'https://commons.travishavens.com/mcp');
  assert.match(commons.example, /voice scams/);
  for (const text of [html, readme]) {
    for (const key of ['name', 'endpoint', 'example', 'access', 'signIn', 'setup', 'guides', 'guide']) {
      assert.ok(text.includes(commons[key]), key);
    }
    assert.match(text, /Privacy/);
  }
  assert.match(readme, /\(connectors\/commons\/\)/);
  assert.match(readme, /\[MIT license\]\(LICENSE\)/);
});

test('duplicate IDs, unexpected links and unsafe copy are rejected', () => {
  assert.throws(() => render({ connectors: [commons, commons] }));
  for (const patch of [
    { endpoint: commons.endpoint + '?query=extra' },
    { guide: 'https://example.org/guide' },
    { setup: 'http://example.org' },
    { access: 'Read and write' },
    { name: '<b>Example</b>' },
    { description: '[false link](https://example.org)' }
  ]) assert.throws(() => render({ connectors: [{ ...commons, ...patch }] }));
});

test('offline display requires no imports or background requests', () => {
  assert.match(html, /default-src 'none'/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<link |<iframe|<form| src=|@import|url\(|fetch\(|localStorage|document\.cookie/i);
  const css = html.match(/<style>([^]*?)<\/style>/)[1];
  for (const code of [css, script]) {
    const digest = createHash('sha256').update(code).digest('base64');
    assert.ok(html.includes("'sha256-" + digest + "'"));
  }
});

async function click(clipboard) {
  const input = {
    value: html.match(/<input readonly [^>]*value="([^"]+)"/)[1],
    focus() { this.focused = true; },
    select() { this.selected = true; }
  };
  const button = { hidden: true, addEventListener(type, fn) { this[type] = fn; } };
  const status = {};
  const elements = { input, button, '[role=status]': status };
  const section = { querySelector: key => elements[key] };
  const document = { querySelectorAll: () => [section] };
  vm.runInNewContext(script, { document, navigator: { clipboard } });
  assert.equal(button.hidden, false);
  await button.click();
  return { input, status };
}

test('the copy action writes just the address and announces success', async () => {
  let copied;
  const { status } = await click({ writeText: text => { copied = text; } });
  assert.equal(copied, commons.endpoint);
  assert.equal(status.textContent, 'Address copied.');
});

test('unavailable clipboard leaves the address selected for manual copying', async () => {
  for (const clipboard of [undefined, { writeText: async () => { throw new Error('Unavailable'); } }]) {
    const { input, status } = await click(clipboard);
    assert.ok(input.focused && input.selected);
    assert.match(status.textContent, /Address selected/);
  }
});
