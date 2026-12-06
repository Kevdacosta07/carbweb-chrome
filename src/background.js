// Service worker : transforme les compteurs reçus en Wh et g CO2, puis les cumule dans chrome.storage.local.
// Mesure aussi le poids des pages web visitées (si l'utilisateur l'a activé), voir la fin du fichier.
// Aucune requête réseau. Seuls des nombres, des identifiants de service et de modèle et des noms de domaine sont stockés.
importScripts('footprint.js', 'services.js', 'pages.js');

const F = self.CarbWebFootprint;
const SERVICE_IDS = self.CarbWebServices.SERVICES.map((s) => s.id);
const KEEP_DAYS = 400; // détail par jour conservé un peu plus d'un an ; le total, lui, est permanent
const MAX_TOKENS = 200000;
const RECENT_MAX = 30; // journal des dernières réponses, sans texte, pour vérifier ce qui a été compté
const MERGE_WINDOW = 10 * 60 * 1000; // une suite de réponse s'ajoute à sa réponse si elle arrive dans les 10 min

const DEFAULT_SETTINGS = { services: Object.fromEntries(SERVICE_IDS.map((id) => [id, true])), disabledSites: [], noAiSearch: false, web: false };

/** Date locale au format AAAA-MM-JJ. */
function dayKey(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const emptyBucket = () => ({ n: 0, tokens: 0, whMin: 0, whMax: 0, gMin: 0, gMax: 0, guessed: 0 });

function add(bucket, e) {
    bucket.n += e.responses;
    bucket.tokens += e.tokens;
    bucket.whMin += e.whMin;
    bucket.whMax += e.whMax;
    bucket.gMin += e.gMin;
    bucket.gMax += e.gMax;
    if (!e.modelDetected) bucket.guessed += e.responses;
}

async function loadStats() {
    const { stats } = await chrome.storage.local.get('stats');
    return stats && stats.v === 1 ? stats : { v: 1, since: dayKey(), days: {}, total: {} };
}

function prune(stats) {
    const limit = new Date();
    limit.setDate(limit.getDate() - KEEP_DAYS);
    const min = dayKey(limit);
    for (const k of Object.keys(stats.days)) if (k < min) delete stats.days[k];
    if (stats.avoided) for (const k of Object.keys(stats.avoided.days)) if (k < min) delete stats.avoided.days[k];
}

/** Une recherche Google rouverte sans Aperçu IA : seul un compteur est incrémenté, jamais la recherche. */
function recordAvoided() {
    return serial(async () => {
        const stats = await loadStats();
        const a = (stats.avoided ||= { total: 0, days: {} });
        a.total += 1;
        a.days[dayKey()] = (a.days[dayKey()] || 0) + 1;
        prune(stats);
        await chrome.storage.local.set({ stats });
    });
}

// Les écritures passent par une file pour que deux réponses simultanées ne s'écrasent pas.
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

function record(msg) {
    const service = SERVICE_IDS.includes(msg.service) ? msg.service : null;
    const tokens = Math.round(Number(msg.tokens));
    const responses = msg.responses === 0 ? 0 : 1;
    if (!service || !Number.isFinite(tokens) || tokens <= 0 || tokens > MAX_TOKENS) return Promise.resolve();
    const model = F.findModel(String(msg.model || 'unknown'));
    const fp = F.aiFootprint(model, tokens);
    const entry = { responses, tokens, modelDetected: !!msg.modelDetected, ...fp };

    return serial(async () => {
        const stats = await loadStats();
        const day = (stats.days[dayKey()] ||= {});
        add((day[service] ||= emptyBucket()), entry);
        add((stats.total[service] ||= emptyBucket()), entry);
        prune(stats);

        // Journal : heure, service, modèle, tokens et estimation. Jamais de texte.
        const { recent: stored } = await chrome.storage.local.get('recent');
        const recent = Array.isArray(stored) ? stored : [];
        const now = Date.now();
        const last = recent.find((r) => r.service === service);
        if (responses === 0 && last && now - last.t < MERGE_WINDOW) {
            last.tokens += tokens;
            last.whMin += fp.whMin;
            last.whMax += fp.whMax;
            last.gMin += fp.gMin;
            last.gMax += fp.gMax;
        } else if (responses === 1) {
            recent.unshift({ t: now, service, model: model.id, modelDetected: entry.modelDetected, tokens, ...fp });
            recent.length = Math.min(recent.length, RECENT_MAX);
        }
        await chrome.storage.local.set({ stats, recent });
    });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return;
    // Les comptes ne viennent que des content scripts de l'extension, pas d'une page web.
    if (msg.type === 'carbweb:response' && sender.id === chrome.runtime.id && sender.tab) {
        record(msg).then(() => reply({ ok: true }), () => reply({ ok: false }));
        return true;
    }
    if (msg.type === 'carbweb:avoided' && sender.id === chrome.runtime.id && sender.tab) {
        recordAvoided().then(() => reply({ ok: true }), () => reply({ ok: false }));
        return true;
    }
    // Effacement : seulement depuis une page de l'extension (les réglages s'ouvrent dans un onglet), jamais d'un site.
    if (msg.type === 'carbweb:reset' && sender.id === chrome.runtime.id && String(sender.url || '').startsWith(`chrome-extension://${chrome.runtime.id}/`)) {
        serial(() => chrome.storage.local.set({ stats: { v: 1, since: dayKey(), days: {}, total: {} }, recent: [], web: emptyWeb() })).then(() => reply({ ok: true }));
        return true;
    }
});

chrome.runtime.onInstalled.addListener(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    const merged = {
        services: { ...DEFAULT_SETTINGS.services, ...((settings && settings.services) || {}) },
        disabledSites: (settings && settings.disabledSites) || [],
        noAiSearch: !!(settings && settings.noAiSearch),
        web: !!(settings && settings.web),
    };
    await chrome.storage.local.set({ settings: merged });
});

// ---------------------------------------------------------------------------------------------------------------
// Pages web visitées. Activé par l'utilisateur depuis la popup, qui demande alors l'accès à tous les sites
// (permission optionnelle) : sans cet accès, Chrome n'envoie aucun événement ci-dessous.
// Une page = un chargement complet dans un onglet. Son poids est la somme des tailles annoncées par le serveur
// (en-tête Content-Length) de tout ce qui est téléchargé dans l'onglet jusqu'au chargement suivant, comme le fait
// Carbonalyser (The Shift Project). Les fichiers servis par le cache du navigateur comptent zéro.
// Les moteurs de recherche ne sont pas comptés. Seuls le domaine, le nombre de pages et les octets sont stockés.
const P = self.CarbWebPages;
const WEB_SITES_DAYS = 31; // détail par site gardé 31 jours ; au-delà, seul le total du jour reste
const WEB_TOTAL_SITES = 300; // sites gardés dans le total, les plus lourds d'abord

const emptyWeb = () => ({ v: 1, since: dayKey(), days: {}, total: { p: 0, b: 0, s: {} } });

let webSettings = { web: false, disabledSites: [] };
const loadWebSettings = () =>
    chrome.storage.local.get('settings').then(({ settings }) => {
        webSettings = { web: !!(settings && settings.web), disabledSites: (settings && settings.disabledSites) || [] };
    });
const settingsReady = loadWebSettings();
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) loadWebSettings();
});
const siteOff = (host) => webSettings.disabledSites.some((h) => host === h || host.endsWith('.' + h));

// Page en cours dans chaque onglet, aussi gardée dans chrome.storage.session (lue par la popup, et retrouvée si
// Chrome endort puis relance le service worker). Elle disparaît à la fermeture du navigateur.
const tabPages = new Map();
const tabsReady = chrome.storage.session
    .get(null)
    .then((all) => {
        for (const [k, v] of Object.entries(all)) if (k.startsWith('tab:')) tabPages.set(Number(k.slice(4)), v);
    })
    .catch(() => {});
const saveTimers = new Map();
function saveTab(tabId) {
    clearTimeout(saveTimers.get(tabId));
    saveTimers.set(tabId, setTimeout(() => {
        saveTimers.delete(tabId);
        const page = tabPages.get(tabId);
        if (page) chrome.storage.session.set({ [`tab:${tabId}`]: page }).catch(() => {});
    }, 500));
}

// Octets et pages à ajouter aux statistiques, écrits par lots toutes les 2 secondes.
let pending = null;
let flushTimer = null;
function addWeb(host, pages, bytes) {
    const d = dayKey();
    pending ||= {};
    const day = (pending[d] ||= { p: 0, b: 0, s: {} });
    day.p += pages;
    day.b += bytes;
    const site = (day.s[host] ||= [0, 0]);
    site[0] += pages;
    site[1] += bytes;
    if (!flushTimer) flushTimer = setTimeout(flushWeb, 2000);
}

function flushWeb() {
    flushTimer = null;
    const batch = pending;
    pending = null;
    if (!batch) return Promise.resolve();
    return serial(async () => {
        const { web: stored } = await chrome.storage.local.get('web');
        const web = stored && stored.v === 1 ? stored : emptyWeb();
        for (const [d, add] of Object.entries(batch)) {
            const day = (web.days[d] ||= { p: 0, b: 0, s: {} });
            day.p += add.p;
            day.b += add.b;
            web.total.p += add.p;
            web.total.b += add.b;
            for (const [host, [p, b]] of Object.entries(add.s)) {
                const ds = ((day.s ||= {})[host] ||= [0, 0]);
                ds[0] += p;
                ds[1] += b;
                const ts = (web.total.s[host] ||= [0, 0]);
                ts[0] += p;
                ts[1] += b;
            }
        }
        // Nettoyage : 400 jours de totaux, 31 jours de détail par site, 300 sites dans le total.
        const limit = new Date();
        limit.setDate(limit.getDate() - KEEP_DAYS);
        const sitesLimit = new Date();
        sitesLimit.setDate(sitesLimit.getDate() - WEB_SITES_DAYS);
        for (const k of Object.keys(web.days)) {
            if (k < dayKey(limit)) delete web.days[k];
            else if (k < dayKey(sitesLimit)) delete web.days[k].s;
        }
        const hosts = Object.entries(web.total.s);
        if (hosts.length > WEB_TOTAL_SITES + 50) {
            hosts.sort((a, b) => b[1][1] - a[1][1]);
            web.total.s = Object.fromEntries(hosts.slice(0, WEB_TOTAL_SITES));
        }
        await chrome.storage.local.set({ web });
    });
}

/** Taille annoncée par le serveur, en octets, ou null si l'en-tête est absent (réponse envoyée par morceaux). */
function contentLength(headers) {
    const h = (headers || []).find((x) => x.name.toLowerCase() === 'content-length');
    const n = h ? Number(h.value) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : null;
}

// Début d'une nouvelle page dans un onglet.
chrome.webRequest.onBeforeRequest.addListener(
    (details) => {
        if (details.tabId < 0) return;
        Promise.all([settingsReady, tabsReady]).then(() => {
            const host = P.hostOf(details.url);
            const current = tabPages.get(details.tabId);
            // Redirection de la même navigation : on garde la page et on met seulement le domaine à jour.
            if (current && current.requestId === details.requestId && current.host === host) return;
            let skip = null;
            if (!webSettings.web) skip = 'off';
            else if (!host) skip = 'other';
            else if (P.isSearchEngine(details.url)) skip = 'search';
            else if (siteOff(host)) skip = 'disabled';
            tabPages.set(details.tabId, { host, requestId: details.requestId, start: Date.now(), bytes: 0, requests: 0, unsized: 0, counted: false, skip });
            saveTab(details.tabId);
        });
    },
    { urls: ['<all_urls>'], types: ['main_frame'] },
);

// Chaque fichier reçu dans l'onglet s'ajoute à la page en cours.
chrome.webRequest.onCompleted.addListener(
    (details) => {
        if (details.tabId < 0) return;
        Promise.all([settingsReady, tabsReady]).then(() => {
            const page = tabPages.get(details.tabId);
            if (!page || page.skip) return;
            const size = details.fromCache ? 0 : contentLength(details.responseHeaders);
            page.requests += 1;
            if (size == null) page.unsized += 1;
            const bytes = size || 0;
            page.bytes += bytes;
            let pages = 0;
            if (details.type === 'main_frame' && !page.counted) {
                page.counted = true;
                pages = 1;
            }
            if (bytes || pages) addWeb(page.host, pages, bytes);
            saveTab(details.tabId);
        });
    },
    { urls: ['<all_urls>'] },
    ['responseHeaders'],
);

chrome.tabs.onRemoved.addListener((tabId) => {
    tabPages.delete(tabId);
    clearTimeout(saveTimers.get(tabId));
    chrome.storage.session.remove(`tab:${tabId}`).catch(() => {});
});
