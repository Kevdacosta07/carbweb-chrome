// Empreinte des pages web visitées, avec le même modèle que carbweb.ch : Sustainable Web Design v4 (CO2.js),
// 0,300 kWh par Go transféré x 494 g CO2/kWh (moyenne mondiale), soit 0,1482 g par Mo.
// L'extension ne fait aucune requête réseau : l'hébergement vert n'est pas vérifié, la moyenne mondiale s'applique
// toujours. Sur carbweb.ch, un site hébergé en vert obtient donc un chiffre un peu plus bas (-18 % au plus).
(function (root) {
    'use strict';

    const KWH_PER_GB = 0.3;
    const GRID_G_PER_KWH = 494;
    const G_PER_BYTE = (KWH_PER_GB * GRID_G_PER_KWH) / 1e9;

    // Seuils des notes Sustainable Web Design v4, en g CO2 par visite (CO2.js), comme sur carbweb.ch.
    const GRADES = [
        ['A+', 0.04], ['A', 0.079], ['B', 0.145], ['C', 0.209], ['D', 0.278], ['E', 0.359],
    ];
    const GRADE_COLORS = { 'A+': '#059669', A: '#10b981', B: '#14b8a6', C: '#eab308', D: '#f97316', E: '#ef4444', F: '#dc2626' };

    const pageGrams = (bytes) => bytes * G_PER_BYTE;
    function grade(grams) {
        for (const [g, max] of GRADES) if (grams <= max) return g;
        return 'F';
    }

    // Moteurs de recherche : leurs pages ne sont pas comptées, seulement les sites où l'on arrive ensuite.
    const SEARCH_HOSTS = [
        /^(www\.)?google\.[a-z.]+$/, // recherche Google (pas Maps, Gmail, Docs... qui ont leur propre sous-domaine)
        /^(www\.|cn\.)?bing\.com$/,
        /^(noai\.|html\.|lite\.)?duckduckgo\.com$/,
        /^search\.brave\.com$/,
        /^([a-z]+\.)?search\.yahoo\.com$/,
        /^(www\.)?ecosia\.org$/,
        /^(www\.)?qwant\.com$/,
        /^(www\.)?startpage\.com$/,
        /^(www\.)?yandex\.[a-z.]+$/,
        /^(www\.)?baidu\.com$/,
        /^search\.lilo\.org$/,
        /^(www\.)?swisscows\.com$/,
        /^(www\.)?mojeek\.com$/,
        /^search\.aol\.com$/,
    ];

    /** Domaine affiché pour une adresse http(s), sans « www. ». Null pour les autres pages (chrome://, fichiers...). */
    function hostOf(url) {
        try {
            const u = new URL(url);
            if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
            return u.hostname.toLowerCase().replace(/^www\./, '') || null;
        } catch (e) {
            return null;
        }
    }

    function isSearchEngine(url) {
        try {
            const h = new URL(url).hostname.toLowerCase();
            return SEARCH_HOSTS.some((re) => re.test(h));
        } catch (e) {
            return false;
        }
    }

    /** Page à compter : un site web, ni moteur de recherche, ni page du navigateur. */
    const isCountable = (url) => !!hostOf(url) && !isSearchEngine(url);

    root.CarbWebPages = { G_PER_BYTE, GRADE_COLORS, pageGrams, grade, hostOf, isSearchEngine, isCountable };
})(typeof globalThis !== 'undefined' ? globalThis : self);
