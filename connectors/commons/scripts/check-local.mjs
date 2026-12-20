// Run only against the local Worker. The Worker itself loads the public catalog.
// No command-line host switch, credentials, response bodies or public IDs in logs.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const endpoint = new URL('http://127.0.0.1:8794/mcp');
const client = new Client({ name: 'commons-local-check', version: '1.0.0' });
let stage = 'local endpoint';
function check(ok) {
  if (!ok) throw new Error('Check failed');
}

async function localFetch(input, options) {
  const request = new Request(input, options);
  check(request.url === endpoint.href);
  check(['GET', 'POST'].includes(request.method));
  check(!request.headers.has('authorization') && !request.headers.has('cookie'));
  return fetch(request, { credentials: 'omit', redirect: 'error' });
}

async function call(name, args) {
  const response = await client.callTool({ name, arguments: args });
  check(!response.isError && response.content.length === 1 && response.content[0].type === 'text');
  return JSON.parse(response.content[0].text);
}

function checkReference(guide) {
  check(/^[A-Za-z0-9_-]{20,100}$/.test(guide.id));
  check(typeof guide.title === 'string' && guide.title.trim().length > 0);
  check(typeof guide.section === 'string' && guide.section.trim().length > 0);
  const base = 'https://docs.google.com/document/d/' + guide.id;
  check(guide.read_url === base + '/edit' && guide.text_url === base + '/export?format=txt');
}

async function verify() {
  check(process.argv.length === 2);
  await client.connect(new StreamableHTTPClientTransport(endpoint, { fetch: localFetch }));
  stage = 'tool discovery';
  const { tools } = await client.listTools();
  check(tools.map(t => t.name).sort().join(',') === 'get_guide,list_guides,search_guides');
  check(tools.every(t => t.annotations?.readOnlyHint && t.annotations.destructiveHint === false));

  const searches = [];
  for (const phase of ['initial search', 'repeat search']) {
    stage = phase;
    const { results, operations, note } = await call('search_guides', { query: 'voice scams' });
    check(Array.isArray(results) && results.length > 0 && results.length <= 5);
    check(Number.isInteger(operations.used) && operations.used > 0 && operations.used <= operations.budget);
    check(operations.budget === 900 && note === null);
    results.forEach(checkReference);
    check(/voice scams/i.test(results[0].title) && results[0].excerpt?.trim().length > 0);
    searches.push({ hit: results[0], used: operations.used });
  }
  const [first, repeat] = searches;
  check(first.hit.id === repeat.hit.id);

  stage = 'catalog';
  const guides = await call('list_guides', {});
  check(Array.isArray(guides) && guides.length > 0);
  guides.forEach(checkReference);
  check(new Set(guides.map(g => g.id)).size === guides.length);
  check(guides.some(g => g.id === first.hit.id && g.title === first.hit.title));
  for (const key of ['id', 'title']) {
    stage = 'read by ' + key;
    const guide = await call('get_guide', { id_or_title: first.hit[key] });
    checkReference(guide);
    check(guide.id === first.hit.id && guide.title === first.hit.title);
    check(typeof guide.text === 'string' && /voice/i.test(guide.text));
  }
  return { tools: tools.length, guides: guides.length, initialOperations: first.used,
    repeatOperations: repeat.used, readsVerified: 2 };
}

try {
  const counts = await verify();
  await client.close();
  console.log(JSON.stringify(counts));
} catch {
  await client.close().catch(() => {});
  console.error('Commons local check failed at ' + stage + '. Start the local Worker on 127.0.0.1:8794 and retry.');
  process.exitCode = 1;
}
