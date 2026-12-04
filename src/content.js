// Repère les réponses d'IA de la page, attend la fin du streaming, puis transmet seulement des compteurs
// (service, modèle, tokens estimés) au service worker. Le texte lu ici sert à compter les mots : il n'est ni
// enregistré, ni envoyé au service worker. Restent en mémoire, le temps de la page seulement :
// - une empreinte numérique (hash) de chaque réponse, pour ne pas compter deux fois une réponse réaffichée ;
// - le texte des 10 dernières réponses comptées, que la popup affiche pour vérifier ce qui a été mesuré.
(function () {
    'use strict';

    const F = globalThis.CarbWebFootprint;
    const S = globalThis.CarbWebServices;
    const service = S && S.detect(location);
    if (!F || !service || globalThis.__carbwebStarted) return;
    globalThis.__carbwebStarted = true;

    const ACTIVITY_WINDOW = 60000; // une réponse qui apparaît dans la minute qui suit un envoi est une nouvelle réponse
    const SETTLE_WITH_SIGNAL = 1500; // texte stable depuis 1,5 s et plus d'indicateur de génération
    const SETTLE_WITHOUT_SIGNAL = 3000; // service sans indicateur : texte stable depuis 3 s
    const WATCH_AFTER_COUNT = 120000; // une réponse comptée qui reprend sa croissance ajoute la différence
    const GENERIC_SEND = 'button[type="submit"], button[aria-label*="send" i], button[aria-label*="envoyer" i], button[aria-label*="senden" i], [data-testid*="send" i]';

    const settle = service.streaming && service.streaming.length ? SETTLE_WITH_SIGNAL : SETTLE_WITHOUT_SIGNAL;
    const responseSelector = (service.response || []).join(', ');
    const streamingSelector = (service.streaming || []).join(', ');

    let enabled = false;
    let lastActivity = 0;
    const states = new WeakMap();
    const pending = new Set();
    const countedKeys = new Set();
    const ignoredKeys = new Set(); // historique déjà affiché : s'il est réaffiché, il reste ignoré
    const pageLog = []; // réponses comptées sur cette page, avec un extrait (mémoire de l'onglet uniquement)
    const PAGE_LOG_MAX = 10;

    // --- Réglages : service activé et site non désactivé ---
    function applySettings(settings) {
        const s = settings || {};
        const services = s.services || {};
        const disabled = (s.disabledSites || []).map((h) => String(h).toLowerCase());
        const hostname = location.hostname.toLowerCase();
        const siteOff = disabled.some((h) => hostname === h || hostname.endsWith('.' + h));
        const was = enabled;
        enabled = services[service.id] !== false && !siteOff;
        if (enabled && !was) scan();
    }
    try {
        chrome.storage.local.get('settings', (r) => applySettings(r && r.settings));
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes.settings) applySettings(changes.settings.newValue);
        });
    } catch (e) {
        return;
    }

    // --- Activité de l'utilisateur : un envoi rend les réponses suivantes comptables ---
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
        const t = e.target;
        if (t && (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) lastActivity = Date.now();
    }, true);
    document.addEventListener('click', (e) => {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        if (t.closest(GENERIC_SEND) || (service.send && t.closest(service.send))) lastActivity = Date.now();
    }, true);

    // --- Lecture de la page ---
    function findResponses() {
        let list = service.find ? service.find(document) : Array.from(document.querySelectorAll(responseSelector));
        // Garder l'élément le plus extérieur quand plusieurs sélecteurs visent la même réponse.
        list = list.filter((el) => !list.some((o) => o !== el && o.contains(el)));
        return list;
    }

    const isStreaming = () => !!(streamingSelector && document.querySelector(streamingSelector));

    function hash(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(36) + ':' + str.length;
    }

    /** Texte généré d'une réponse : les blocs `text` du service s'il y en a, sinon tout l'élément. */
    function responseText(el) {
        const parts = service.text ? Array.from(el.querySelectorAll(service.text)) : [];
        const blocks = parts.filter((p) => !parts.some((o) => o !== p && o.contains(p)));
        // innerText garde les retours à la ligne entre paragraphes ; textContent collerait « fin.Début » en un mot.
        // Les éléments `exclude` (pastilles de sources, marqueurs invisibles) sont retirés du texte.
        const read = (n) => {
            let t = (typeof n.innerText === 'string' ? n.innerText : n.textContent) || '';
            if (service.exclude) {
                for (const x of n.querySelectorAll(service.exclude)) {
                    const part = (typeof x.innerText === 'string' ? x.innerText : x.textContent) || '';
                    if (part.trim() && t.includes(part)) t = t.replace(part, ' ');
                }
            }
            return t;
        };
        return blocks.length ? blocks.map(read).join('\n') : read(el);
    }

    const TEXT_MAX = 20000; // texte gardé pour l'aperçu, en mémoire de l'onglet seulement

    /** Texte mesuré (pour « voir le texte mesuré » dans la popup) et son extrait (début et fin). */
    function preview(el) {
        const text = responseText(el).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
        const flat = text.replace(/\s+/g, ' ');
        return {
            excerpt: flat.length <= 160 ? flat : `${flat.slice(0, 110)} [...] ${flat.slice(-40)}`,
            text: text.length > TEXT_MAX ? text.slice(0, TEXT_MAX) + ' [...]' : text,
        };
    }

    /** Nombre de mots et clé de déduplication. Le texte ne sort pas de cette fonction. */
    function measure(el) {
        const text = responseText(el);
        const attrs = [].concat(service.idAttr || []);
        const id = attrs.map((a) => el.getAttribute(a)).find(Boolean);
        return { words: F.countWords(text), key: id ? 'id:' + id : 'h:' + hash(text.replace(/\s+/g, ' ').trim()) };
    }

    function readModel(el) {
        let label = '';
        if (service.modelAttr) {
            const holder = el.closest(`[${service.modelAttr}]`) || el.querySelector(`[${service.modelAttr}]`);
            if (holder) label = holder.getAttribute(service.modelAttr) || '';
        }
        if (!label && service.modelLabel) {
            const node = document.querySelector(service.modelLabel);
            if (node) label = (node.textContent || '').slice(0, 80);
        }
        const id = S.guessModel(label, service.providers);
        return id ? { model: id, modelDetected: true } : { model: service.defaultModel, modelDetected: false };
    }

    function send(payload) {
        try {
            chrome.runtime.sendMessage(Object.assign({ type: 'carbweb:response', service: service.id }, payload), () => void chrome.runtime.lastError);
        } catch (e) {
            // Extension rechargée ou désinstallée : ce script n'a plus de contexte, il s'arrête.
            observer.disconnect();
            clearInterval(timer);
        }
    }

    // --- Suivi des réponses ---
    function scan() {
        if (!enabled) return;
        const now = Date.now();
        const streaming = isStreaming();
        for (const el of findResponses()) {
            if (states.has(el)) continue;
            const m = measure(el);
            states.set(el, {
                words: m.words,
                key: m.key,
                changedAt: now,
                eligible: service.requireActivity === false || now - lastActivity < ACTIVITY_WINDOW,
                sawStreaming: streaming,
                counted: 0,
                watchUntil: 0,
            });
            pending.add(el);
        }
    }

    function finalize(el, st) {
        if (st.counted) {
            const delta = st.words - st.counted;
            if (delta > 0) {
                send({ responses: 0, tokens: F.wordsToTokens(delta), ...readModel(el) });
                st.counted = st.words;
                if (st.log) Object.assign(st.log, { words: st.words, tokens: F.wordsToTokens(st.words), ...preview(el) });
            }
            return;
        }
        if (!(st.eligible || st.sawStreaming) || st.words < 1 || countedKeys.has(st.key) || ignoredKeys.has(st.key)) {
            st.ignored = true;
            if (st.words > 0 && !countedKeys.has(st.key)) ignoredKeys.add(st.key);
            return;
        }
        countedKeys.add(st.key);
        st.counted = st.words;
        st.watchUntil = Date.now() + WATCH_AFTER_COUNT;
        const model = readModel(el);
        send({ responses: 1, tokens: F.wordsToTokens(st.words), ...model });
        st.log = { at: Date.now(), words: st.words, tokens: F.wordsToTokens(st.words), ...model, ...preview(el) };
        pageLog.push(st.log);
        if (pageLog.length > PAGE_LOG_MAX) pageLog.shift();
    }

    function tick() {
        if (!enabled || !pending.size) return;
        const now = Date.now();
        const streaming = isStreaming();
        for (const el of pending) {
            const st = states.get(el);
            if (!el.isConnected) {
                // Réponse retirée de la page avant d'être comptée : le site l'a remplacée par une copie, qui sera
                // comptée à sa place. Compter celle-ci donnerait un doublon.
                pending.delete(el);
                continue;
            }
            const m = measure(el);
            st.key = m.key; // l'identifiant peut changer en fin de génération (« pending-... » puis définitif)
            if (m.words !== st.words) {
                // Une réponse déjà affichée ne devient comptable que si son texte grandit pendant une génération :
                // l'historique encore en attente quand l'utilisateur envoie une question n'est pas compté.
                if (streaming) st.sawStreaming = true;
                st.words = m.words;
                st.key = m.key;
                st.changedAt = now;
            }
            if (streaming) continue;
            if (now - st.changedAt < settle) continue;
            if (!st.counted || st.words !== st.counted) finalize(el, st);
            if (st.ignored || now > st.watchUntil) pending.delete(el);
        }
    }

    let scheduled = false;
    const observer = new MutationObserver(() => {
        if (scheduled || !enabled) return;
        scheduled = true;
        setTimeout(() => {
            scheduled = false;
            scan();
        }, 400);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    const timer = setInterval(tick, 500);

    // Réponse à la popup (et à elle seule : les pages web ne peuvent pas écrire à un content script).
    // `found` et `counted` servent au diagnostic des sélecteurs ; `items` donne l'aperçu des réponses comptées.
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (!msg || sender.id !== chrome.runtime.id) return;
        // Bouton « Refaire sans IA » de la popup : même recherche dans la vue Web de Google, sans Aperçu IA.
        if (msg.type === 'carbweb:noai' && service.id === 'google') {
            const url = new URL(location.href);
            url.searchParams.set('udm', '14');
            location.assign(url.href);
            reply({ ok: true });
            return;
        }
        if (msg.type !== 'carbweb:which') return;
        reply({ service: service.id, host: location.hostname, enabled, found: findResponses().length, counted: countedKeys.size, items: pageLog.slice().reverse() });
    });
})();
