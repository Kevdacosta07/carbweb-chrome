(function () {
    'use strict';
    const U = globalThis.CarbWebUI;
    const S = globalThis.CarbWebServices;
    const $ = (id) => document.getElementById(id);

    U.applyI18n();
    $('contact').textContent = U.t('contact', ['info@carbweb.ch']);

    let statusTimer;
    function status(msg) {
        $('status').textContent = msg;
        clearTimeout(statusTimer);
        statusTimer = setTimeout(() => ($('status').textContent = ''), 2500);
    }

    /** Ramène une saisie (URL complète ou domaine) à un domaine en minuscules, sans www. */
    function normalizeHost(input) {
        let v = String(input || '').trim().toLowerCase();
        if (!v) return '';
        try {
            v = new URL(v.includes('://') ? v : 'https://' + v).hostname;
        } catch (e) {
            return '';
        }
        v = v.replace(/^www\./, '');
        return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(v) ? v : '';
    }

    async function save(mutate) {
        const s = await U.getSettings();
        mutate(s);
        await chrome.storage.local.set({ settings: s });
        status(U.t('saved'));
        render();
    }

    async function render() {
        const s = await U.getSettings();

        const box = $('services');
        box.textContent = '';
        for (const svc of S.SERVICES) {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = s.services[svc.id] !== false;
            input.addEventListener('change', () => save((x) => (x.services = { ...x.services, [svc.id]: input.checked })));
            label.append(input, document.createTextNode(U.serviceName(svc.id)));
            box.append(label);
        }

        $('noai').checked = !!s.noAiSearch;
        $('web').checked = !!s.web && (await U.webGranted());

        const list = $('sites');
        list.textContent = '';
        if (!s.disabledSites.length) {
            const li = document.createElement('li');
            li.className = 'none';
            li.textContent = U.t('noSites');
            list.append(li);
        }
        for (const host of s.disabledSites) {
            const li = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = host;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn';
            btn.textContent = U.t('remove');
            btn.addEventListener('click', () => save((x) => (x.disabledSites = x.disabledSites.filter((h) => h !== host))));
            li.append(name, btn);
            list.append(li);
        }

        const stats = await U.getStats();
        if (stats.since) {
            const [y, m, d] = stats.since.split('-').map(Number);
            $('since').textContent = U.t('since', [new Intl.DateTimeFormat(U.locale, { dateStyle: 'long' }).format(new Date(y, m - 1, d))]);
        }
    }

    $('site-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const host = normalizeHost($('site-input').value);
        if (!host) {
            $('site-input').focus();
            return;
        }
        $('site-input').value = '';
        save((x) => (x.disabledSites = [...new Set([...x.disabledSites, host])]));
    });

    $('noai').addEventListener('change', (e) => save((x) => (x.noAiSearch = e.target.checked)));

    // Pages web : l'accès à tous les sites est demandé à l'activation et rendu à Chrome à la désactivation.
    $('web').addEventListener('change', async (e) => {
        if (e.target.checked) {
            const granted = await chrome.permissions.request(U.ALL_SITES).catch(() => false);
            await save((x) => (x.web = granted));
        } else {
            await save((x) => (x.web = false));
            await chrome.permissions.remove(U.ALL_SITES).catch(() => {});
        }
    });

    $('reset').addEventListener('click', async () => {
        if (!confirm(U.t('resetConfirm'))) return;
        await chrome.runtime.sendMessage({ type: 'carbweb:reset' });
        status(U.t('resetDone'));
        render();
    });

    render();
})();
