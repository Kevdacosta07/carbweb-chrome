// Services suivis et sélecteurs DOM. C'est le seul fichier à modifier quand un site change son interface.
//
// Champs d'un service :
//   id, name        identifiant interne et nom affiché
//   test(loc)       la page courante appartient-elle au service ? (les domaines sont aussi dans manifest.json)
//   response        sélecteurs CSS d'une réponse de l'IA (le plus extérieur l'emporte si deux se recouvrent)
//   text            optionnel : partie de la réponse qui contient le texte généré
//   exclude         optionnel : éléments à retirer du texte (pastilles de sources, marqueurs invisibles)
//   find(doc)       optionnel : remplace `response` quand un sélecteur ne suffit pas
//   idAttr          optionnel : attribut(s) stable(s) d'une réponse, pour ne pas la compter deux fois
//   streaming       sélecteurs présents seulement pendant la génération (bouton Stop, indicateur)
//   modelAttr       optionnel : attribut de la réponse ou d'un parent qui donne le modèle
//   modelLabel      optionnel : élément de la page qui affiche le modèle choisi
//   defaultModel    modèle retenu quand la page ne dit pas lequel a répondu (id de footprint.js)
//   providers       fournisseurs dont les modèles peuvent apparaître dans le libellé
//   send            optionnel : bouton d'envoi, en plus des sélecteurs génériques
//   requireActivity false si chaque page affiche une réponse neuve (Aperçu IA de Google)
//
// Une réponse n'est comptée que si elle apparaît juste après un envoi de l'utilisateur ou pendant
// une génération : l'historique d'une conversation rouverte n'est pas recompté.
(function (root) {
    'use strict';

    const host = (re) => (loc) => re.test(loc.hostname);

    const SERVICES = [
        {
            id: 'chatgpt',
            name: 'ChatGPT',
            test: host(/(^|\.)chatgpt\.com$|^chat\.openai\.com$/),
            // ChatGPT sert plusieurs interfaces selon les comptes (relevées le 3 décembre 2026) :
            // - « app shell » : [data-chatgpt-assistant-response], texte dans [data-markdown-text-style] ;
            // - « octane » : li[data-message-role="assistant"], texte dans [data-assistant-markdown-root],
            //   attribut data-message-streaming pendant la génération ;
            // - ancienne : [data-message-author-role="assistant"], texte dans .markdown.
            response: ['[data-chatgpt-assistant-response]', 'li[data-message-role="assistant"]', '[data-message-author-role="assistant"]'],
            text: '[data-markdown-text-style="assistant-message"], [data-assistant-markdown-root], .markdown',
            idAttr: ['data-chatgpt-search-message-ids', 'data-message-id', 'id'],
            // Le bouton Stop s'appelle « Arrêter » ou « Arrêter la génération » en français, sans data-testid.
            streaming: [
                '[data-testid="stop-button"]',
                'button[aria-label*="Stop" i]',
                'button[aria-label*="Arrêter" i]',
                '[data-message-streaming]:not([data-message-streaming="false"])',
                '.result-streaming',
            ],
            modelAttr: 'data-message-model-slug',
            modelLabel: 'button[aria-label^="Sélectionner le modèle"], button[aria-label^="Select model"], button[aria-label^="Modell auswählen"], [data-testid="model-switcher-dropdown-button"]',
            defaultModel: 'gpt-6.2-sol',
            providers: ['openai'],
            send: '[data-testid="send-button"]',
        },
        {
            id: 'claude',
            name: 'Claude',
            test: host(/^claude\.ai$/),
            response: ['[data-is-streaming]', '.font-claude-response', '.font-claude-message'],
            streaming: ['[data-is-streaming="true"]', 'button[aria-label*="Stop" i]'],
            modelLabel: '[data-testid="model-selector-dropdown"]',
            defaultModel: 'claude-sonnet-5-5',
            providers: ['anthropic'],
            send: 'button[aria-label*="Send" i], button[aria-label*="Envoyer" i]',
        },
        {
            id: 'gemini',
            name: 'Gemini',
            test: host(/^gemini\.google\.com$/),
            response: ['model-response', '[data-test-id="model-response"]'],
            text: 'message-content, .markdown',
            // Relevé le 3 décembre 2026 : « Interrompre la réponse » pendant la réflexion, puis aria-busy="true"
            // sur le texte pendant l'écriture. Le mode affiché s'appelle par exemple « Hydrogen ».
            streaming: [
                'button.stop',
                'button[aria-label*="Stop" i]',
                'button[aria-label*="Arrêter" i]',
                'button[aria-label*="Interrompre" i]',
                'model-response [aria-busy="true"]',
            ],
            modelLabel: '[data-test-id="bard-mode-menu-button"], button[aria-label*="sélecteur de mode" i], button[aria-label*="mode picker" i], [data-test-id="logo-pill-label-container"]',
            defaultModel: 'gemini-flash-latest',
            providers: ['google'],
            send: 'button.send-button, button[aria-label*="Send" i], button[aria-label*="Envoyer" i]',
        },
        {
            id: 'mistral',
            name: 'Le Chat',
            test: host(/^chat\.mistral\.ai$/),
            response: ['[data-message-author-role="assistant"]', '[data-testid="message-assistant"]', '.prose.assistant'],
            idAttr: 'data-message-id',
            streaming: ['button[aria-label*="Stop" i]', 'button[aria-label*="Arrêter" i]', '[data-streaming="true"]'],
            modelLabel: '[data-testid="model-selector"]',
            defaultModel: 'mistral-large-4',
            providers: ['mistral'],
        },
        {
            id: 'perplexity',
            name: 'Perplexity',
            test: host(/(^|\.)perplexity\.ai$/),
            response: ['[id^="markdown-content-"]', '[data-testid="answer"]', '.prose'],
            // Relevé le 3 décembre 2026 : réponse dans .prose, bouton « Arrêter la réponse (Échap) ».
            streaming: ['button[aria-label*="Stop" i]', 'button[aria-label*="Arrêter" i]', 'button[data-testid="stop-generating-response-button"]'],
            modelLabel: '[data-testid="model-selector"], [data-testid="answer-mode-tabs"] [aria-checked="true"]',
            defaultModel: 'unknown',
            providers: ['openai', 'anthropic', 'google', 'mistral'],
        },
        {
            id: 'copilot',
            name: 'Copilot',
            // copilot.microsoft.com redirige vers copilot.com depuis décembre 2026.
            test: host(/^copilot\.microsoft\.com$|^(www\.)?copilot\.com$/),
            response: ['[data-content="ai-message"]', '[data-testid="ai-message"]'],
            streaming: ['[data-testid="stop-button"]', 'button[aria-label*="Stop" i]', 'button[aria-label*="Arrêter" i]'],
            defaultModel: 'gpt-6.2-sol',
            providers: ['openai'],
        },
        {
            id: 'google',
            name: 'Aperçu IA Google',
            test: (loc) => /^www\.google\.[a-z.]+$/.test(loc.hostname) && loc.pathname === '/search',
            // Google ne pose pas d'attribut stable sur l'Aperçu IA : on part de son titre visible, puis on remonte
            // jusqu'au bloc qui le contient, sans englober les résultats classiques.
            find: (doc) => {
                const labels = /^(AI Overview|Aperçu IA|Aperçu de l'IA|Vue d'ensemble IA|Übersicht mit KI|KI-Übersicht|Panoramica AI|Resumen de IA|Vista creada con IA)$/i;
                const out = [];
                for (const el of doc.querySelectorAll('h1, h2, h3, [role="heading"], strong, span, div')) {
                    if (el.childElementCount > 2 || !labels.test((el.textContent || '').trim())) continue;
                    let box = el;
                    for (let i = 0; i < 14 && box.parentElement; i++) {
                        const p = box.parentElement;
                        if (p.id === 'rso' || p.id === 'center_col' || p.id === 'search' || p === doc.body) break;
                        if (p.querySelector('a h3, .g a[href] h3')) break;
                        box = p;
                    }
                    if (box !== el && !out.some((o) => o.contains(box) || box.contains(o))) out.push(box);
                }
                return out;
            },
            // Relevé le 3 décembre 2026 : le texte généré est dans [data-container-id="main-col"] ; le panneau des
            // sources (rhs-col), le titre caché « Le Mode IA a répondu : », les pastilles de sources et les marqueurs
            // de surbrillance pour lecteurs d'écran sont exclus. Google pose data-complete="false" pendant la génération.
            text: '[data-subtree="aimc"] [data-container-id="main-col"], [data-container-id="main-col"]',
            exclude: 'span[data-skip-highlighting], button[data-icl-uuid], button[data-amic], [data-ignore-copy]',
            streaming: ['[data-subtree="aimc"] [data-complete="false"]'],
            defaultModel: 'gemini-flash-latest',
            providers: ['google'],
            requireActivity: false,
        },
    ];

    // Libellé de modèle lu sur la page -> modèle de footprint.js. Le premier motif qui correspond l'emporte.
    const MODEL_PATTERNS = [
        { re: /opus/i, model: 'claude-opus-5-5' },
        { re: /haiku/i, model: 'claude-haiku-5-5' },
        { re: /sonnet|claude/i, model: 'claude-sonnet-5-5' },
        { re: /luna|mini|nano|instant/i, model: 'gpt-6-luna', provider: 'openai' },
        { re: /\b(pro|thinking|auto)\b/i, model: 'gpt-6.2-sol', provider: 'openai' },
        { re: /gpt|\bsol\b|\bo\d\b/i, model: 'gpt-6.2-sol' },
        { re: /gemini.*pro|\bpro\b|ultra/i, model: 'gemini-pro-latest', provider: 'google' },
        { re: /gemini|flash|fast|rapide|schnell/i, model: 'gemini-flash-latest', provider: 'google' },
        { re: /small|ministral|magistral small/i, model: 'mistral-small-latest', provider: 'mistral' },
        { re: /mistral|large|medium|magistral/i, model: 'mistral-large-4', provider: 'mistral' },
    ];

    /** Retourne l'id du modèle reconnu dans un libellé, ou null. */
    function guessModel(label, providers) {
        if (!label) return null;
        for (const p of MODEL_PATTERNS) {
            if (!p.re.test(label)) continue;
            if (p.provider && providers && !providers.includes(p.provider)) continue;
            return p.model;
        }
        return null;
    }

    const detect = (loc) => SERVICES.find((s) => s.test(loc)) || null;

    root.CarbWebServices = { SERVICES, MODEL_PATTERNS, guessModel, detect };
})(typeof globalThis !== 'undefined' ? globalThis : self);
