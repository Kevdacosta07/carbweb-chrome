// Recherche sans IA : si le réglage est activé, une recherche est rouverte, avant son affichage, dans la version
// sans IA que le moteur propose lui-même. Relevé le 4 décembre 2026 :
// - Google : vue « Web » (udm=14), sans Aperçu IA ;
// - Bing : « Web Mode » (webscp=1), sans réponse Copilot ;
// - DuckDuckGo : noai.duckduckgo.com, sans Search Assist ni Duck.ai ;
// - Brave Search : summary=0, sans résumé IA.
// Ecosia n'affiche pas de réponse IA par défaut : rien à faire.
// Rien n'est lu ni conservé de la recherche : seul un compteur de recherches faites sans IA est incrémenté.
(function () {
    'use strict';

    const ENGINES = [
        {
            test: (u) => /^www\.google\./.test(u.hostname) && u.pathname === '/search',
            // Les autres onglets de Google (images, actualités, mode IA...) portent udm ou tbm : on n'y touche pas.
            skip: (p) => p.has('udm') || p.has('tbm'),
            apply: (u) => u.searchParams.set('udm', '14'),
        },
        {
            test: (u) => u.hostname === 'www.bing.com' && u.pathname === '/search',
            skip: (p) => p.has('webscp'),
            apply: (u) => u.searchParams.set('webscp', '1'),
        },
        {
            test: (u) => u.hostname === 'duckduckgo.com' && u.pathname === '/',
            skip: (p) => p.get('ia') === 'chat',
            apply: (u) => (u.hostname = 'noai.duckduckgo.com'),
        },
        {
            test: (u) => u.hostname === 'search.brave.com' && u.pathname === '/search',
            skip: (p) => p.has('summary'),
            apply: (u) => u.searchParams.set('summary', '0'),
        },
    ];

    const url = new URL(location.href);
    const engine = ENGINES.find((e) => e.test(url));
    const q = url.searchParams.get('q');
    if (!engine || !q || engine.skip(url.searchParams)) return;

    // Même recherche revenue sur la version avec IA après une bascule (onglet « Tous », bouton retour) :
    // l'utilisateur a choisi de voir la réponse IA, on le laisse faire.
    const KEY = 'carbweb-noai-q';
    try {
        if (sessionStorage.getItem(KEY) === q) return;
    } catch (e) {
        return;
    }

    chrome.storage.local.get('settings', async (r) => {
        const s = (r && r.settings) || {};
        if (!s.noAiSearch) return;
        sessionStorage.setItem(KEY, q);
        engine.apply(url);
        try {
            await chrome.runtime.sendMessage({ type: 'carbweb:avoided' });
        } catch (e) {
            // le compteur est secondaire : la bascule a lieu même s'il échoue
        }
        location.replace(url.href);
    });
})();
