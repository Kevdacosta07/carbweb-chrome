(function () {
    'use strict';
    const U = globalThis.CarbWebUI;
    const F = globalThis.CarbWebFootprint;
    const $ = (id) => document.getElementById(id);

    let period = 'today';
    let stats = null;
    let tipIndex = 0;
    let tipIds = []; // ordre courant, pour garder le même conseil quand les chiffres se mettent à jour

    U.applyI18n();

    const mid = (b) => (b.gMin + b.gMax) / 2;
    const time = new Intl.DateTimeFormat(U.locale, { hour: '2-digit', minute: '2-digit' });
    const dateTime = new Intl.DateTimeFormat(U.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    };
    function modelName(id, detected) {
        const m = F.findModel(id);
        const name = m.id === 'unknown' ? U.t('modelUnknown') : m.label;
        return detected ? name : `${name} (${U.t('byDefault')})`;
    }
    const isToday = (t) => U.dayKey(new Date(t)) === U.dayKey();
    const openTexts = new Set(); // textes dépliés, gardés ouverts quand l'aperçu se rafraîchit

    /** Journal des dernières réponses comptées (stockage local, sans texte). */
    async function renderRecent() {
        const { recent } = await chrome.storage.local.get('recent');
        const list = $('recent');
        list.textContent = '';
        const items = Array.isArray(recent) ? recent.slice(0, 10) : [];
        if (!items.length) list.append(el('li', 'none', U.t('noRecent')));
        for (const r of items) {
            const li = el('li');
            const line = el('div', 'line');
            line.append(el('span', null, `${(isToday(r.t) ? time : dateTime).format(new Date(r.t))} · ${U.serviceName(r.service)}`), el('b', null, U.grams(mid(r))));
            li.append(line, el('div', 'meta', `${modelName(r.model, r.modelDetected)} · ${U.int(r.tokens)} tokens · ${U.wh((r.whMin + r.whMax) / 2)}`));
            list.append(li);
        }
    }
    const midWh = (b) => (b.whMin + b.whMax) / 2;

    function renderSummary() {
        const { sum, byService } = U.aggregate(stats, period);
        const g = mid(sum);
        $('co2').textContent = U.grams(g);
        $('co2-range').textContent = sum.n || sum.tokens ? U.t('range', [`${U.grams(sum.gMin)} - ${U.grams(sum.gMax)}`]) : '';
        $('wh').textContent = U.wh(midWh(sum));
        $('count').textContent = U.int(sum.n);
        $('count-label').textContent = sum.n === 1 ? U.t('oneResponse') : U.t('responses');
        $('tokens').textContent = U.int(sum.tokens);

        const km = g / F.CAR_G_PER_KM;
        $('car').textContent = km < 1 ? U.t('carM', [U.int(km * 1000)]) : U.t('carKm', [U.num(km)]);
        $('phone').textContent = U.t('charges', [U.num(g / F.PHONE_CHARGE_G)]);

        const empty = sum.n === 0;
        $('empty').hidden = !empty;
        $('equiv').hidden = empty;

        const list = $('services');
        list.textContent = '';
        const rows = Object.entries(byService).filter(([, b]) => b.n || b.tokens).sort((a, b) => mid(b[1]) - mid(a[1]));
        const max = rows.length ? mid(rows[0][1]) : 0;
        for (const [svc, b] of rows) {
            const li = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = U.serviceName(svc);
            const val = document.createElement('b');
            val.textContent = U.grams(mid(b));
            const meter = document.createElement('div');
            meter.className = 'meter';
            const fill = document.createElement('span');
            fill.style.width = `${max ? Math.max(2, (mid(b) / max) * 100) : 0}%`;
            meter.append(fill);
            const meta = document.createElement('span');
            meta.className = 'meta';
            meta.textContent = `${U.int(b.n)} ${b.n === 1 ? U.t('oneResponse') : U.t('responses')} · ${U.wh(midWh(b))}`;
            li.append(name, val, meter, meta);
            list.append(li);
        }
        if (!rows.length) {
            const li = document.createElement('li');
            li.className = 'meta';
            li.textContent = '-';
            list.append(li);
        }
        $('guessed').hidden = !sum.guessed;
        if (sum.guessed) $('guessed').textContent = U.t('guessed', [U.int(sum.guessed)]);
    }

    function renderChart() {
        const chart = $('chart');
        chart.textContent = '';
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const b = Object.values((stats.days || {})[U.dayKey(d)] || {}).reduce((a, x) => a + mid(x), 0);
            days.push({ d, g: b, today: i === 0 });
        }
        const max = Math.max(...days.map((x) => x.g), 0);
        const fmt = new Intl.DateTimeFormat(U.locale, { weekday: 'narrow' });
        const long = new Intl.DateTimeFormat(U.locale, { weekday: 'long', day: 'numeric', month: 'long' });
        for (const x of days) {
            const col = document.createElement('div');
            col.className = 'col' + (x.today ? ' today' : '');
            col.title = `${long.format(x.d)} · ${U.grams(x.g)} CO₂`;
            const bar = document.createElement('div');
            bar.className = 'bar';
            bar.style.height = `${max ? (x.g / max) * 60 : 0}px`;
            const label = document.createElement('span');
            label.className = 'day';
            label.textContent = fmt.format(x.d);
            col.append(bar, label);
            chart.append(col);
        }
    }

    async function renderSite() {
        let tab;
        try {
            [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        } catch (e) {
            return;
        }
        if (!tab || tab.id == null) return;
        let info;
        try {
            info = await chrome.tabs.sendMessage(tab.id, { type: 'carbweb:which' });
        } catch (e) {
            return; // onglet sans service suivi : pas de réglage de site à proposer
        }
        if (!info || !info.host) return;
        const host = info.host.replace(/^www\./, '');
        const settings = await U.getSettings();
        const off = settings.disabledSites.some((h) => host === h || host.endsWith('.' + h));
        $('site').hidden = false;
        $('site-label').textContent = U.t(off ? 'siteOff' : 'siteOn', [host]);
        $('site-diag').textContent = info.enabled ? U.t('pageDiag', [U.int(info.found || 0), U.int(info.counted || 0)]) : '';
        // Aperçu des réponses comptées sur cette page : l'extrait vient de la mémoire de l'onglet, il n'est pas stocké.
        const log = $('page-log');
        log.textContent = '';
        const items = Array.isArray(info.items) ? info.items.slice(0, 5) : [];
        for (const it of items) {
            const fp = F.aiFootprint(F.findModel(it.model), it.tokens);
            const li = el('li');
            const line = el('div', 'line');
            line.append(el('span', null, `${time.format(new Date(it.at))} · ${U.t('wordsCount', [U.int(it.words)])} · ${U.int(it.tokens)} tokens`), el('b', null, U.grams(mid(fp))));
            li.append(line, el('div', 'meta', modelName(it.model, it.modelDetected)));
            if (it.excerpt) li.append(el('q', null, it.excerpt));
            if (it.text) {
                // Texte exact mesuré, replié par défaut. Il vient de la mémoire de l'onglet, rien n'est stocké.
                const details = el('details', 'measured');
                details.append(el('summary', null, U.t('showText')), el('div', 'measured-text', it.text));
                const key = `${it.at}`;
                if (openTexts.has(key)) details.open = true;
                details.addEventListener('toggle', () => (details.open ? openTexts.add(key) : openTexts.delete(key)));
                li.append(details);
            }
            log.append(li);
        }
        $('page-note').hidden = !items.length;
        // Aperçu IA présent sur cette recherche Google : proposer la même recherche sans IA.
        const redo = $('redo-noai');
        redo.hidden = !(info.service === 'google' && info.found > 0);
        redo.onclick = async () => {
            await chrome.tabs.sendMessage(tab.id, { type: 'carbweb:noai' }).catch(() => {});
            window.close();
        };
        const btn = $('site-toggle');
        btn.textContent = U.t(off ? 'enableHere' : 'disableHere');
        btn.onclick = async () => {
            const s = await U.getSettings();
            s.disabledSites = off ? s.disabledSites.filter((h) => !(host === h || host.endsWith('.' + h))) : [...new Set([...s.disabledSites, host])];
            await chrome.storage.local.set({ settings: s });
            renderSite();
        };
    }

    /** Valeurs d'un conseil, mises en forme dans l'ordre des $1, $2... du texte traduit. */
    function tipSubs(tip) {
        const v = tip.values;
        switch (tip.id) {
            case 'lighter': return [v.model, U.grams(v.grams), v.alt, U.grams(v.altGrams), U.int(v.ratio)];
            case 'google': return [U.int(v.n), U.grams(v.grams)];
            case 'short': return [U.int(v.words)];
            default: return [];
        }
    }

    async function enableNoAi() {
        const s = await U.getSettings();
        s.noAiSearch = true;
        await chrome.storage.local.set({ settings: s });
    }

    async function renderTips() {
        const [{ recent }, settings] = await Promise.all([chrome.storage.local.get('recent'), U.getSettings()]);
        const tips = globalThis.CarbWebTips.build({ F, week: U.aggregate(stats, 'week'), recent: Array.isArray(recent) ? recent : [], settings });
        const current = tipIds[tipIndex];
        tipIds = tips.map((t) => t.id);
        tipIndex = Math.max(0, tipIds.indexOf(current));
        const tip = tips[tipIndex];
        $('tip').hidden = !tip;
        if (!tip) return;
        $('tip-text').textContent = U.t(tip.key, tipSubs(tip));
        $('tip-action').hidden = tip.action !== 'noai';
        $('tip-next').hidden = tips.length < 2;
    }
    $('tip-next').addEventListener('click', () => {
        tipIndex = (tipIndex + 1) % Math.max(1, tipIds.length);
        renderTips();
    });
    $('tip-action').addEventListener('click', enableNoAi);

    async function renderNoAi() {
        const s = await U.getSettings();
        $('noai').checked = !!s.noAiSearch;
        const n = (stats && stats.avoided && stats.avoided.total) || 0;
        $('noai-sub').textContent = s.noAiSearch ? (n ? U.t('noAiCount', [U.int(n)]) : U.t('noAiOn')) : U.t('noAiOff');
    }
    $('noai').addEventListener('change', async (e) => {
        const s = await U.getSettings();
        s.noAiSearch = e.target.checked;
        await chrome.storage.local.set({ settings: s });
    });

    // Bilan complet sur carbweb.ch : les compteurs voyagent après le « # » de l'adresse, jamais jusqu'au serveur.
    $('report').addEventListener('click', async () => {
        const [{ recent, web }, current] = await Promise.all([chrome.storage.local.get(['recent', 'web']), U.getStats()]);
        const url = await globalThis.CarbWebExport.reportUrl(current, Array.isArray(recent) ? recent : [], web, U.uiLang);
        await chrome.tabs.create({ url });
        window.close();
    });

    document.querySelectorAll('.tabs button').forEach((b) =>
        b.addEventListener('click', () => {
            period = b.dataset.period;
            document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
            renderSummary();
            renderWeb();
        }),
    );

    // Pages web visitées ------------------------------------------------------------------------------
    const P = globalThis.CarbWebPages;

    async function renderWeb() {
        const [settings, granted] = await Promise.all([U.getSettings(), U.webGranted()]);
        const on = !!settings.web && granted;
        $('web-off').hidden = on;
        $('web-on').hidden = !on;
        if (!on) return;
        const w = await U.getWeb(period);
        const g = P.pageGrams(w.b);
        $('web-co2').textContent = U.grams(g);
        $('web-pages').textContent = U.int(w.p);
        $('web-pages-label').textContent = w.p === 1 ? U.t('webOnePage') : U.t('webPages');
        $('web-bytes').textContent = U.bytes(w.b);
        const km = g / F.CAR_G_PER_KM;
        // Équivalence affichée à partir d'un mètre en voiture : en dessous, « 0 m » n'aide pas à se représenter le chiffre.
        $('web-car').textContent = km * 1000 >= 1 ? `${U.t('equals')} ${km < 1 ? U.t('carM', [U.int(km * 1000)]) : U.t('carKm', [U.num(km)])}` : '';
        $('web-empty').hidden = w.p > 0;

        const list = $('web-sites');
        list.textContent = '';
        const rows = Object.entries(w.s).sort((a, b) => b[1][1] - a[1][1]).slice(0, 5);
        const max = rows.length ? rows[0][1][1] : 0;
        for (const [host, [p, b]] of rows) {
            const li = el('li');
            const meter = el('div', 'meter');
            const fill = el('span');
            fill.style.width = `${max ? Math.max(2, (b / max) * 100) : 0}%`;
            meter.append(fill);
            li.append(el('span', null, host), el('b', null, U.grams(P.pageGrams(b))), meter,
                el('span', 'meta', `${U.int(p)} ${p === 1 ? U.t('webOnePage') : U.t('webPages')} · ${U.bytes(b)} · ${U.t('perPage', [U.grams(P.pageGrams(p ? b / p : b))])}`));
            list.append(li);
        }
        renderPageNow();
    }

    /** La page de l'onglet ouvert : poids mesuré jusqu'ici, CO₂ et note, ou la raison pour laquelle elle n'est pas comptée. */
    async function renderPageNow() {
        let tab;
        try {
            [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        } catch (e) {
            return;
        }
        const box = $('page-now');
        if (!tab || tab.id == null) {
            box.hidden = true;
            return;
        }
        const key = `tab:${tab.id}`;
        const page = (await chrome.storage.session.get(key).catch(() => ({})))[key];
        const host = (page && page.host) || P.hostOf(tab.url || '');
        if (!host) {
            box.hidden = true; // page du navigateur (nouvel onglet, réglages...)
            return;
        }
        box.hidden = false;
        $('page-host').textContent = host;
        const gradeEl = $('page-grade');
        const toggle = $('page-toggle');
        toggle.hidden = true;
        gradeEl.textContent = '';
        $('page-co2').textContent = '';
        const settings = await U.getSettings();
        const off = settings.disabledSites.some((h) => host === h || host.endsWith('.' + h));
        if (P.isSearchEngine(tab.url || `https://${host}/`) || (page && page.skip === 'search')) {
            $('page-meta').textContent = U.t('pageSearch');
            return;
        }
        toggle.hidden = false;
        toggle.textContent = U.t(off ? 'enableHere' : 'disableHere');
        toggle.onclick = async () => {
            const s = await U.getSettings();
            s.disabledSites = off ? s.disabledSites.filter((h) => !(host === h || host.endsWith('.' + h))) : [...new Set([...s.disabledSites, host])];
            await chrome.storage.local.set({ settings: s });
            renderWeb();
        };
        if (off || (page && page.skip === 'disabled')) {
            $('page-meta').textContent = U.t(off ? 'pageDisabled' : 'pageReload');
            return;
        }
        if (!page || page.skip) {
            $('page-meta').textContent = U.t('pageReload');
            return;
        }
        const g = P.pageGrams(page.bytes);
        const grade = P.grade(g);
        gradeEl.textContent = grade;
        gradeEl.style.background = P.GRADE_COLORS[grade];
        gradeEl.style.color = ['C'].includes(grade) ? '#1c1917' : '#fff';
        $('page-co2').textContent = U.grams(g);
        let meta = U.t('pageMeta', [U.bytes(page.bytes), U.int(page.requests)]);
        if (page.unsized) meta += ` · ${U.t('pageUnsized', [U.int(page.unsized)])}`;
        $('page-meta').textContent = meta;
    }

    // Activer la mesure : l'option est enregistrée avant la demande d'accès, car Chrome peut fermer la popup
    // pendant que sa fenêtre d'autorisation est ouverte. Sans l'accès accordé, la mesure reste éteinte.
    $('web-enable').addEventListener('click', async () => {
        const s = await U.getSettings();
        s.web = true;
        await chrome.storage.local.set({ settings: s });
        await chrome.permissions.request(U.ALL_SITES).catch(() => false);
        renderWeb();
    });

    async function load() {
        stats = await U.getStats();
        renderSummary();
        renderChart();
        renderTips();
        renderNoAi();
    }

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && (changes.web || changes.settings)) renderWeb();
        if (area === 'session') renderPageNow();
        if (area === 'local' && changes.stats) load();
        if (area === 'local' && changes.settings && stats) {
            renderTips();
            renderNoAi();
            renderSite();
        }
        if (area === 'local' && changes.recent) {
            renderRecent();
            if (stats) renderTips();
            renderSite();
        }
    });

    load();
    renderWeb();
    renderRecent();
    renderSite();
    setInterval(renderSite, 2000); // diagnostic à jour pendant qu'une réponse s'écrit
})();
