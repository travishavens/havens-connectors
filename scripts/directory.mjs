import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const introduction = 'Connect a public collection of guides to an AI app that supports custom MCP connectors.';
const privacy = 'Your app may send search terms and guide requests to the connector. Leave out personal details. Your AI app’s privacy policy also applies.';

// Only public, read-only collections fit this directory. Review new hosts and access models separately.
function validate({ connectors }) {
  assert.ok(Array.isArray(connectors) && connectors.length, 'Expected at least one public connector');
  const ids = new Set();
  for (const c of connectors) {
    assert.match(c.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(!ids.has(c.id), 'Duplicate connector');
    ids.add(c.id);
    assert.equal(c.endpoint, `https://${c.id}.travishavens.com/mcp`);
    assert.match(c.guides, /^https:\/\/sites\.google\.com\/view\/[a-z0-9-]+$/);
    assert.equal(c.setup, c.guides + '/connect-your-ai');
    assert.match(c.guide, /^https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]+\/edit$/);
    assert.equal(c.access, 'Read only');
    for (const field of ['name', 'description', 'signIn', 'example', 'guideLabel']) {
      assert.match(c[field], /^[\p{L}\p{N}][\p{L}\p{N} .,?!'’()-]*$/u, 'Check public copy for ' + field);
    }
  }
}

const styles = `
*{box-sizing:border-box}
:root{--paper:#f8f7f1;--ink:#143f3d;--muted:#465f5b;--teal:#13665c;--line:#c2d1c9;--gold:#e5b657}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.55 system-ui,sans-serif}
body>header,body>main,body>footer{width:min(1040px,88%);margin:auto}
header{display:flex;align-items:center;gap:13px;padding:29px 0;border-bottom:1px solid var(--line)}
h1,h2,h3,p{margin:0}
h1,h2,h3,.question{font-family:Georgia,serif;font-weight:400;line-height:1.14}
h1{font-size:clamp(22px,3vw,28px);letter-spacing:-.035em}
h2{font-size:clamp(44px,6vw,76px);letter-spacing:-.056em}
h3{font-size:27px;letter-spacing:-.025em}
a{color:var(--teal);font-weight:600;text-underline-offset:.28em;text-decoration-thickness:1px;font-size:15px}
a::after{content:' ↗';display:inline-block;margin-left:5px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid #a74d0b;outline-offset:4px}
article{padding:clamp(25px,4vw,52px) 0;border-bottom:1px solid var(--line)}
.hero{display:grid;grid-template-columns:1.7fr 1fr;align-items:center;gap:25px}
.art{display:block;width:100%;max-width:365px;justify-self:end}
.intro{font-size:clamp(17px,1.7vw,21px);max-width:47ch;color:var(--muted);margin:14px 0 21px}
.limits,.limits span{display:flex;align-items:center;flex-wrap:wrap}
.limits{gap:9px 22px;font-weight:550;font-size:14px}
.limits span{gap:7px}
.steps{display:grid;grid-template-columns:1fr 1fr;gap:clamp(26px,5vw,74px);margin-top:clamp(30px,4vw,52px)}
section{min-width:0}
h3{display:flex;align-items:center;gap:11px}
.number{font:600 14px system-ui,sans-serif;border-radius:50%;background:var(--ink);color:#fff;width:29px;height:29px;display:grid;place-items:center;flex:none}
.help{color:var(--muted);font-size:16px;margin:13px 0 16px}
.copy{display:flex;align-items:center;gap:8px;border:1px solid #96afa7;background:white;padding:7px;border-radius:11px}
input{font:14px/1.35 ui-monospace,monospace;min-width:0;flex:1;color:var(--ink);background:none;border:0;padding:8px}
button{background:var(--teal);border:0;border-radius:6px;display:flex;align-items:center;justify-content:center;gap:7px;color:white;font:600 15px system-ui,sans-serif;cursor:pointer;min-height:43px;padding:0 16px}
button[hidden]{display:none}
button:hover{background:var(--ink)}
.status{font-size:14px;color:var(--teal)}
.status:not(:empty){margin-top:8px}
.question{margin:15px 0 16px;border-left:3px solid var(--gold);padding-left:17px;font-size:clamp(20px,1.7vw,23px);line-height:1.43}
.more{display:inline-block;margin-top:14px}
footer{font-size:14px;line-height:1.6;color:var(--muted);padding:22px 0 34px}
footer strong{color:var(--ink);margin-right:8px}
@media(max-width:1040px){
 .steps{grid-template-columns:1fr;gap:32px}.copy,.help,.question{max-width:610px}
}
@media(max-width:670px){
 header{padding:19px 0}.hero{display:block}.art{display:none}
 h2{font-size:clamp(34px,10.6vw,55px)}h3{font-size:24px}.limits{gap:10px 16px}
 .intro{margin:11px 0 16px}.limits a{flex-basis:100%}
 input{font-size:16px}button{width:100%}.copy{display:grid;grid-template-columns:100%;gap:3px}
}
@media(max-width:430px){input{font-size:clamp(12px,3.4vw,15px);padding:8px 0;letter-spacing:-.03em}}
`;

const copy = `
for (const section of document.querySelectorAll('.connect')) {
  const field = section.querySelector('input');
  const button = section.querySelector('button');
  const status = section.querySelector('[role=status]');
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = 'Address copied.';
    } catch {
      field.focus();
      field.select();
      status.textContent = 'Address selected. Use your device’s Copy command.';
    }
  });
}
`;

const illustration = `<svg class="art" viewBox="0 0 360 224" fill="none" aria-hidden="true">
  <circle cx="184" cy="112" r="107" fill="#deebe2"/>
  <ellipse cx="184" cy="197" rx="149" ry="12" fill="#aac8b8"/>
  <g stroke="#143f3d" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
    <path fill="#19685c" d="M25 92Q108 73 175 106Q236 78 322 94L342 189Q265 175 191 203Q174 211 158 203Q99 176 13 190Z"/>
    <path fill="#d0ddd1" d="M32 86Q111 68 175 100Q245 68 315 86L330 179Q242 162 175 197Q106 164 24 180Z"/>
    <path fill="#fffdf5" d="M175 193Q118 150 32 171L40 72Q120 56 175 96Q225 54 306 72L321 170Q232 150 175 193Z"/>
    <path d="M175 96V193"/>
    <path fill="#efbc57" d="M72 68L91 68L87 114L78 105L69 113Z"/>
    <path stroke="#72998b" stroke-width="3" d="M105 91Q129 94 153 108M103 104Q130 107 153 121M58 128Q108 117 151 141M57 142Q98 134 130 146M200 131Q234 113 291 118M200 145Q230 127 279 131M201 158Q218 148 242 145"/>
    <path fill="#13665c" d="M210 16H276Q301 16 301 42V63Q301 87 276 87H237L208 109L211 87Q184 85 184 61V42Q184 16 210 16Z"/>
    <path stroke="#d49a37" stroke-width="4" d="M135 30L145 45M119 48L134 54M158 22L161 39M322 30L330 18M328 47L345 43"/>
  </g>
  <g fill="#fffdf5"><circle cx="219" cy="51" r="6"/><circle cx="242" cy="51" r="6"/><circle cx="265" cy="51" r="6"/></g>
</svg>`;

function icon(path) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

function entry(c) {
  return `<article id="${c.id}" aria-labelledby="${c.id}-heading">
  <div class="hero">
    <div>
      <h2 id="${c.id}-heading">${c.name}</h2>
      <p class="intro">${c.description}</p>
      <div class="limits">
        <span>${icon('M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20')}${c.access}</span>
        <span>${icon('M6 11V8a6 6 0 0 1 12 0M4 11H20V21H4ZM12 15V17')}${c.signIn}</span>
        <a href="${c.guides}">Browse the guides</a>
      </div>
    </div>
    ${illustration}
  </div>
  <div class="steps">
    <section class="connect">
      <h3><span class="number">1</span>Add the connector</h3>
      <p class="help">In an AI app that supports custom MCP connectors, add a connector named ${c.name} and paste this address.</p>
      <div class="copy">
        <input readonly aria-label="${c.name} connector address" value="${c.endpoint}" spellcheck="false">
        <button hidden type="button" aria-label="Copy ${c.name} address">${icon('M9 9H21V21H9ZM5 15H3V3H15V5')}Copy</button>
      </div>
      <p class="status" role="status"></p>
      <a class="more" href="${c.setup}">Get setup help</a>
    </section>
    <section>
      <h3><span class="number">2</span>Try a question</h3>
      <p class="question">“${c.example}”</p>
      <a href="${c.guide}">${c.guideLabel}</a>
    </section>
  </div>
</article>`;
}

const hash = code => "'sha256-" + createHash('sha256').update(code).digest('base64') + "'";

function page(connectors) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hash(copy)}; style-src ${hash(styles)}; base-uri 'none'; connect-src 'none'; form-action 'none'">
<title>Havens Connectors</title>
<style>${styles}</style>
</head>
<body>
<header>
  <svg width="38" height="38" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <rect width="40" height="40" rx="11" fill="#143f3d"/>
    <g stroke-width="3" stroke-linecap="round">
      <path stroke="#f8f7f1" d="M19 25L16 28A6 6 0 0 1 8 20L14 14Q18 10 23 14"/>
      <path stroke="#efbc57" d="M21 15L24 12A6 6 0 0 1 32 20L26 26Q22 30 17 26"/>
      <path stroke="#f8f7f1" d="M16 23L24 17"/>
    </g>
  </svg>
  <h1>Havens Connectors</h1>
</header>
<main>
${connectors.map(entry).join('\n')}
</main>
<footer><strong>Privacy</strong> ${privacy}</footer>
<script>${copy}</script>
</body>
</html>
`;
}

function listing(c) {
  return `## ${c.name}

${c.description}

**${c.access}** · ${c.signIn} · [Browse the guides](${c.guides})

1. Add a custom MCP connector named **${c.name}**. Paste the address below.
2. Ask your app “${c.example}”

~~~text
${c.endpoint}
~~~

[Get setup help](${c.setup}) · [${c.guideLabel}](${c.guide}) · [Connector source](connectors/${c.id}/)`;
}

export function render(catalog) {
  validate(catalog);
  return {
    'index.html': page(catalog.connectors),
    'README.md': `# Havens Connectors

${introduction}

${catalog.connectors.map(listing).join('\n\n')}

## Privacy

${privacy}

## About the directory

Save [index.html](index.html) and open it in a browser to use the directory offline. Opening guides and using a connector require internet access.

[The catalog](catalog.json) supplies both this page and the offline directory. To update them, edit the catalog and run \`node scripts/directory.mjs\` with Node.js 22.12 or later. Run \`node scripts/directory.mjs --check\` to check for differences and \`node --test test/directory.test.mjs\` to test the directory.

The code uses the [MIT license](LICENSE).
`
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  assert.ok(!args.length || (args.length === 1 && args[0] === '--check'), 'Expected --check or no arguments');
  const catalog = JSON.parse(readFileSync(new URL('catalog.json', root), 'utf8'));
  for (const [name, contents] of Object.entries(render(catalog))) {
    const path = new URL(name, root);
    if (!args.length) writeFileSync(path, contents);
    else if (readFileSync(path, 'utf8') !== contents) {
      console.error(name + ' is out of date. Run node scripts/directory.mjs');
      process.exitCode = 1;
    }
  }
}
