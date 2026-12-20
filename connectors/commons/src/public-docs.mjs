import { Parser } from 'htmlparser2';

// The only starting point is the public "Start here" document. Every other
// allowed document needs matching reader and text links in the same list item.
export const catalogId = '1ryzBYccVRNMHbjslclMareXbgxqnRlxumoYIG7as9f4';
const docs = 'https://docs.google.com';
const validId = /^[\w-]{20,100}$/;
const plain = value => value.replace(/\s+/g, ' ').trim();

function target(href) {
  try {
    let url = new URL(href);
    if (url.origin === 'https://www.google.com' && url.pathname === '/url') {
      url = new URL(url.searchParams.get('q'));
    }
    if (url.origin !== docs || url.username || url.password) return;
    const match = /^\/document\/d\/([\w-]{20,100})\/(edit|export)$/.exec(url.pathname);
    if (!match || (match[2] === 'export' && url.searchParams.get('format') !== 'txt')) return;
    return { id: match[1], type: match[2] };
  } catch {
    return;
  }
}

function visible(html, open, text, close) {
  // Hold a marked-up export for editorial review rather than exposing an
  // annotation, proposed edit, or discussion alongside the published text.
  if (/<(?:ins|del)\b|\bdata-suggestion[\w-]*=|(?:id|name|href)\s*=\s*["']#?cmnt(?:_ref)?[\w-]*/i.test(html)) {
    throw new Error('Review markup in public export');
  }
  let hidden = 0;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (hidden || ['head', 'script', 'style', 'template', 'noscript'].includes(name)
          || attrs.hidden !== undefined || attrs['aria-hidden'] === 'true') {
        hidden++;
      } else open(name, attrs);
    },
    ontext(value) { if (!hidden) text(value); },
    onclosetag(name) {
      if (hidden) hidden--;
      else close(name);
    }
  });
  parser.end(html);
}

export function parseCatalog(html) {
  const entries = new Map();
  let heading, section, row, link;
  visible(html, (name, attrs) => {
    if (name === 'h3') {
      heading = '';
      section = row = link = undefined;
    }
    if (name === 'li' && section) row = [];
    if (name === 'a' && row) link = { ...target(attrs.href), label: '' };
  }, value => {
    if (heading !== undefined) heading += value;
    if (link) link.label += value;
  }, name => {
    if (name === 'h3' && heading !== undefined) {
      const title = plain(heading);
      section = /^\d\d\s/.test(title) ? title : undefined;
      heading = undefined;
    }
    if (name === 'a' && row && link) {
      if (link.id) row.push({ ...link, label: plain(link.label) });
      link = undefined;
    }
    if (name !== 'li' || !row) return;
    const read = row.filter(item => item.type === 'edit');
    const ai = row.filter(item => item.type === 'export' && /^for your ai$/i.test(item.label));
    row = link = undefined;
    if (read.length !== 1 || ai.length !== 1 || read[0].id !== ai[0].id) return;
    const { id, label: title } = read[0];
    if (!title || title.length > 300 || id === catalogId || entries.has(id)) return;
    const path = docs + '/document/d/' + id;
    entries.set(id, { id, title, section, read_url: path + '/edit', text_url: path + '/export?format=txt' });
  });
  if (!entries.size) throw new Error('Catalog unavailable');
  return [...entries.values()];
}

export function guideText(html) {
  let body = false;
  const chunks = [];
  visible(html, name => {
    if (name === 'body') body = true;
    if (body && name === 'br') chunks.push('\n');
  }, value => { if (body) chunks.push(value); }, name => {
    if (body && /^(p|h[1-6]|li|tr)$/.test(name)) chunks.push('\n');
    if (name === 'body') body = false;
  });
  const text = chunks.join('').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n').trim();
  if (!text || text.length > 65536) throw new Error('Guide unavailable');
  return text;
}

// Bound both the declared and actual bytes before parsing any incoming data.
export async function boundedText(message, limit) {
  const reader = message.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let count = 0;
  let output = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return output + decoder.decode();
      count += value.byteLength;
      if (count > limit) {
        await reader.cancel();
        throw new RangeError('Payload too large');
      }
      output += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function publicExport(id, allowed) {
  if (!validId.test(id) || !allowed.has(id)) throw new Error('Outside catalog');
  const url = docs + '/document/d/' + id + '/export?format=html';
  const response = await fetch(url, {
    redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(6000)
  });
  if (response.status !== 200 || response.redirected || Number(response.headers.get('content-length')) > 1500000) {
    await response.body?.cancel();
    throw new Error('Public export unavailable');
  }
  return boundedText(response, 1500000);
}
