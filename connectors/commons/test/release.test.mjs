import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guideText, parseCatalog, boundedText } from '../src/public-docs.mjs';
import { consider, queryTerms } from '../src/search.mjs';
import { budgetLimit } from '../src/library.mjs';

test('the development configuration has no active domains or alternative public URLs', () => {
  const file = new URL('../wrangler.jsonc', import.meta.url);
  const config = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(config.name, 'havens-commons-local');
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  for (const key of ['routes','route','env','triggers']) assert.equal(config[key], undefined);
  assert.equal(config.observability.enabled, false);
  assert.equal(config.vars.OPERATIONS_BUDGET, 900);
  assert.equal(config.ratelimits[0].name, 'COMMONS_RATE_LIMITER');
});

test('marked comments and suggestions cannot enter a result or index', () => {
  for (const marker of ['<sup><a href="#cmnt1">note</a></sup>', '<a id="cmnt_ref2">note</a>',
    '<ins>addition</ins>', '<del>removed</del>', '<span data-suggestion-id="1">alternative</span>']) {
    const html = '<body><p>Public copy</p>' + marker + '</body>';
    assert.throws(() => guideText(html), /markup/);
    assert.throws(() => parseCatalog(html), /markup/);
  }
  assert.equal(guideText('<body><p>One &amp; two</p><p hidden>Unlisted</p><p>Three</p></body>'),
    'One & two\nThree');
});

test('singular searches find plural titles and preserve the original title', () => {
  const best = [];
  consider(best, queryTerms('scam'), {title:'Voice scams', section:'Safety'}, 'Call back.');
  assert.equal(best[0].guide.title, 'Voice scams');
  assert.deepEqual(queryTerms('status'), ['status']);
});

test('byte limits hold for a multibyte export and invalid budgets use a low fallback', async () => {
  await assert.rejects(boundedText(new Response('ééé'), 5), RangeError);
  for (const value of [null, '', '46.5', '9000', true, 45, 901]) assert.equal(budgetLimit(value), 46);
  assert.equal(budgetLimit('900'), 900);
});
