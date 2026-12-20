import { catalogId, guideText, parseCatalog, publicExport, boundedText } from './public-docs.mjs';
import { consider, queryTerms } from './search.mjs';

const cacheBase = 'https://commons.travishavens.com/_cache/v3/';
const groupSize = 20;
const maxAge = 3600;

export function budgetLimit(input) {
  const value = /^[1-9]\d*$/.test(String(input)) ? Number(input) : 0;
  return value >= 46 && value <= 900 ? value : 46;
}

export class ReaderError extends Error {}

// Create one instance per tool call. Only catalog and guide data can be cached.
export function library(cache, config) {
  const budget = budgetLimit(config);
  let used = 0;
  const remaining = () => budget - used;
  const charge = () => {
    if (!remaining()) throw new ReaderError('Search is still warming. Please try again.');
    used++;
  };

  async function read(key) {
    if (!cache || !remaining()) return;
    charge();
    try {
      const response = await cache.match(cacheBase + key);
      if (response) return JSON.parse(await boundedText(response, 6000000));
    } catch { /* An unavailable cache is a miss. */ }
  }

  async function write(key, value, lifetime = maxAge) {
    if (!cache || !remaining() || lifetime < 1) return;
    charge();
    try {
      await cache.put(cacheBase + key, Response.json(value, {
        headers: { 'Cache-Control': 'public, max-age=' + lifetime }
      }));
    } catch { /* A successful read can still serve this request. */ }
  }

  async function list() {
    const hit = await read('index');
    if (Array.isArray(hit) && hit.length) return hit;
    charge();
    const catalog = parseCatalog(await publicExport(catalogId, new Set([catalogId])));
    await write('index', catalog);
    return catalog;
  }

  async function download(id, allowed) {
    charge();
    return guideText(await publicExport(id, allowed));
  }

  // Every cached group must match the current ordered IDs. Never serve
  // metadata from that group, since titles and sections may have changed.
  async function loadGroup(guides, offset) {
    const members = guides.slice(offset, offset + groupSize);
    const key = 'group/' + (offset / groupSize);
    const hit = await read(key);
    const now = Math.floor(Date.now() / 1000);
    const ids = members.map(g => g.id);
    const valid = hit?.until > now && hit.ids?.length === ids.length &&
      ids.every((id, index) => id === hit.ids[index]) && Array.isArray(hit.text);
    const text = members.map((_, i) => valid && typeof hit.text[i] === 'string' ? hit.text[i] : null);
    return { members, key, ids, text, until: valid ? hit.until : now + maxAge };
  }

  async function get(input) {
    const guides = await list();
    const key = input.trim();
    const lower = key.toLowerCase();
    const exact = guides.filter(g => g.title.toLowerCase() === lower);
    const matches = exact.length ? exact : guides.filter(g => g.title.toLowerCase().includes(lower));
    const guide = guides.find(g => g.id === key) || (matches.length === 1 && matches[0]);
    if (!key || !guide) throw new ReaderError('No unique guide matches that ID or title.');
    const index = guides.indexOf(guide);
    const group = await loadGroup(guides, index - index % groupSize);
    let text = group.text[index % groupSize];
    if (!text) {
      const point = 'guide/' + guide.id;
      text = await read(point);
      if (typeof text !== 'string' || !text) {
        text = await download(guide.id, new Set(guides.map(g => g.id)));
        await write(point, text);
      }
    }
    return { ...guide, text };
  }

  async function search(query) {
    const terms = queryTerms(query);
    if (!terms.length) throw new ReaderError('Enter a topic to search for.');
    const guides = await list();
    if (guides.length > Math.max(140, Math.floor((budget - 50) / 2))) {
      throw new ReaderError('Search capacity reached. Use list_guides for now.');
    }
    const allowed = new Set(guides.map(g => g.id));
    const best = [];
    let searched = 0;
    const groups = Math.ceil(guides.length / groupSize);
    const deadline = Date.now() + 15000;
    for (let number = 0; number < groups; number++) {
      const group = await loadGroup(guides, number * groupSize);
      const { members, text, key, ids, until } = group;
      const missing = () => members.map((_, i) => i).filter(i => !text[i]);
      const before = missing().length;
      // Preserve capacity for other cached groups and one write. If possible,
      // retry a single transient miss without discarding any good neighbors.
      const reserve = cache ? groups - number : 0;
      for (let pass = 0; pass < 2 && before; pass++) {
        const laterGuides = guides.length - number * groupSize - members.length;
        const room = remaining() - reserve - (pass ? laterGuides + groups - number - 1 : 0);
        const queue = missing().slice(0, Math.max(0, room));
        for (let i = 0; i < queue.length && Date.now() < deadline; i += 4) {
          await Promise.all(queue.slice(i, i + 4).map(async index => {
            try { text[index] = await download(ids[index], allowed); }
            catch { /* Missing documents stay eligible on the next search. */ }
          }));
        }
      }
      if (missing().length < before) {
        await write(key, { ids, until, text }, until - Math.floor(Date.now() / 1000));
      }
      for (const [i, guide] of members.entries()) {
        if (!text[i]) continue;
        searched++;
        consider(best, terms, guide, text[i]);
      }
    }
    return {
      results: best.map(item => item.guide),
      operations: { used, budget },
      note: searched === guides.length ? null :
        'Searched ' + searched + ' of ' + guides.length + ' guides. Some guides were unavailable or are still warming. Try again later or use the guide list.'
    };
  }
  return { list, get, search };
}
