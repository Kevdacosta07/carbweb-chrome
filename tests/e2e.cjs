// Test de bout en bout dans Google Chrome : l'extension non empaquetée est chargée par le protocole DevTools
// (Chrome 137 et plus ignore --load-extension), puis chaque service est imité par une page locale servie à
// sa vraie adresse (interception réseau de Playwright). Aucune requête ne part vers les vrais services.
//
// Usage : PLAYWRIGHT_CORE=/chemin/vers/playwright-core node tests/e2e.cjs [--headed] [--screens]
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const ROOT = path.resolve(__dirname, '..');
const HEADED = process.argv.includes('--headed');
const SCREENS = process.argv.includes('--screens');
const MARKER = 'zebrafish'; // mot présent dans chaque réponse : il ne doit jamais apparaître dans le stockage

// Gabarits : réponse en cours, puis réponse terminée, à la façon de chaque service.
const FIXTURES = {
    chatgpt: {
        // DOM de décembre 2026 (relevé sur chatgpt.com), bouton Stop en français.
        url: 'https://chatgpt.com/c/test',
        wrap: (i, inner) => `<div data-chatgpt-assistant-response="" data-chatgpt-search-message-ids="msg-${i}"><div data-markdown-text-style="assistant-message">${inner}</div><button>Copier</button></div>`,
        stop: '<button aria-label="Arrêter"></button>',
        label: '<button aria-label="Sélectionner le modèle ChatGPT">6 Pro</button>',
        expectModel: 'gpt-6.2-sol',
        detected: true,
    },
    claude: {
        url: 'https://claude.ai/chat/test',
        wrap: (i, inner) => `<div data-is-streaming="true"><div class="font-claude-response">${inner}</div></div>`,
        stop: '<button aria-label="Stop response">Stop</button>',
        label: '<button data-testid="model-selector-dropdown">Claude Opus 5.5</button>',
        doneAttr: ['data-is-streaming', 'false'],
        expectModel: 'claude-opus-5-5',
        detected: true,
    },
    gemini: {
        url: 'https://gemini.google.com/app/test',
        wrap: (i, inner) => `<model-response><message-content>${inner}</message-content></model-response>`,
        stop: '<button class="stop" aria-label="Stop response">Stop</button>',
        label: '<div data-test-id="bard-mode-menu-button">2.5 Pro</div>',
        expectModel: 'gemini-pro-latest',
        detected: true,
    },
    mistral: {
        url: 'https://chat.mistral.ai/chat/test',
        wrap: (i, inner) => `<div data-message-author-role="assistant">${inner}</div>`,
        stop: '<button aria-label="Stop generation">Stop</button>',
        expectModel: 'mistral-large-4',
        detected: false,
    },
    perplexity: {
        url: 'https://www.perplexity.ai/search/test',
        wrap: (i, inner) => `<div id="markdown-content-${i}" class="prose">${inner}</div>`,
        stop: '<button aria-label="Stop">Stop</button>',
        expectModel: 'unknown',
        detected: false,
    },
    copilot: {
        url: 'https://copilot.microsoft.com/chats/test',
        wrap: (i, inner) => `<div data-content="ai-message">${inner}</div>`,
        stop: '<button data-testid="stop-button">Stop</button>',
        expectModel: 'gpt-6.2-sol',
        detected: false,
    },
};

// Interface « octane » de ChatGPT, relevée sur chatgpt.com sans compte : deux paragraphes, identifiant provisoire.
const OCTANE = {
    url: 'https://chatgpt.com/octane/test',
    wrap: (i, inner) => `<li data-message-role="assistant" data-message-streaming="" id="pending-${i}"><h4 aria-label="ChatGPT a dit :"></h4><div data-assistant-markdown-root="" data-stream-target=""><p>Premier paragraphe.</p>${inner}</div><div data-message-actions=""><button aria-label="Copier">Copier</button></div></li>`,
    finish: (el) => { el.removeAttribute('data-message-streaming'); el.id = 'msg-final-' + el.id.replace('pending-', ''); },
    stop: '<button aria-label="Arrêter la génération"></button>',
};

const words = (n, seed) => Array.from({ length: n }, (_, i) => (i === 3 ? MARKER : `mot${seed}x${i}`)).join(' ');

/** Page de chat factice : un historique déjà affiché, puis une réponse diffusée par morceaux après Entrée. */
function chatPage(f, { historyWords = 50, answerWords = 200 } = {}) {
    const wrap = f.wrap.toString();
    return `<!doctype html><meta charset="utf-8"><title>test</title>
<body>${f.label || ''}
<main id="thread">${f.wrap(0, `<p>${words(historyWords, 'h')}</p>`)}</main>
<div id="controls"></div>
<textarea id="prompt"></textarea>
<script>
const wrap = ${wrap};
const STOP = ${JSON.stringify(f.stop)};
const DONE = ${JSON.stringify(f.doneAttr || null)};
const FINISH = ${f.finish ? f.finish.toString() : 'null'};
let n = 0;
if (DONE) document.querySelectorAll('#thread > *').forEach((e) => e.setAttribute(DONE[0], DONE[1]));
if (FINISH) document.querySelectorAll('#thread > *').forEach((e) => FINISH(e));
window.__stream = (total, chunk = 5, delay = 80) => new Promise((resolve) => {
  n++;
  const holder = document.createElement('div');
  holder.innerHTML = wrap(n, '<p></p>');
  const el = holder.firstElementChild;
  document.getElementById('thread').append(el);
  document.getElementById('controls').innerHTML = STOP;
  const p = el.querySelector('p');
  let i = 0;
  const t = setInterval(() => {
    const part = [];
    for (let k = 0; k < chunk && i < total; k++, i++) part.push(i === 3 ? '${MARKER}' : 'rep' + n + 'w' + i);
    p.textContent += (p.textContent ? ' ' : '') + part.join(' ');
    if (i >= total) {
      clearInterval(t);
      document.getElementById('controls').innerHTML = '';
      if (DONE) el.setAttribute(DONE[0], DONE[1]);
      if (FINISH) FINISH(el);
      resolve();
    }
  }, delay);
});
document.getElementById('prompt').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); window.__stream(window.__answerWords || ${answerWords}); }
});
</script>`;
}

/**
 * Page de résultats Google factice qui reprend la structure relevée le 3 décembre 2026 : texte dans
 * [data-container-id="main-col"], sources dans rhs-col, pastilles et marqueurs à exclure,
 * data-complete="false" pendant la génération (avec une pause plus longue que le délai d'attente).
 */
function googlePage(answerWords = 120) {
    return `<!doctype html><meta charset="utf-8"><title>test - Recherche Google</title>
<body><div id="center_col"><div id="ovw"><div><h2>Aperçu IA</h2>
<div data-subtree="aimc"><span data-ignore-copy>Le Mode IA a répondu :</span>
<div data-container-id="main-col"><div id="ovw-text" data-complete="false"></div>
<button data-icl-uuid="x">source exemple +2</button><span data-skip-highlighting>marqueur caché</span></div>
<div data-container-id="rhs-col">${words(25, 's')}</div></div></div></div>
<div id="rso"><div class="g"><a href="https://example.com"><h3>Résultat classique</h3></a><span>${words(30, 'r')}</span></div></div></div>
<script>
let i = 0;
const box = document.getElementById('ovw-text');
const step = () => {
  const part = [];
  for (let k = 0; k < 6 && i < ${answerWords}; k++, i++) part.push(i === 3 ? '${MARKER}' : 'g' + i);
  box.append(' ' + part.join(' '));
  if (i >= ${answerWords}) { box.setAttribute('data-complete', 'true'); return; }
  setTimeout(step, i === 60 ? 4000 : 90);
};
step();
</script>`;
}

const tokensFor = (w) => Math.round(w / 0.75);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'carbweb-e2e-'));
    const context = await chromium.launchPersistentContext(profile, {
        channel: 'chrome',
        headless: !HEADED,
        ignoreDefaultArgs: ['--disable-extensions'],
        args: ['--enable-unsafe-extension-debugging'],
        viewport: { width: 1200, height: 800 },
    });
    const results = [];
    const check = async (name, fn) => {
        try {
            await fn();
            results.push(['ok', name]);
            console.log('  ok  ', name);
        } catch (e) {
            results.push(['FAIL', name, e.message]);
            console.log('  FAIL', name, '\n       ', e.message.split('\n').slice(0, 6).join(' | '));
        }
    };

    try {
        const cdp = await context.browser().newBrowserCDPSession();
        const { id: extId } = await cdp.send('Extensions.loadUnpacked', { path: ROOT });
        const sw = context.serviceWorkers().find((w) => w.url().includes(extId)) || (await context.waitForEvent('serviceworker', { predicate: (w) => w.url().includes(extId) }));
        console.log('Extension chargée :', extId);

        const storage = () => sw.evaluate(() => chrome.storage.local.get(null));
        const totalOf = async (svc) => ((await storage()).stats?.total || {})[svc] || null;
        const waitFor = async (fn, ms = 15000) => {
            const end = Date.now() + ms;
            for (;;) {
                const v = await fn();
                if (v) return v;
                if (Date.now() > end) return v;
                await sleep(250);
            }
        };
        // Toute requête réseau hors des pages factices est bloquée et notée.
        const outside = [];
        await context.route('**/*', (route) => {
            const u = route.request().url();
            if (u.startsWith('chrome-extension://') || u.startsWith('data:')) return route.continue();
            outside.push(u);
            return route.abort();
        });

        // Attend que onInstalled ait écrit les réglages par défaut.
        await waitFor(async () => (await storage()).settings);

        for (const [svc, f] of Object.entries(FIXTURES)) {
            await check(`${svc} : historique ignoré, réponse diffusée comptée une fois`, async () => {
                await context.route(f.url.replace(/\/[^/]*\/test$|\/test$/, '') + '/**', (r) => r.fulfill({ contentType: 'text/html', body: chatPage(f) }));
                const page = await context.newPage();
                await page.goto(f.url);
                await sleep(4500); // l'historique doit être jugé puis ignoré
                assert.equal(await totalOf(svc), null, 'historique compté à tort');
                await page.click('#prompt');
                await page.keyboard.press('Enter');
                await page.waitForFunction(() => !document.querySelector('#controls *'), null, { timeout: 15000 });
                const t = await waitFor(async () => (await totalOf(svc))?.n >= 1 && (await totalOf(svc)));
                assert.ok(t, 'réponse non comptée');
                assert.equal(t.n, 1);
                assert.equal(t.tokens, tokensFor(200));
                assert.equal(t.guessed, f.detected ? 0 : 1, 'modèle détecté ou non');
                assert.ok(t.gMin > 0 && t.gMax >= t.gMin && t.whMax >= t.whMin);
                // Le calcul doit correspondre au modèle attendu.
                const fp = await sw.evaluate(([m, tk]) => self.CarbWebFootprint.aiFootprint(self.CarbWebFootprint.findModel(m), tk), [f.expectModel, tokensFor(200)]);
                assert.ok(Math.abs(fp.gMax - t.gMax) < 1e-9, `modèle retenu différent de ${f.expectModel}`);
                await sleep(2500);
                assert.equal((await totalOf(svc)).n, 1, 'compté deux fois');
                await page.close();
            });
        }

        await check('chatgpt (interface octane) : paragraphes séparés, compté une fois', async () => {
            await context.route('https://chatgpt.com/octane/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: chatPage(OCTANE) }));
            const before = (await totalOf('chatgpt')).n;
            const beforeTokens = (await totalOf('chatgpt')).tokens;
            const page = await context.newPage();
            await page.goto(OCTANE.url);
            await sleep(2000);
            await page.click('#prompt');
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !document.querySelector('#controls *'), null, { timeout: 15000 });
            await waitFor(async () => (await totalOf('chatgpt')).n === before + 1);
            await sleep(2500);
            const t = await totalOf('chatgpt');
            assert.equal(t.n, before + 1, 'compté une fois');
            // « Premier paragraphe. » (2 mots) + 200 mots diffusés, sans « Copier ».
            assert.equal(t.tokens - beforeTokens, tokensFor(202));
            await page.close();
        });

        await check('chatgpt : réponse réaffichée par le site (même id) non recomptée', async () => {
            const page = await context.newPage();
            await page.goto(FIXTURES.chatgpt.url);
            await sleep(1500);
            const before = (await totalOf('chatgpt')).n;
            await page.click('#prompt');
            await page.evaluate(() => (window.__answerWords = 80));
            await page.keyboard.press('Enter');
            await waitFor(async () => (await totalOf('chatgpt')).n === before + 1);
            // Le site remplace l'élément par une copie identique.
            await page.evaluate(() => {
                const el = document.querySelector('[data-chatgpt-search-message-ids="msg-1"]');
                el.replaceWith(el.cloneNode(true));
            });
            await page.keyboard.press('Shift+Tab');
            await sleep(4000);
            assert.equal((await totalOf('chatgpt')).n, before + 1);
            await page.close();
        });

        await check('google : Aperçu IA compté sans les résultats classiques', async () => {
            await context.route('https://www.google.ch/search**', (r) => r.fulfill({ contentType: 'text/html', body: googlePage(120) }));
            const page = await context.newPage();
            await page.goto('https://www.google.ch/search?q=empreinte+carbone+ia');
            const t = await waitFor(async () => (await totalOf('google'))?.n >= 1 && (await totalOf('google')), 20000);
            assert.ok(t, 'aperçu non compté');
            assert.equal(t.n, 1);
            // Seulement les 120 mots générés : ni titre, ni sources, ni pastilles, ni résultats classiques.
            assert.equal(t.tokens, tokensFor(120));
            await page.close();
        });

        await check('recherche sans IA : Google, Bing, DuckDuckGo et Brave basculés, compte, retour sur « Tous » possible', async () => {
            const engineHosts = ['www.bing.com', 'duckduckgo.com', 'noai.duckduckgo.com', 'search.brave.com'];
            await context.route((u) => engineHosts.includes(u.hostname), (r) =>
                r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>moteur</title><p>résultats</p>' }));
            await context.route((u) => u.hostname === 'www.google.ch' && u.searchParams.get('udm') === '14', (r) =>
                r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Web</title><div id="rso">résultats web</div>' }));
            const s = (await storage()).settings;
            const googleBefore = (await totalOf('google')).n;
            await sw.evaluate((settings) => chrome.storage.local.set({ settings }), { ...s, noAiSearch: true });
            const page = await context.newPage();
            await page.goto('https://www.google.ch/search?q=sans+ia&hl=fr');
            await page.waitForURL(/udm=14/, { timeout: 10000 });
            assert.match(page.url(), /q=sans\+ia/);
            const st = await waitFor(async () => (await storage()).stats.avoided?.total === 1 && (await storage()).stats);
            assert.ok(st, 'recherche sans IA non comptée');
            assert.deepEqual(Object.keys(st.avoided).sort(), ['days', 'total']);
            // L'utilisateur clique sur « Tous » : même recherche sans udm, l'extension ne rebascule pas.
            await page.goto('https://www.google.ch/search?q=sans+ia&hl=fr');
            await sleep(1500);
            assert.ok(!/udm=14/.test(page.url()), 'retour sur « Tous » bloqué');
            // Une autre recherche bascule de nouveau.
            await page.goto('https://www.google.ch/search?q=autre+question');
            await page.waitForURL(/udm=14/, { timeout: 10000 });
            await waitFor(async () => (await storage()).stats.avoided?.total === 2);
            // Bing, DuckDuckGo et Brave : chacun vers sa version sans IA.
            const engines = [
                ['https://www.bing.com/search?q=sans+ia', /^https:\/\/www\.bing\.com\/search\?q=sans\+ia&webscp=1$/],
                ['https://duckduckgo.com/?q=sans+ia&ia=web', /^https:\/\/noai\.duckduckgo\.com\/\?q=sans\+ia&ia=web$/],
                ['https://search.brave.com/search?q=sans+ia', /^https:\/\/search\.brave\.com\/search\?q=sans\+ia&summary=0$/],
            ];
            for (const [i, [from, to]] of engines.entries()) {
                await page.goto(from);
                await page.waitForURL(to, { timeout: 10000 });
                await waitFor(async () => (await storage()).stats.avoided?.total === 3 + i);
            }
            // Duck.ai (ia=chat) n'est pas basculé.
            await page.goto('https://duckduckgo.com/?q=autre&ia=chat');
            await sleep(1500);
            assert.match(page.url(), /^https:\/\/duckduckgo\.com\//);
            await page.close();
            await sw.evaluate((settings) => chrome.storage.local.set({ settings }), s);
            // Réglage coupé : plus de bascule.
            const p2 = await context.newPage();
            await p2.goto('https://www.google.ch/search?q=encore');
            await sleep(1500);
            assert.ok(!/udm=14/.test(p2.url()));
            await p2.close();
            await waitFor(async () => (await totalOf('google')).n >= googleBefore + 1, 20000);
        });

        await check('diagnostic : le content script répond à la popup', async () => {
            const page = await context.newPage();
            await page.goto(FIXTURES.claude.url);
            await sleep(1000);
            const replies = await sw.evaluate(async () => {
                const tabs = await chrome.tabs.query({});
                const out = [];
                for (const t of tabs) out.push(await chrome.tabs.sendMessage(t.id, { type: 'carbweb:which' }).catch(() => null));
                return out.filter(Boolean);
            });
            const r = replies.find((x) => x.service === 'claude');
            assert.ok(r, 'pas de réponse');
            assert.equal(r.host, 'claude.ai');
            assert.equal(r.found, 1, 'historique seulement');
            assert.equal(r.counted, 0);
            // Après une réponse, la popup reçoit un aperçu : extrait, mots, modèle.
            await page.click('#prompt');
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !document.querySelector('#controls *'), null, { timeout: 15000 });
            await sleep(2500);
            const again = (await sw.evaluate(async () => {
                const out = [];
                for (const t of await chrome.tabs.query({})) out.push(await chrome.tabs.sendMessage(t.id, { type: 'carbweb:which' }).catch(() => null));
                return out.filter(Boolean);
            })).find((x) => x.service === 'claude');
            assert.equal(again.counted, 1);
            assert.equal(again.items.length, 1);
            assert.equal(again.items[0].words, 200);
            assert.equal(again.items[0].model, 'claude-opus-5-5');
            assert.match(again.items[0].excerpt, /^rep\d+w0 rep\d+w1 rep\d+w2 zebrafish .*\[\.\.\.\]/);
            await page.close();
        });

        await check('site désactivé : rien n\'est compté', async () => {
            const s = (await storage()).settings;
            await sw.evaluate((settings) => chrome.storage.local.set({ settings }), { ...s, disabledSites: ['copilot.microsoft.com'] });
            const before = (await totalOf('copilot')).n;
            const page = await context.newPage();
            await page.goto(FIXTURES.copilot.url);
            await page.click('#prompt');
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !document.querySelector('#controls *'), null, { timeout: 15000 });
            await sleep(3000);
            assert.equal((await totalOf('copilot')).n, before);
            await sw.evaluate((settings) => chrome.storage.local.set({ settings }), s);
            await page.close();
        });

        await check('service décoché : rien n\'est compté', async () => {
            const s = (await storage()).settings;
            await sw.evaluate((settings) => chrome.storage.local.set({ settings }), { ...s, services: { ...s.services, mistral: false } });
            const before = (await totalOf('mistral')).n;
            const page = await context.newPage();
            await page.goto(FIXTURES.mistral.url);
            await page.click('#prompt');
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => !document.querySelector('#controls *'), null, { timeout: 15000 });
            await sleep(3000);
            assert.equal((await totalOf('mistral')).n, before);
            await sw.evaluate((settings) => chrome.storage.local.set({ settings }), s);
            await page.close();
        });

        await check('stockage : seulement des compteurs, aucun texte de réponse', async () => {
            const raw = JSON.stringify(await storage());
            assert.ok(!raw.includes(MARKER), 'un mot de réponse est stocké');
            assert.ok(!/rep\d+w\d+|mot\w+x\d+/.test(raw), 'un fragment de réponse est stocké');
            const stats = (await storage()).stats;
            for (const day of Object.values(stats.days)) for (const b of Object.values(day)) assert.deepEqual(Object.keys(b).sort(), ['gMax', 'gMin', 'guessed', 'n', 'tokens', 'whMax', 'whMin']);
            const { recent } = await storage();
            assert.ok(recent.length >= 8, 'journal des dernières réponses');
            for (const r of recent) assert.deepEqual(Object.keys(r).sort(), ['gMax', 'gMin', 'model', 'modelDetected', 'service', 't', 'tokens', 'whMax', 'whMin']);
        });

        await check('aucune requête réseau de l\'extension', async () => {
            const ours = outside.filter((u) => !Object.values(FIXTURES).some((f) => u.startsWith(new URL(f.url).origin)) && !/^https:\/\/(carbweb\.ch|www\.google\.ch|www\.bing\.com|duckduckgo\.com|noai\.duckduckgo\.com|search\.brave\.com)\//.test(u));
            assert.deepEqual(ours, []);
        });

        await check('popup : chiffres et équivalences affichés', async () => {
            const page = await context.newPage();
            await page.setViewportSize({ width: 340, height: 600 });
            await page.goto(`chrome-extension://${extId}/src/popup/popup.html`);
            await page.waitForFunction(() => document.querySelector('#count').textContent !== '0');
            const text = await page.locator('body').innerText();
            assert.match(text, /Aujourd'hui|Today|Heute/);
            assert.match(text, /recharges de smartphone|smartphone charges|Smartphone-Ladungen/);
            assert.ok(!/[—–]/.test(text), 'tiret long affiché');
            const n = Number((await page.textContent('#count')).replace(/\D/g, ''));
            const total = Object.values((await storage()).stats.total).reduce((a, b) => a + b.n, 0);
            assert.equal(n, total, `popup ${n}, stockage ${total}: ${text.slice(0, 300)}`);
            assert.equal(await page.locator('#services li').count(), 7);
            // Conseil personnalisé et réglage de la recherche sans IA.
            await page.waitForSelector('#tip:not([hidden])');
            const tip = await page.textContent('#tip-text');
            assert.ok(tip.length > 40 && !tip.includes('$'), `conseil : ${tip}`);
            const first = tip;
            await page.click('#tip-next');
            await page.waitForFunction((t) => document.querySelector('#tip-text').textContent !== t, first);
            assert.equal(await page.isChecked('#noai'), false);
            await page.check('#noai');
            await waitFor(async () => (await storage()).settings.noAiSearch === true);
            await page.waitForFunction(() => /5/.test(document.querySelector("#noai-sub").textContent));
            await page.uncheck('#noai');
            await waitFor(async () => (await storage()).settings.noAiSearch === false);
            if (SCREENS) {
                const shot = await page.screenshot({ fullPage: true });
                fs.writeFileSync(path.join(ROOT, 'store/popup-today.png'), shot);
                const card = await context.newPage();
                await card.setViewportSize({ width: 1280, height: 800 });
                await card.setContent(`<style>body{margin:0;height:800px;display:flex;align-items:center;justify-content:center;gap:72px;background:#ecfdf5;font:600 18px system-ui;color:#064e3b}
                  h1{font-size:44px;line-height:1.15;margin:0 0 18px;color:#022c22}p{margin:0 0 10px;font-weight:500;color:#065f46;max-width:470px}
                  .shot{height:740px;border-radius:16px;box-shadow:0 20px 50px rgba(6,78,59,.25)}</style>
                  <div><h1>L'empreinte carbone<br>de vos réponses d'IA</h1>
                  <p>ChatGPT, Claude, Gemini, Le Chat, Perplexity, Copilot et l'Aperçu IA de Google.</p>
                  <p>Estimation EcoLogits en Wh et en g CO₂, par jour, par semaine et par service.</p>
                  <p>Aucun texte enregistré, aucune donnée envoyée.</p></div>
                  <img class="shot" src="data:image/png;base64,${shot.toString('base64')}">`);
                await card.screenshot({ path: path.join(ROOT, 'store/screenshot-1280x800.png') });
                await card.close();
            }
            await page.click('[data-period="total"]');
            // Bilan sur carbweb.ch : les compteurs sont après le « # », jamais dans le chemin ni la requête.
            const [report] = await Promise.all([context.waitForEvent('page'), page.click('#report')]);
            await report.waitForURL(/^https:\/\/carbweb\.ch\//, { timeout: 10000 }).catch(() => {});
            const u = new URL(report.url());
            assert.equal(u.origin + u.pathname + u.search, 'https://carbweb.ch/extension');
            assert.match(u.hash, /^#b1\.[A-Za-z0-9_-]+$/);
            const bytes = Buffer.from(u.hash.slice(4), 'base64url');
            const data = JSON.parse(require('zlib').inflateRawSync(bytes).toString());
            assert.equal(data.v, 1);
            assert.equal(Object.values(data.total).reduce((a, b) => a + b[0], 0), total);
            assert.ok(!JSON.stringify(data).includes(MARKER), 'texte de réponse dans le bilan');
            await report.close();
            if (!page.isClosed()) await page.close();
        });

        await check('réglages : décocher un service et ajouter un site', async () => {
            const page = await context.newPage();
            await page.goto(`chrome-extension://${extId}/src/options/options.html`);
            await page.locator('#services input').first().uncheck();
            await page.fill('#site-input', 'https://www.Example.com/page');
            await page.click('#site-form button');
            await page.waitForSelector('#sites li:has-text("example.com")');
            const s = (await storage()).settings;
            assert.equal(s.services.chatgpt, false);
            assert.deepEqual(s.disabledSites, ['example.com']);
            if (SCREENS) await page.screenshot({ path: path.join(ROOT, 'store/options.png'), fullPage: true });
            await page.close();
        });
    } finally {
        await context.close();
        fs.rmSync(profile, { recursive: true, force: true });
    }

    const failed = results.filter((r) => r[0] !== 'ok');
    console.log(`\n${results.length - failed.length}/${results.length} tests réussis`);
    process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
