const fold = s => s.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
const singular = word => /[a-z]{3,}s$/.test(word) && !/(ss|us|is)$/.test(word)
  ? word.slice(0, -1) : word;
const words = s => (fold(s).match(/[\p{L}\p{N}]+/gu) || []).map(singular);
const filler = new Set('a an the is my me how can i help with what for to in about guide guides find commons havens show and of'.split(' '));

export function queryTerms(query) {
  const terms = [...new Set(words(query))];
  const subjects = terms.filter(word => !filler.has(word));
  return subjects.length ? subjects : terms;
}

// Keep the best five, so a search never holds the entire collection in memory.
export function consider(best, terms, guide, text) {
  const title = new Set(words(guide.title));
  const section = new Set(words(guide.section));
  const body = new Set(words(text));
  let score = 0;
  for (const word of terms) {
    if (title.has(word)) score += 10;
    if (section.has(word)) score += 2;
    if (body.has(word)) score++;
  }
  if (!score) return;
  if (words(guide.title).join(' ').includes(terms.join(' '))) score += 15;
  const normalized = fold(text);
  const locations = terms.map(word => normalized.indexOf(word)).filter(i => i >= 0);
  const start = locations.length ? Math.max(0, Math.min(...locations) - 55) : 0;
  const excerpt = text.slice(start, start + 230).replace(/\s+/g, ' ').trim();
  best.push({ score, guide: { ...guide, excerpt } });
  best.sort((a, b) => b.score - a.score || a.guide.title.localeCompare(b.guide.title, 'en'));
  if (best.length > 5) best.pop();
}
