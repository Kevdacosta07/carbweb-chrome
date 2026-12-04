// Conseils de réduction affichés dans la popup. Fonction pure : elle lit les compteurs et le journal des
// dernières réponses (sans texte) et retourne des clés de traduction avec leurs valeurs, du plus personnel au
// plus général. Aucun conseil ne dépend du contenu des questions ni des réponses.
(function (root) {
    'use strict';

    // Modèle plus léger du même fournisseur, pour comparer une réponse déjà comptée.
    const LIGHTER = {
        'claude-opus-5-5': 'claude-haiku-5-5',
        'claude-sonnet-5-5': 'claude-haiku-5-5',
        'gpt-6.2-sol': 'gpt-6-luna',
        'gemini-pro-latest': 'gemini-flash-latest',
        'mistral-large-4': 'mistral-small-latest',
    };
    const MIN_RATIO = 1.5; // en dessous, le gain ne vaut pas un conseil
    const LONG_WORDS = 400; // réponses jugées longues, en mots en moyenne
    const WEEK = 7 * 24 * 3600 * 1000;

    const mid = (b) => (b.gMin + b.gMax) / 2;

    /**
     * @param {object} o
     * @param {object} o.F          CarbWebFootprint
     * @param {object} o.week       agrégat des 7 derniers jours ({ sum, byService })
     * @param {Array}  o.recent     journal des dernières réponses (sans texte)
     * @param {object} o.settings   réglages (noAiSearch)
     * @param {number} [o.now]
     * @returns {Array<{id: string, key: string, values: object, action?: string}>}
     */
    function build({ F, week, recent, settings, now = Date.now() }) {
        const tips = [];

        // 1. Modèle plus léger pour la dernière réponse d'un service où l'on choisit son modèle.
        const last = (recent || []).find((r) => r.service !== 'google' && LIGHTER[r.model] && now - r.t < WEEK);
        if (last) {
            const alt = F.findModel(LIGHTER[last.model]);
            const altFp = F.aiFootprint(alt, last.tokens);
            const ratio = mid(last) / mid(altFp);
            if (ratio >= MIN_RATIO) {
                tips.push({
                    id: 'lighter',
                    key: 'tipLighter',
                    values: { model: F.findModel(last.model).label, grams: mid(last), alt: alt.label, altGrams: mid(altFp), ratio },
                });
            }
        }

        // 2. Aperçus IA de Google reçus sans les avoir demandés.
        const g = week && week.byService && week.byService.google;
        if (g && g.n > 0 && !(settings && settings.noAiSearch)) {
            tips.push({ id: 'google', key: 'tipGoogle', values: { n: g.n, grams: mid(g) }, action: 'noai' });
        }

        // 3. Réponses longues : l'empreinte suit le nombre de tokens générés.
        if (week && week.byService) {
            let n = 0;
            let tokens = 0;
            for (const [svc, b] of Object.entries(week.byService)) {
                if (svc === 'google') continue;
                n += b.n;
                tokens += b.tokens;
            }
            const words = n ? (tokens * F.WORDS_PER_TOKEN) / n : 0;
            if (n >= 3 && words >= LONG_WORDS) tips.push({ id: 'short', key: 'tipShort', values: { words } });
        }

        // 4. Conseils généraux, toujours disponibles.
        tips.push({ id: 'search', key: 'tipSearch', values: {} });
        tips.push({ id: 'regenerate', key: 'tipRegenerate', values: {} });
        if (!(settings && settings.noAiSearch) && !tips.some((t) => t.id === 'google')) {
            tips.push({ id: 'noai', key: 'tipNoAi', values: {}, action: 'noai' });
        }
        return tips;
    }

    root.CarbWebTips = { build, LIGHTER };
})(typeof globalThis !== 'undefined' ? globalThis : self);
