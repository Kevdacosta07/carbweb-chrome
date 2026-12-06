// Tests sans navigateur : calcul identique à CarbWeb, comptage des mots, reconnaissance des modèles.
// Usage : node --test tests/unit.test.mjs   (CARBWEB_DIR pour pointer vers le dépôt CarbWeb)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = { URL }; // URL existe dans le navigateur, pas dans un contexte vm vide
vm.createContext(ctx);
for (const f of ['footprint.js', 'pages.js', 'services.js', 'tips.js']) vm.runInContext(readFileSync(path.join(here, '../src', f), 'utf8'), ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));
const F = ctx.CarbWebFootprint;
const S = ctx.CarbWebServices;

const carbweb = path.resolve(process.env.CARBWEB_DIR || path.join(here, '../../CarbWeb'), 'utils/aiFootprint.ts');

test('même résultat que CarbWeb/utils/aiFootprint.ts pour chaque modèle', { skip: !existsSync(carbweb) && 'dépôt CarbWeb absent' }, async () => {
    const ref = await import(carbweb);
    const ours = F.AI_MODELS.filter((m) => m.id !== 'unknown');
    assert.deepEqual(plain(ours.map((m) => m.id)), plain(ref.AI_MODELS.map((m) => m.id)), 'liste des modèles');
    for (const m of ref.AI_MODELS) {
        const mine = F.AI_MODELS.find((x) => x.id === m.id);
        assert.deepEqual(plain(mine), plain(m), `paramètres de ${m.id}`);
        for (const tokens of [1, 150, 400, 1000, 5000]) {
            const a = F.aiFootprint(mine, tokens);
            const b = ref.aiFootprint(m, tokens);
            for (const k of Object.keys(b)) assert.ok(Math.abs(a[k] - b[k]) < 1e-12, `${m.id} ${tokens} ${k}`);
        }
    }
});

test('le modèle inconnu encadre les modèles connus de taille moyenne', () => {
    const u = F.aiFootprint(F.findModel('unknown'), 400);
    const sonnet = F.aiFootprint(F.findModel('claude-sonnet-5-5'), 400);
    assert.ok(u.gMin <= sonnet.gMin && u.gMax >= sonnet.gMax);
    assert.equal(F.findModel('n-existe-pas').id, 'unknown');
});

test('comptage des mots et tokens', () => {
    assert.equal(F.countWords(''), 0);
    assert.equal(F.countWords('  Bonjour,  le monde !\n'), 4);
    assert.equal(F.countWords('日本語'), 3);
    assert.equal(F.wordsToTokens(300), 400);
});

test('reconnaissance des libellés de modèle', () => {
    const cases = [
        ['gpt-6-luna', ['openai'], 'gpt-6-luna'],
        ['GPT-6.2 Sol', ['openai'], 'gpt-6.2-sol'],
        ['Claude Opus 5.5', ['anthropic'], 'claude-opus-5-5'],
        ['Haiku 5.5', ['anthropic'], 'claude-haiku-5-5'],
        ['2.5 Pro', ['google'], 'gemini-pro-latest'],
        ['Fast', ['google'], 'gemini-flash-latest'],
        ['Mistral Small', ['mistral'], 'mistral-small-latest'],
        ['Claude Sonnet', ['openai', 'anthropic'], 'claude-sonnet-5-5'],
        ['', ['openai'], null],
        ['6 Pro', ['openai'], 'gpt-6.2-sol'],
        ['Instant', ['openai'], 'gpt-6-luna'],
        ['Pro', ['mistral'], null],
    ];
    for (const [label, providers, want] of cases) assert.equal(S.guessModel(label, providers), want, label);
    for (const s of S.SERVICES) assert.ok(F.AI_MODELS.some((m) => m.id === s.defaultModel), s.id);
});

test('détection du service par adresse', () => {
    const u = (href) => new URL(href);
    assert.equal(S.detect(u('https://chatgpt.com/c/123')).id, 'chatgpt');
    assert.equal(S.detect(u('https://claude.ai/new')).id, 'claude');
    assert.equal(S.detect(u('https://www.google.ch/search?q=x')).id, 'google');
    assert.equal(S.detect(u('https://www.google.ch/maps')), null);
    assert.equal(S.detect(u('https://example.com/')), null);
});

test('aucun tiret long dans les textes visibles', () => {
    for (const lang of ['fr', 'de', 'en']) {
        const raw = readFileSync(path.join(here, `../_locales/${lang}/messages.json`), 'utf8');
        assert.ok(!/[—–]/.test(raw), lang);
    }
    for (const f of ['src/popup/popup.html', 'src/options/options.html']) assert.ok(!/[—–]/.test(readFileSync(path.join(here, '..', f), 'utf8')), f);
});

test('conseils : modèle plus léger, Aperçus IA de Google, réponses longues', () => {
    const T = ctx.CarbWebTips;
    const now = Date.now();
    const fp = F.aiFootprint(F.findModel('claude-opus-5-5'), 800);
    const recent = [
        { t: now - 1000, service: 'google', model: 'gemini-flash-latest', tokens: 300, ...F.aiFootprint(F.findModel('gemini-flash-latest'), 300) },
        { t: now - 2000, service: 'claude', model: 'claude-opus-5-5', tokens: 800, ...fp },
    ];
    const b = (n, tokens) => ({ n, tokens, gMin: 1, gMax: 3, whMin: 1, whMax: 2, guessed: 0 });
    const week = { sum: b(6, 4300), byService: { google: b(2, 600), claude: b(4, 3700) } };
    const tips = T.build({ F, week, recent, settings: { noAiSearch: false }, now });
    const ids = tips.map((t) => t.id);
    assert.deepEqual(plain(ids.slice(0, 3)), ['lighter', 'google', 'short']);
    const lighter = tips[0];
    assert.equal(lighter.values.alt, 'Claude Haiku 5.5');
    assert.ok(lighter.values.ratio > 1.5);
    assert.equal(tips[1].action, 'noai');
    assert.ok(Math.abs(tips[2].values.words - (3700 * 0.75) / 4) < 1e-9);
    assert.ok(!ids.includes('noai'), 'pas de doublon avec le conseil Google');

    // Recherche sans IA déjà active : plus de conseil pour l'activer.
    const on = T.build({ F, week, recent, settings: { noAiSearch: true }, now }).map((t) => t.id);
    assert.ok(!on.includes('google') && !on.includes('noai'));
    // Sans données : seulement les conseils généraux.
    const none = T.build({ F, week: { sum: b(0, 0), byService: {} }, recent: [], settings: {}, now }).map((t) => t.id);
    assert.deepEqual(plain(none), ['search', 'regenerate', 'noai']);
    // Une réponse de plus d'une semaine ne sert plus d'exemple.
    const old = T.build({ F, week, recent: [{ ...recent[1], t: now - 8 * 86400000 }], settings: {}, now }).map((t) => t.id);
    assert.ok(!old.includes('lighter'));
});

// Pages web : même calcul et mêmes notes que carbweb.ch (CO2.js, modèle SWD v4, sans hébergement vert).
const P = ctx.CarbWebPages;
const co2js = path.resolve(process.env.CARBWEB_DIR || path.join(here, '../../CarbWeb'), 'node_modules/@tgwf/co2/dist/cjs/index-node.js');

test('poids d\'une page : même CO₂ et même note que CO2.js', { skip: !existsSync(co2js) && 'CO2.js absent' }, async () => {
    const { co2 } = (await import(co2js)).default;
    const swd = new co2({ model: 'swd', version: 4 });
    const rated = new co2({ model: 'swd', version: 4, rating: true });
    for (const bytes of [1, 120_000, 300_000, 534_000, 1_000_000, 1_159_999, 2_300_000, 5_000_000, 40_000_000]) {
        assert.ok(Math.abs(P.pageGrams(bytes) - swd.perByte(bytes, false)) < 1e-9, `${bytes} octets`);
        assert.equal(P.grade(P.pageGrams(bytes)), rated.perByte(bytes, false).rating, `note pour ${bytes} octets`);
    }
});

test('moteurs de recherche exclus, sites comptés', () => {
    for (const url of ['https://www.google.com/search?q=x', 'https://www.google.ch/', 'https://google.fr/search?q=a', 'https://www.bing.com/search?q=x',
        'https://duckduckgo.com/?q=x', 'https://noai.duckduckgo.com/?q=x', 'https://search.brave.com/search?q=x', 'https://www.ecosia.org/search?q=x',
        'https://www.qwant.com/?q=x', 'https://www.startpage.com/do/search', 'https://fr.search.yahoo.com/search?p=x']) {
        assert.equal(P.isCountable(url), false, url);
    }
    for (const url of ['https://carbweb.ch/', 'https://www.helveit.ch/blog', 'https://maps.google.com/', 'https://mail.google.com/', 'https://chatgpt.com/', 'http://example.org/a']) {
        assert.equal(P.isCountable(url), true, url);
    }
    for (const url of ['chrome://newtab/', 'file:///tmp/a.html', 'chrome-extension://abc/popup.html', 'not a url']) assert.equal(P.isCountable(url), false, url);
    assert.equal(P.hostOf('https://www.Helveit.ch/x'), 'helveit.ch');
});
