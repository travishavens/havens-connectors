// End-to-end, offline checks. The real MCP client talks directly to the Worker.
// Only synthetic guide bodies can be read. There is no network fallback.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import worker from '../src/index.mjs';

const host = 'https://commons.travishavens.com';
const endpoint = new URL('/mcp', host);
const indexURL = 'https://docs.google.com/document/d/1ryzBYccVRNMHbjslclMareXbgxqnRlxumoYIG7as9f4/export?format=html';
const docURL = id => 'https://docs.google.com/document/d/' + id;
const guideURL = guide => docURL(guide.id) + '/export?format=html';
const key = input => input instanceof Request ? input.url : String(input);

function guide(n, title = 'Field notes ' + n, text = 'A sample field report.') {
  return { id: 'ExampleGuideNumber' + String(n).padStart(6, '0'), title, text };
}
function publicFields({ id, title }) {
  return { id, title, section: '01 Field notes', read_url: docURL(id) + '/edit',
    text_url: docURL(id) + '/export?format=txt' };
}
function pair(item, other = item) {
  const link = encodeURIComponent(publicFields(item).read_url);
  return '<li><a href="https://www.google.com/url?q=' + link + '&amp;sa=D">' + item.title + '</a>' +
    ' <a href="' + publicFields(other).text_url + '">for your AI</a></li>';
}
function fixture(t, entries = [guide(1), guide(2)]) {
  const state = { entries, extra: '', calls: [], cache: new Map(), errors: new Map(), operations: 0 };
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const memory = {
    async match(input) {
      state.operations++;
      return state.cache.get(key(input))?.clone();
    },
    async put(input, response) {
      state.operations++;
      state.cache.set(key(input), response.clone());
    }
  };
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: memory } });
  t.after(() => {
    if (prev) Object.defineProperty(globalThis, 'caches', prev);
    else delete globalThis.caches;
    // Check after the request so caught upstream failures cannot mask a violation.
    for (const request of state.calls) {
      assert.equal(request.method, 'GET');
      assert.equal(request.redirect, 'manual');
      assert.equal(request.credentials, 'omit');
      assert.ok(!request.headers.has('authorization') && !request.headers.has('cookie'));
      assert.ok(request.url === indexURL || entries.some(g => request.url === guideURL(g)));
    }
  });
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    state.operations++;
    const req = new Request(input, init);
    state.calls.push(req);
    if (req.url === indexURL) {
      const items = state.entries.map(g => pair(g)).join('') + state.extra;
      return html('<h3><span>01 Field notes</span></h3><ul>' + items + '</ul>');
    }
    const item = state.entries.find(g => guideURL(g) === req.url);
    if (!item) return new Response(null, { status: 404 });
    if (state.errors.has(item.id)) return state.errors.get(item.id)();
    return html('<p>' + item.text + '</p>');
  });
  const html = body => new Response('<html><body>' + body + '</body></html>',
    { headers: { 'content-type': 'text/html; charset=utf-8' } });
  state.env = {
    COMMONS_RATE_LIMITER: { async limit() { return { success: true }; } },
    OPERATIONS_BUDGET: 900
  };
  return state;
}

async function connect(t, entries) {
  const state = fixture(t, entries);
  const client = new Client({ name: 'commons-contract', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    async fetch(input, init) {
      const res = await worker.fetch(new Request(input, init), state.env);
      if (res.ok) assert.equal(res.headers.get('cache-control'), 'no-store');
      return res;
    }
  });
  t.after(() => client.close());
  await client.connect(transport);
  assert.equal(transport.sessionId, undefined);
  const call = (name, args) => client.callTool({ name, arguments: args });
  async function read(name, args = {}) {
    const out = await call(name, args);
    assert.ok(!out.isError, name + ' returned an error');
    assert.equal(out.content.length, 1);
    assert.equal(out.content[0].type, 'text');
    return JSON.parse(out.content[0].text);
  }
  return { client, call, read, state };
}

test('existing MCP clients discover exactly three read-only tools', async t => {
  const { client, state } = await connect(t);
  assert.equal(client.getServerVersion().name, 'havens-commons');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(t => t.name).sort(), ['get_guide', 'list_guides', 'search_guides']);
  for (const { annotations } of tools) {
    assert.equal(annotations.readOnlyHint, true);
    assert.equal(annotations.idempotentHint, true);
    assert.equal(annotations.destructiveHint, false);
    assert.equal(annotations.openWorldHint, false);
  }
  assert.equal(state.calls.length, 0);
});

test('catalog admits only matched public link pairs and returns a unique guide by ID or title', async t => {
  const item = guide(1, 'Field notes on spruce', 'Needles &amp; cones');
  const { state, read, call } = await connect(t, [item, guide(2)]);
  const unknown = guide(3, 'Unlisted');
  state.extra = pair(unknown, item) + pair(item) +
    '<li><a href="' + publicFields(unknown).read_url + '">Unpaired</a></li>';
  assert.deepEqual(await read('list_guides'), state.entries.map(publicFields));
  for (const id_or_title of [item.id, item.title.toUpperCase(), 'spruce']) {
    const { text, ...fields } = await read('get_guide', { id_or_title });
    assert.equal(text.trim(), 'Needles & cones');
    assert.deepEqual(fields, publicFields(item));
  }
  for (const id_or_title of [unknown.id, 'field notes', publicFields(unknown).read_url]) {
    assert.equal((await call('get_guide', { id_or_title })).isError, true);
  }
  assert.equal(state.calls.filter(r => r.url !== indexURL).length, 1);
});

test('missing, empty and oversized arguments fail before any catalog fetch', async t => {
  const { call, state } = await connect(t);
  for (const [name, key, limit] of [['search_guides', 'query', 150], ['get_guide', 'id_or_title', 200]]) {
    for (const args of [{}, { [key]: '' }, { [key]: '   ' }, { [key]: 100 }, { [key]: 'x'.repeat(limit + 1) }]) {
      assert.equal((await call(name, args)).isError, true);
    }
  }
  assert.equal(state.calls.length, 0);
});

test('a full cold search ranks titles, limits excerpts, and reuses cached guides', async t => {
  const items = Array.from({ length: 44 }, (_, n) => guide(n, 'Field notes ' + n, 'Orchard '.repeat(60)));
  const top = items.at(-1);
  top.title = 'Orchard rows';
  const { read, state } = await connect(t, items);
  const cold = await read('search_guides', { query: 'orchard rows' });
  assert.equal(cold.note, null);
  assert.equal(cold.operations.budget, 900);
  assert.equal(cold.operations.used, state.operations);
  assert.ok(cold.operations.used <= cold.operations.budget);
  assert.equal(cold.results.length, 5);
  const { excerpt, ...fields } = cold.results[0];
  assert.deepEqual(fields, publicFields(top));
  assert.ok(excerpt.length > 0 && excerpt.length <= 230);
  const calls = state.calls.length;
  const warm = await read('search_guides', { query: 'Orchard rows' });
  assert.deepEqual(warm.results, cold.results);
  assert.equal(state.calls.length, calls);
  assert.ok(warm.operations.used < cold.operations.used);
});

test('one unavailable guide cannot hide a later match, and recovery restores full coverage', async t => {
  const items = Array.from({ length: 44 }, (_, n) => guide(n));
  items.at(-1).text = 'A bridge over the meadow.';
  const { read, state } = await connect(t, items);
  state.errors.set(items[23].id, () => new Response(null, { status: 503 }));
  const search = () => read('search_guides', { query: 'meadow' });
  const partial = await search();
  assert.equal(partial.results[0]?.id, items.at(-1).id);
  assert.match(partial.note, /43\D+44/);
  assert.equal(partial.operations.used, state.operations);
  state.errors.clear();
  const complete = await search();
  assert.equal(complete.note, null);
  assert.equal(complete.results[0]?.id, items.at(-1).id);
});

test('a transient error can recover in the first search within budget', async t => {
  const items = [guide(1), guide(2, 'Winter pears')];
  const { read, state } = await connect(t, items);
  state.errors.set(items[1].id, () => {
    state.errors.clear();
    return new Response(null, { status: 503 });
  });
  const result = await read('search_guides', { query: 'pears' });
  assert.equal(result.note, null);
  assert.equal(result.results[0]?.id, items[1].id);
  assert.equal(result.operations.used, state.operations);
  assert.ok(result.operations.used <= result.operations.budget);
});

test('a low operation budget makes progress until the last guide can be searched', async t => {
  const items = Array.from({ length: 140 }, (_, n) => guide(n));
  items.at(-1).text = 'A kayak in a creek.';
  const { read, state } = await connect(t, items);
  state.env.OPERATIONS_BUDGET = 'invalid';
  for (let attempt = 0; attempt < 8; attempt++) {
    state.operations = 0;
    const { operations, results, note } = await read('search_guides', { query: 'kayak' });
    assert.deepEqual(operations, { used: state.operations, budget: 46 });
    assert.ok(operations.used <= operations.budget);
    if (attempt === 0) assert.match(note, /140/);
    if (note === null) {
      assert.equal(results[0]?.id, items.at(-1).id);
      return;
    }
  }
  assert.fail('Repeated searches did not finish warming the guide cache');
});

test('refreshing the catalog removes withdrawn guides even with warm caches', async t => {
  const retired = guide(3, 'Cherry blossoms');
  const { read, call, state } = await connect(t, [guide(1), retired]);
  await read('get_guide', { id_or_title: retired.id });
  assert.equal((await read('search_guides', { query: 'cherry' })).results[0].id, retired.id);
  state.entries = [guide(1)];
  assert.ok(state.cache.delete(host + '/_cache/v3/index'));
  assert.deepEqual(await read('list_guides'), state.entries.map(publicFields));
  assert.deepEqual((await read('search_guides', { query: 'cherry' })).results, []);
  assert.equal((await call('get_guide', { id_or_title: retired.id })).isError, true);
});

test('a redirected guide is never followed or presented as guide text', async t => {
  const { call, state } = await connect(t);
  state.errors.set(guide(1).id, () => Response.redirect('https://example.org/elsewhere', 302));
  const result = await call('get_guide', { id_or_title: guide(1).id });
  assert.equal(result.isError, true);
  assert.ok(state.calls.some(req => req.url === guideURL(guide(1))));
});

test('routing, request limits, and rate limits reject invalid traffic before fetching guides', async t => {
  const { env, calls } = fixture(t);
  const send = (path, method, body, headers = {}) =>
    worker.fetch(new Request(host + path, { method, body, headers }), env);
  for (const method of ['GET', 'HEAD']) {
    const res = await send('/', method);
    assert.equal(res.status, 301);
    assert.match(res.headers.get('location'), /^https:\/\/sites\.google\.com\/view\/havens-commons\/?$/);
  }
  for (const method of ['GET', 'HEAD', 'DELETE']) {
    const res = await send('/mcp', method);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  }
  assert.equal((await send('/ask', 'GET')).status, 404);
  assert.equal((await send('/mcp', 'POST', '{}', { origin: 'https://example.org' })).status, 403);
  assert.equal((await send('/mcp', 'POST', '', { 'content-length': '65537' })).status, 413);
  assert.equal((await send('/mcp', 'POST', 'é'.repeat(32769))).status, 413);
  for (const [body, code] of [['{', -32700], ['[]', -32600]]) {
    const res = await send('/mcp', 'POST', body, { 'content-type': 'application/json' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, code);
  }
  env.COMMONS_RATE_LIMITER.limit = async () => ({ success: false });
  const limited = await send('/mcp', 'POST', '{}');
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  delete env.COMMONS_RATE_LIMITER;
  assert.equal((await send('/mcp', 'POST', '{}')).status, 503);
  assert.equal(calls.length, 0);
});
