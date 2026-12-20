import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { library, ReaderError } from './library.mjs';
import { boundedText } from './public-docs.mjs';

const maxBytes = 64 * 1024;
const annotations = Object.freeze({
  readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false
});
const reply = text => ({ content: [{ type: 'text', text }] });

function createServer(env) {
  const server = new McpServer({ name: 'havens-commons', version: '1.0.0' });
  function tool(name, description, inputSchema, run) {
    server.registerTool(name, { description, inputSchema, annotations }, async input => {
      try {
        const collection = library(globalThis.caches?.default, env.OPERATIONS_BUDGET);
        return reply(JSON.stringify(await run(collection, input)));
      } catch (error) {
        const message = error instanceof ReaderError ? error.message :
          'The public guides could not be read right now. Please try again.';
        return { ...reply(message), isError: true };
      }
    });
  }
  tool('list_guides', 'List public Commons guides with their sections, reading links and text links.',
    {}, collection => collection.list());
  tool('search_guides', 'Find public guides on a topic. Check the note for incomplete coverage.',
    { query: z.string().min(1).max(150).trim().min(1) },
    (collection, { query }) => collection.search(query));
  tool('get_guide', 'Read one public guide by ID or title and return its citation link.',
    { id_or_title: z.string().min(1).max(200).trim().min(1) },
    (collection, { id_or_title }) => collection.get(id_or_title));
  return server;
}

function rpcError(code, message) {
  return Response.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status: 400 });
}

const reject = (status, headers = {}) => new Response(null, { status, headers });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/' && ['GET', 'HEAD'].includes(request.method)) {
      return Response.redirect('https://sites.google.com/view/havens-commons', 301);
    }
    if (url.pathname !== '/mcp') return reject(404);
    if (request.method !== 'POST') return reject(405, { Allow: 'POST' });
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== url.origin) return reject(403);
    if (Number(request.headers.get('Content-Length')) > maxBytes) return reject(413);
    const limiter = env.COMMONS_RATE_LIMITER;
    if (!limiter) return reject(503);
    const key = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await limiter.limit({ key });
    if (!success) return reject(429, { 'Retry-After': '60' });

    let parsedBody;
    try {
      parsedBody = JSON.parse(await boundedText(request, maxBytes));
    } catch (error) {
      if (error instanceof RangeError) return reject(413);
      return rpcError(-32700, 'Invalid JSON');
    }
    if (!parsedBody || Array.isArray(parsedBody) || typeof parsedBody !== 'object') {
      return rpcError(-32600, 'Send one JSON-RPC message per request.');
    }
    const server = createServer(env);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true
    });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request, { parsedBody });
      response.headers.set('Cache-Control', 'no-store');
      return response;
    } catch {
      return rpcError(-32603, 'Unable to handle this request.');
    }
  }
};
