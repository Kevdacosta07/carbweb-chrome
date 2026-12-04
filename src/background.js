// Service worker : transforme les compteurs reçus en Wh et g CO2, puis les cumule dans chrome.storage.local.
// Aucune requête réseau. Seuls des nombres, un identifiant de service et un identifiant de modèle sont stockés.
importScripts('footprint.js', 'services.js');

const F = self.CarbWebFootprint;
const SERVICE_IDS = self.CarbWebServices.SERVICES.map((s) => s.id);
const KEEP_DAYS = 400; // détail par jour conservé un peu plus d'un an ; le total, lui, est permanent
const MAX_TOKENS = 200000;
const RECENT_MAX = 30; // journal des dernières réponses, sans texte, pour vérifier ce qui a été compté
const MERGE_WINDOW = 10 * 60 * 1000; // une suite de réponse s'ajoute à sa réponse si elle arrive dans les 10 min

const DEFAULT_SETTINGS = { services: Object.fromEntries(SERVICE_IDS.map((id) => [id, true])), disabledSites: [], noAiSearch: false };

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
    if (msg.type === 'carbweb:reset' && sender.id === chrome.runtime.id && !sender.tab) {
        serial(() => chrome.storage.local.set({ stats: { v: 1, since: dayKey(), days: {}, total: {} }, recent: [] })).then(() => reply({ ok: true }));
        return true;
    }
});

chrome.runtime.onInstalled.addListener(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    const merged = {
        services: { ...DEFAULT_SETTINGS.services, ...((settings && settings.services) || {}) },
        disabledSites: (settings && settings.disabledSites) || [],
        noAiSearch: !!(settings && settings.noAiSearch),
    };
    await chrome.storage.local.set({ settings: merged });
});
