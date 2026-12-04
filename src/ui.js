// Outils communs à la popup et aux réglages : textes traduits, formats de nombres, lecture des stats.
(function (root) {
    'use strict';

    const t = (key, subs) => chrome.i18n.getMessage(key, subs) || key;
    const uiLang = (chrome.i18n.getUILanguage() || 'fr').slice(0, 2);
    const locale = uiLang === 'de' ? 'de-CH' : uiLang === 'en' ? 'en-GB' : 'fr-CH';

    function applyI18n(rootEl = document) {
        document.documentElement.lang = ['fr', 'de', 'en'].includes(uiLang) ? uiLang : 'fr';
        rootEl.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
        rootEl.querySelectorAll('[data-i18n-title]').forEach((el) => {
            el.title = t(el.dataset.i18nTitle);
            el.setAttribute('aria-label', el.title);
        });
        rootEl.querySelectorAll('[data-i18n-placeholder]').forEach((el) => (el.placeholder = t(el.dataset.i18nPlaceholder)));
    }

    /** Nombre avec assez de chiffres significatifs pour rester lisible de 0,001 à 100 000. */
    function num(v) {
        const a = Math.abs(v);
        const d = a === 0 ? 0 : a < 0.01 ? 4 : a < 0.1 ? 3 : a < 10 ? 2 : a < 100 ? 1 : 0;
        return new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(v);
    }
    const int = (v) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(v);

    /** Grammes -> « 12 g » ou « 1,2 kg ». */
    const grams = (g) => (g >= 1000 ? `${num(g / 1000)} kg` : `${num(g)} g`);
    /** Wh -> « 3,4 Wh » ou « 1,2 kWh ». */
    const wh = (w) => (w >= 1000 ? `${num(w / 1000)} kWh` : `${num(w)} Wh`);

    function serviceName(id) {
        if (id === 'google') return t('svc_google');
        const s = root.CarbWebServices.SERVICES.find((x) => x.id === id);
        return s ? s.name : id;
    }

    function dayKey(d = new Date()) {
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }

    const emptyBucket = () => ({ n: 0, tokens: 0, whMin: 0, whMax: 0, gMin: 0, gMax: 0, guessed: 0 });
    function addInto(a, b) {
        for (const k of Object.keys(a)) a[k] += b[k] || 0;
        return a;
    }

    /** Agrège les stats d'une période : 'today', 'week' (7 derniers jours, aujourd'hui compris) ou 'total'. */
    function aggregate(stats, period) {
        const byService = {};
        const sum = emptyBucket();
        let source = [];
        if (period === 'total') source = [stats.total || {}];
        else {
            const n = period === 'week' ? 7 : 1;
            for (let i = 0; i < n; i++) {
                const d = new Date();
                d.setDate(d.getDate() - i);
                source.push((stats.days || {})[dayKey(d)] || {});
            }
        }
        for (const day of source) {
            for (const [svc, b] of Object.entries(day)) {
                addInto((byService[svc] ||= emptyBucket()), b);
                addInto(sum, b);
            }
        }
        return { sum, byService };
    }

    async function getStats() {
        const { stats } = await chrome.storage.local.get('stats');
        return stats && stats.v === 1 ? stats : { v: 1, days: {}, total: {} };
    }

    async function getSettings() {
        const { settings } = await chrome.storage.local.get('settings');
        return { services: {}, disabledSites: [], ...(settings || {}) };
    }

    root.CarbWebUI = { t, locale, uiLang, applyI18n, num, int, grams, wh, serviceName, dayKey, aggregate, getStats, getSettings };
})(globalThis);
