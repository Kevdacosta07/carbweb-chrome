// Empreinte d'une réponse d'IA générative, selon la méthode EcoLogits (licence MPL 2.0, méthodologie CC BY-SA 4.0).
// Copie de CarbWeb/utils/aiFootprint.ts (relevé du 2 décembre 2026) : garder les deux fichiers alignés.
// `npm test` compare les deux calculs modèle par modèle.
// Les tailles des modèles fermés sont les estimations d'EcoLogits : les fournisseurs ne les publient pas.
// Le calcul ne mesure rien chez le fournisseur : c'est une estimation, présentée en fourchette.
(function (root) {
    'use strict';

    const GPU_ENERGY = { alpha: 1.1665273170451914e-6, beta: -0.011205921025579175, gamma: 4.052928146734005e-5 }; // Wh par token et par GPU
    const LATENCY = { alpha: 0.0006785088094353663, beta: 0.0003119310311688259, gamma: 0.019473717579473387 }; // s par token
    const BATCH = 64;
    const QUANTIZATION_BITS = 16;
    const GPU_MEMORY = 80; // Go (H100)
    const GPU_EMBODIED = 273; // kg CO2e par GPU
    const SERVER_GPUS = 8;
    const SERVER_POWER = 1.2; // kW, serveur sans ses GPU
    const SERVER_EMBODIED = 5700; // kg CO2e
    const LIFESPAN = 3 * 365 * 24 * 3600; // s

    // Centres de données par fournisseur (PUE) et intensité carbone de l'électricité du pays (kg CO2e/kWh, EcoLogits).
    const PROVIDERS = {
        openai: { name: 'OpenAI', pue: [1.2, 1.2], grid: 0.3844 }, // États-Unis
        anthropic: { name: 'Anthropic', pue: [1.09, 1.14], grid: 0.3844 }, // États-Unis
        google: { name: 'Google', pue: [1.09, 1.09], grid: 0.3844 }, // États-Unis
        mistral: { name: 'Mistral AI', pue: [1.16, 1.16], grid: 0.03526 }, // Suède
        // Propre à l'extension : fournisseur inconnu, PUE le plus bas et le plus haut des fournisseurs ci-dessus,
        // électricité des États-Unis.
        generic: { name: '?', pue: [1.09, 1.2], grid: 0.3844 },
    };

    // Mêmes modèles que CarbWeb (noms des données EcoLogits).
    const AI_MODELS = [
        { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'openai', active: [38, 112], total: [375, 375] },
        { id: 'gpt-6-luna', label: 'GPT-6 Luna', provider: 'openai', active: [3.8, 11], total: [38, 38] },
        { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', provider: 'anthropic', active: [70, 200], total: [670, 670] },
        { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'anthropic', active: [29, 88], total: [293, 293] },
        { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', provider: 'anthropic', active: [10, 35], total: [10, 35] },
        { id: 'gemini-pro-latest', label: 'Gemini Pro', provider: 'google', active: [120, 360], total: [1200, 1200] },
        { id: 'gemini-flash-latest', label: 'Gemini Flash', provider: 'google', active: [75, 200], total: [750, 750] },
        { id: 'mistral-large-4', label: 'Mistral Large 4', provider: 'mistral', active: [52, 52], total: [1050, 1050] },
        { id: 'mistral-small-latest', label: 'Mistral Small', provider: 'mistral', active: [8, 8], total: [119, 119] },
        // Propre à l'extension : estimation par défaut quand ni le service ni la page ne disent quel modèle a répondu.
        // Fourchette volontairement large, du petit modèle (10 milliards de paramètres actifs) au grand (200 milliards).
        { id: 'unknown', label: '?', provider: 'generic', active: [10, 200], total: [100, 1200] },
    ];

    /** 1 token ≈ 0,75 mot. */
    const WORDS_PER_TOKEN = 0.75;

    function one(active, total, tokens, pue, grid) {
        const gpuEnergyKwh = (tokens * (GPU_ENERGY.alpha * Math.exp(GPU_ENERGY.beta * BATCH) * active + GPU_ENERGY.gamma)) / 1000;
        const latency = tokens * (LATENCY.alpha * active + LATENCY.beta * BATCH + LATENCY.gamma);
        const gpus = 2 ** Math.ceil(Math.log2(Math.ceil((1.2 * total * QUANTIZATION_BITS) / 8 / GPU_MEMORY)));
        const serverKwh = (latency / 3600) * SERVER_POWER * (gpus / SERVER_GPUS) * (1 / BATCH);
        const energyKwh = pue * (serverKwh + gpus * gpuEnergyKwh);
        const embodiedKg = (latency * ((gpus / SERVER_GPUS) * SERVER_EMBODIED + gpus * GPU_EMBODIED)) / (LIFESPAN * BATCH);
        return { wh: energyKwh * 1000, grams: (energyKwh * grid + embodiedKg) * 1000 };
    }

    const findModel = (id) => AI_MODELS.find((m) => m.id === id) || AI_MODELS.find((m) => m.id === 'unknown');

    /** Énergie (Wh) et CO₂ (g, usage et fabrication du matériel) d'une réponse, en fourchette basse et haute. */
    function aiFootprint(model, tokens) {
        const { pue, grid } = PROVIDERS[model.provider];
        const low = one(model.active[0], model.total[0], tokens, pue[0], grid);
        const high = one(model.active[1], model.total[1], tokens, pue[1], grid);
        return { whMin: low.wh, whMax: high.wh, gMin: low.grams, gMax: high.grams };
    }

    /** Mots comptés dans un texte : mots séparés par des espaces, plus un par idéogramme (chinois, japonais). */
    function countWords(text) {
        if (!text) return 0;
        const cjk = (text.match(/[぀-ヿ㐀-鿿가-힯]/g) || []).length;
        const words = text.replace(/[぀-ヿ㐀-鿿가-힯]/g, ' ').split(/\s+/).filter(Boolean).length;
        return words + cjk;
    }

    const wordsToTokens = (words) => Math.round(words / WORDS_PER_TOKEN);

    // Équivalences, mêmes facteurs que CarbWeb.
    const CAR_G_PER_KM = 193; // voiture thermique moyenne, ADEME
    const PHONE_CHARGE_G = 8.22; // une recharge complète de smartphone

    root.CarbWebFootprint = { AI_MODELS, PROVIDERS, WORDS_PER_TOKEN, CAR_G_PER_KM, PHONE_CHARGE_G, aiFootprint, findModel, countWords, wordsToTokens };
})(typeof globalThis !== 'undefined' ? globalThis : self);
