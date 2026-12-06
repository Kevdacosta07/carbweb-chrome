// Test de bout en bout de la mesure des pages web, dans Google Chrome.
// Un serveur local sert des pages de taille connue (rien ne part sur Internet). L'accès à tous les sites étant une
// permission optionnelle qu'un test ne peut pas accepter, l'extension est copiée dans un dossier temporaire avec
// cet accès déjà accordé dans son manifest ; le reste du code est identique.
//
// Usage : PLAYWRIGHT_CORE=/chemin/vers/playwright-core node tests/e2e-pages.cjs [--headed]
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const ROOT = path.resolve(__dirname, '..');
const HEADED = process.argv.includes('--headed');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fichiers servis : tailles exactes, sans compression.
const IMG = Buffer.alloc(50_000, 1);
const JS = Buffer.from('/*' + 'x'.repeat(19_996) + '*/'); // 20 000 octets
const CACHED = Buffer.alloc(30_000, 2); // réutilisé depuis le cache à la 2e page
const CHUNKED = Buffer.from('/*' + 'y'.repeat(9_996) + '*/'); // feuille de style envoyée sans Content-Length : non comptée
const html = (title, extra = '') => Buffer.from(`<!doctype html><title>${title}</title><img src="/img.bin"><script src="/app.js"></script><img src="/cached.bin">${extra}<p>${'texte '.repeat(200)}</p>`);
const PAGE1 = html('un', '<link rel="stylesheet" href="/chunked.css">');
const PAGE2 = html('deux');
const PAGE0 = Buffer.from('<!doctype html><title>zero</title><p>avant activation</p>');

function startServer() {
    const server = http.createServer((req, res) => {
        const send = (body, type, headers = {}) => {
            res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store', ...headers });
            res.end(body);
        };
        if (req.url === '/page0') return send(PAGE0, 'text/html');
        if (req.url === '/page1') return send(PAGE1, 'text/html');
        if (req.url === '/page2') return send(PAGE2, 'text/html');
        if (req.url === '/img.bin') return send(IMG, 'image/png');
        if (req.url === '/app.js') return send(JS, 'text/javascript');
        if (req.url === '/cached.bin') return send(CACHED, 'image/png', { 'Cache-Control': 'public, max-age=3600' });
        if (req.url === '/chunked.css') {
            res.writeHead(200, { 'Content-Type': 'text/css', 'Transfer-Encoding': 'chunked', 'Cache-Control': 'no-store' });
            res.write(CHUNKED.subarray(0, 5000));
            return setTimeout(() => res.end(CHUNKED.subarray(5000)), 20);
        }
        res.writeHead(404, { 'Content-Length': 0 });
        res.end();
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
    const ext = fs.mkdtempSync(path.join(os.tmpdir(), 'carbweb-ext-'));
    for (const f of ['manifest.json', '_locales', 'icons', 'src']) fs.cpSync(path.join(ROOT, f), path.join(ext, f), { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
    manifest.host_permissions = manifest.optional_host_permissions;
    fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest));

    const server = await startServer();
    const base = `http://127.0.0.1:${server.address().port}`;
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'carbweb-e2e-pages-'));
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
        const { id: extId } = await cdp.send('Extensions.loadUnpacked', { path: ext });
        const sw = context.serviceWorkers().find((w) => w.url().includes(extId)) || (await context.waitForEvent('serviceworker', { predicate: (w) => w.url().includes(extId) }));
        const storage = () => sw.evaluate(() => chrome.storage.local.get(null));
        const waitFor = async (fn, ms = 10000) => {
            const end = Date.now() + ms;
            for (;;) {
                const v = await fn();
                if (v || Date.now() > end) return v;
                await sleep(250);
            }
        };
        await waitFor(async () => (await storage()).settings);

        await check('mesure désactivée par défaut : rien n\'est compté', async () => {
            const page = await context.newPage();
            await page.goto(`${base}/page0`);
            await page.waitForLoadState('load');
            await sleep(2500);
            assert.equal((await storage()).web, undefined);
            await page.close();
        });

        await check('popup : bouton d\'activation quand la mesure est éteinte', async () => {
            const page = await context.newPage();
            await page.goto(`chrome-extension://${extId}/src/popup/popup.html`);
            await page.waitForSelector('#web-off:not([hidden])');
            assert.match(await page.textContent('#web-enable'), /Activer|Turn on|aktivieren/);
            await page.close();
        });

        await sw.evaluate(async () => {
            const { settings } = await chrome.storage.local.get('settings');
            await chrome.storage.local.set({ settings: { ...settings, web: true } });
        });
        await sleep(300);

        const expected1 = PAGE1.length + IMG.length + JS.length + CACHED.length; // chunked.css : pas de taille annoncée
        const expected2 = PAGE2.length + IMG.length + JS.length; // cached.bin vient du cache : 0
        let tab;

        await check('une page : octets annoncés additionnés, page comptée une fois', async () => {
            tab = await context.newPage();
            await tab.goto(`${base}/page1`);
            await tab.waitForLoadState('load');
            const web = await waitFor(async () => {
                const w = (await storage()).web;
                return w && w.total.b >= expected1 ? w : null;
            });
            assert.ok(web, 'statistiques des pages absentes');
            assert.equal(web.total.p, 1);
            assert.equal(web.total.b, expected1);
            assert.deepEqual(web.total.s['127.0.0.1'], [1, expected1]);
            // L'état de l'onglet est enregistré 500 ms après la dernière requête.
            const p = await waitFor(async () => {
                const session = await sw.evaluate(() => chrome.storage.session.get(null));
                const x = Object.values(session).find((v) => v && v.host === '127.0.0.1');
                return x && x.requests >= 5 ? x : null;
            });
            assert.ok(p, 'état de l\'onglet : ' + JSON.stringify(await sw.evaluate(() => chrome.storage.session.get(null))));
            assert.equal(p.requests, 5);
            assert.equal(p.unsized, 1);
            assert.equal(p.bytes, expected1);
        });

        await check('page suivante : nouvelle page, fichier en cache compté zéro', async () => {
            await tab.goto(`${base}/page2`);
            await tab.waitForLoadState('load');
            const web = await waitFor(async () => {
                const w = (await storage()).web;
                return w && w.total.p === 2 && w.total.b >= expected1 + expected2 ? w : null;
            });
            assert.ok(web, JSON.stringify((await storage()).web));
            assert.equal(web.total.b, expected1 + expected2);
            const day = Object.values(web.days)[0];
            assert.deepEqual(day.s['127.0.0.1'], [2, expected1 + expected2]);
            // Seuls des nombres et des domaines sont enregistrés : pas d'adresse complète de page.
            assert.ok(!JSON.stringify(await storage()).includes('/page'), 'adresse de page enregistrée');
        });

        await check('site désactivé : plus compté', async () => {
            await sw.evaluate(async () => {
                const { settings } = await chrome.storage.local.get('settings');
                await chrome.storage.local.set({ settings: { ...settings, disabledSites: ['127.0.0.1'] } });
            });
            await sleep(300);
            await tab.goto(`${base}/page1`);
            await tab.waitForLoadState('load');
            await sleep(2500);
            assert.equal((await storage()).web.total.p, 2);
            await sw.evaluate(async () => {
                const { settings } = await chrome.storage.local.get('settings');
                await chrome.storage.local.set({ settings: { ...settings, disabledSites: [] } });
            });
        });

        await check('popup : total, poids et site affichés', async () => {
            const page = await context.newPage();
            await page.setViewportSize({ width: 340, height: 700 });
            await page.goto(`chrome-extension://${extId}/src/popup/popup.html`);
            await page.waitForSelector('#web-on:not([hidden])');
            await page.waitForFunction(() => document.querySelector('#web-pages').textContent === '2');
            const text = await page.locator('#web').innerText();
            assert.match(text, /127\.0\.0\.1/);
            assert.match(text, /Ko|kB/);
            assert.ok(!/[—–]/.test(text), 'tiret long affiché');
            // Encart « Cette page » : la popup lit l'onglet actif. On remet le site au premier plan et on le recharge.
            await tab.bringToFront();
            await tab.reload();
            await tab.waitForLoadState('load');
            await page.waitForFunction(() => !document.querySelector('#page-now').hidden && document.querySelector('#page-grade').textContent !== '', null, { timeout: 10000 });
            const now = await page.locator('#page-now').innerText();
            assert.match(now, /127\.0\.0\.1/);
            assert.match(now, /\b[A-F]\+?\b/);
            assert.match(now, /fichiers|files|Dateien/);
            if (process.env.POPUP_SHOT) await page.screenshot({ path: process.env.POPUP_SHOT, fullPage: true });
            await page.close();
        });

        await check('effacer les statistiques vide aussi les pages', async () => {
            const page = await context.newPage();
            await page.goto(`chrome-extension://${extId}/src/options/options.html`);
            page.on('dialog', (d) => d.accept());
            await page.click('#reset');
            const web = await waitFor(async () => ((await storage()).web.total.p === 0 ? (await storage()).web : null));
            assert.ok(web, 'pages non effacées');
            await page.close();
        });
    } finally {
        await context.close();
        server.close();
        fs.rmSync(profile, { recursive: true, force: true });
        fs.rmSync(ext, { recursive: true, force: true });
    }

    const failed = results.filter((r) => r[0] !== 'ok');
    console.log(`\n${results.length - failed.length}/${results.length} tests réussis`);
    process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
