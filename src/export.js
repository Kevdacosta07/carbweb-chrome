// Bilan sur carbweb.ch : les statistiques locales sont compressées et placées dans la partie de l'adresse qui suit
// le « # ». Le navigateur n'envoie jamais cette partie au serveur : carbweb.ch la lit dans la page, sans rien recevoir.
// Seuls des compteurs partent dans l'adresse, jamais de texte (l'extension n'en conserve pas), et pour les pages web
// seulement le domaine des sites, jamais l'adresse complète.
(function (root) {
    'use strict';

    const SITE = 'https://carbweb.ch';
    const PATH = { fr: '/extension', de: '/de/extension', en: '/en/extension' };
    const MAX_DAYS = 365;
    const MAX_SITES = 100;
    const FORMAT = 1;

    const r = (v, d = 6) => Math.round(v * 10 ** d) / 10 ** d;
    /** Seau de compteurs -> [réponses, tokens, Wh min, Wh max, g min, g max, réponses au modèle supposé]. */
    const bucket = (b) => [b.n || 0, b.tokens || 0, r(b.whMin || 0), r(b.whMax || 0), r(b.gMin || 0), r(b.gMax || 0), b.guessed || 0];

    /**
     * Pages web visitées : total, pages et octets par jour (365 jours), et les 100 sites les plus lourds depuis le début
     * (domaine, pages, octets). Jamais d'adresse complète : l'extension ne garde que le domaine. Null si rien n'a été mesuré.
     */
    function webPayload(web, min) {
        if (!web || web.v !== 1 || !web.total || !web.total.p) return null;
        const days = {};
        for (const [day, d] of Object.entries(web.days || {})) if (day >= min) days[day] = [d.p || 0, d.b || 0];
        const sites = Object.entries(web.total.s || {})
            .sort((a, b) => b[1][1] - a[1][1])
            .slice(0, MAX_SITES)
            .map(([host, [p, b]]) => [host, p, b]);
        return { since: web.since || null, total: [web.total.p, web.total.b], days, sites };
    }

    /** Données exportées : compteurs par service, détail par jour (365 jours), journal sans texte, recherches sans IA, pages web. */
    function payload(stats, recent, web, now = new Date()) {
        const limit = new Date(now);
        limit.setDate(limit.getDate() - MAX_DAYS);
        const min = limit.toISOString().slice(0, 10);
        const days = {};
        for (const [day, svcs] of Object.entries((stats && stats.days) || {})) {
            if (day < min) continue;
            days[day] = Object.fromEntries(Object.entries(svcs).map(([s, b]) => [s, bucket(b)]));
        }
        const avoided = (stats && stats.avoided) || { total: 0, days: {} };
        return {
            v: FORMAT,
            at: now.toISOString(),
            since: (stats && stats.since) || null,
            total: Object.fromEntries(Object.entries((stats && stats.total) || {}).map(([s, b]) => [s, bucket(b)])),
            days,
            // [heure, service, modèle, modèle affiché par la page (1/0), tokens, g min, g max, Wh min, Wh max]
            recent: (recent || []).map((x) => [x.t, x.service, x.model, x.modelDetected ? 1 : 0, x.tokens, r(x.gMin), r(x.gMax), r(x.whMin), r(x.whMax)]),
            avoided: { total: avoided.total || 0, days: avoided.days || {} },
            web: webPayload(web, min),
        };
    }

    function base64url(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    /** JSON compressé (deflate-raw) puis encodé en base64url. */
    async function encode(data) {
        const stream = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        return base64url(new Uint8Array(await new Response(stream).arrayBuffer()));
    }

    /** Adresse du bilan, dans la langue de l'interface. */
    async function reportUrl(stats, recent, web, lang) {
        const path = PATH[lang] || PATH.fr;
        return `${SITE}${path}#b${FORMAT}.${await encode(payload(stats, recent, web))}`;
    }

    root.CarbWebExport = { payload, encode, reportUrl };
})(typeof globalThis !== 'undefined' ? globalThis : self);
