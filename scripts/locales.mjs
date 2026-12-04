// Source des textes de l'extension. `node scripts/locales.mjs` régénère _locales/*/messages.json.
// Le français est la langue source ; l'allemand et l'anglais en sont les traductions.
import { writeFileSync, mkdirSync } from 'node:fs';

const M = {
  extName: ['CarbWeb : empreinte de vos IA', 'CarbWeb: Fussabdruck Ihrer KI', 'CarbWeb: your AI footprint'],
  extDescription: [
    "Estime l'énergie et le CO₂ des réponses d'IA que vous recevez (ChatGPT, Claude, Gemini, Le Chat...). Tout reste dans votre navigateur.",
    'Schätzt Energie und CO₂ Ihrer KI-Antworten (ChatGPT, Claude, Gemini, Le Chat...). Alle Daten bleiben in Ihrem Browser.',
    'Estimates the energy and CO₂ of the AI answers you receive (ChatGPT, Claude, Gemini, Le Chat...). Everything stays in your browser.',
  ],
  actionTitle: ['Empreinte de vos réponses d\'IA', 'Fussabdruck Ihrer KI-Antworten', 'Footprint of your AI answers'],
  today: ["Aujourd'hui", 'Heute', 'Today'],
  week: ['7 jours', '7 Tage', '7 days'],
  total: ['Total', 'Gesamt', 'Total'],
  responses: ['réponses', 'Antworten', 'answers'],
  oneResponse: ['réponse', 'Antwort', 'answer'],
  tokens: ['tokens estimés', 'geschätzte Tokens', 'estimated tokens'],
  energy: ['Énergie', 'Energie', 'Energy'],
  range: ['Fourchette : $1', 'Spanne: $1', 'Range: $1'],
  equals: ['Soit environ', 'Das entspricht etwa', 'Roughly'],
  carKm: ['$1 km en voiture', '$1 km mit dem Auto', '$1 km by car'],
  carM: ['$1 m en voiture', '$1 m mit dem Auto', '$1 m by car'],
  charges: ['$1 recharges de smartphone', '$1 Smartphone-Ladungen', '$1 smartphone charges'],
  last7: ['7 derniers jours', 'Letzte 7 Tage', 'Last 7 days'],
  byService: ['Par service', 'Nach Dienst', 'By service'],
  empty: [
    "Aucune réponse d'IA comptée pour cette période. Posez une question à ChatGPT, Claude, Gemini, Le Chat, Perplexity ou Copilot, puis revenez ici.",
    'Für diesen Zeitraum wurde keine KI-Antwort gezählt. Stellen Sie ChatGPT, Claude, Gemini, Le Chat, Perplexity oder Copilot eine Frage und schauen Sie dann wieder hier.',
    'No AI answer counted for this period. Ask ChatGPT, Claude, Gemini, Le Chat, Perplexity or Copilot something, then come back here.',
  ],
  guessed: [
    '$1 réponses sans modèle affiché : modèle par défaut du service.',
    '$1 Antworten ohne angezeigtes Modell: Standardmodell des Dienstes.',
    '$1 answers without a displayed model: the service default model was used.',
  ],
  siteOn: ['Suivi actif sur $1', 'Erfassung aktiv auf $1', 'Tracking on $1'],
  siteOff: ['Suivi désactivé sur $1', 'Erfassung deaktiviert auf $1', 'Tracking off on $1'],
  pageDiag: [
    'Sur cette page : repérées $1, comptées $2',
    'Auf dieser Seite: erkannt $1, gezählt $2',
    'On this page: found $1, counted $2',
  ],
  recentTitle: ['Dernières réponses comptées', 'Zuletzt gezählte Antworten', 'Last counted answers'],
  noRecent: ["Aucune réponse comptée pour l'instant.", 'Noch keine Antwort gezählt.', 'No answer counted yet.'],
  wordsCount: ['$1 mots', '$1 Wörter', '$1 words'],
  modelUnknown: ['modèle inconnu', 'unbekanntes Modell', 'unknown model'],
  byDefault: ['par défaut', 'Standard', 'default'],
  showText: ['Voir le texte mesuré', 'Gemessenen Text anzeigen', 'Show the measured text'],
  excerptNote: [
    "Textes affichés pour vérifier ce qui a été mesuré. Ils restent dans cet onglet et ne sont jamais enregistrés.",
    'Texte zur Kontrolle der Messung. Sie bleiben in diesem Tab und werden nie gespeichert.',
    'Texts shown to check what was measured. They stay in this tab and are never stored.',
  ],
  disableHere: ['Désactiver ici', 'Hier deaktivieren', 'Turn off here'],
  enableHere: ['Réactiver ici', 'Hier aktivieren', 'Turn on here'],
  privacyShort: [
    "Estimation selon la méthode EcoLogits. Aucun texte n'est enregistré ni envoyé : seuls des compteurs restent dans votre navigateur.",
    'Schätzung nach der EcoLogits-Methode. Kein Text wird gespeichert oder gesendet: nur Zähler bleiben in Ihrem Browser.',
    'Estimate based on the EcoLogits method. No text is stored or sent: only counters stay in your browser.',
  ],
  method: ['Méthode', 'Methode', 'Method'],
  settings: ['Réglages', 'Einstellungen', 'Settings'],
  optionsTitle: ['Réglages de CarbWeb', 'CarbWeb-Einstellungen', 'CarbWeb settings'],
  servicesTitle: ['Services suivis', 'Erfasste Dienste', 'Tracked services'],
  servicesHelp: [
    "Décochez un service pour ne plus compter ses réponses. L'extension ne lit alors plus rien sur ce site.",
    'Deaktivieren Sie einen Dienst, damit seine Antworten nicht mehr gezählt werden. Die Erweiterung liest dann nichts mehr auf dieser Seite.',
    'Untick a service to stop counting its answers. The extension then reads nothing on that site.',
  ],
  sitesTitle: ['Sites désactivés', 'Deaktivierte Seiten', 'Turned-off sites'],
  sitesHelp: [
    'Domaines sur lesquels le suivi est coupé, sous-domaines compris (par exemple chatgpt.com).',
    'Domains, auf denen die Erfassung ausgeschaltet ist, inklusive Subdomains (zum Beispiel chatgpt.com).',
    'Domains where tracking is off, subdomains included (for example chatgpt.com).',
  ],
  sitePlaceholder: ['domaine.com', 'domain.ch', 'domain.com'],
  add: ['Ajouter', 'Hinzufügen', 'Add'],
  remove: ['Retirer', 'Entfernen', 'Remove'],
  noSites: ['Aucun site désactivé.', 'Keine deaktivierte Seite.', 'No site turned off.'],
  dataTitle: ['Vos données', 'Ihre Daten', 'Your data'],
  dataHelp: [
    "Sont conservés, dans ce navigateur seulement : le nombre de réponses, les tokens estimés, l'énergie et le CO₂ estimés, par jour et par service, ainsi que l'heure, le service et le modèle des 30 dernières réponses et le nombre de recherches faites sans réponse IA. Le détail par jour est gardé 400 jours. Jamais le texte de vos questions ni des réponses.",
    'Nur in diesem Browser gespeichert: Anzahl der Antworten, geschätzte Tokens, geschätzte Energie und CO₂, pro Tag und Dienst, sowie Uhrzeit, Dienst und Modell der letzten 30 Antworten und die Anzahl der Suchen ohne KI-Antwort. Die Tageswerte werden 400 Tage aufbewahrt. Nie der Text Ihrer Fragen oder der Antworten.',
    'Stored in this browser only: number of answers, estimated tokens, estimated energy and CO₂, per day and per service, plus the time, service and model of the last 30 answers and the number of searches made without an AI answer. Daily detail is kept for 400 days. Never the text of your questions or of the answers.',
  ],
  since: ['Statistiques depuis le $1.', 'Statistik seit dem $1.', 'Statistics since $1.'],
  reset: ['Effacer les statistiques', 'Statistik löschen', 'Clear statistics'],
  resetConfirm: ['Effacer toutes les statistiques ? Cette action est définitive.', 'Alle Statistiken löschen? Dies kann nicht rückgängig gemacht werden.', 'Clear all statistics? This cannot be undone.'],
  resetDone: ['Statistiques effacées.', 'Statistik gelöscht.', 'Statistics cleared.'],
  saved: ['Enregistré.', 'Gespeichert.', 'Saved.'],
  methodTitle: ['Méthode et limites', 'Methode und Grenzen', 'Method and limits'],
  methodText: [
    "Chaque réponse est mesurée en mots une fois sa génération terminée, convertie en tokens (1 token pour 0,75 mot), puis passée dans le modèle EcoLogits : énergie des GPU et du serveur, refroidissement du centre de données et part de fabrication du matériel. Le résultat est une fourchette, car les fournisseurs ne publient pas la taille de leurs modèles. Le raisonnement caché des modèles, les images et les fichiers ne sont pas comptés : l'estimation est donc plutôt basse.",
    'Jede Antwort wird nach Ende der Generierung in Wörtern gemessen, in Tokens umgerechnet (1 Token pro 0,75 Wort) und dann ins EcoLogits-Modell gegeben: Energie von GPUs und Server, Kühlung des Rechenzentrums und Anteil der Hardware-Herstellung. Das Ergebnis ist eine Spanne, da die Anbieter die Grösse ihrer Modelle nicht veröffentlichen. Verdecktes Denken der Modelle, Bilder und Dateien werden nicht gezählt: Die Schätzung ist daher eher tief.',
    'Each answer is measured in words once it has finished generating, converted to tokens (1 token per 0.75 word), then run through the EcoLogits model: GPU and server energy, data centre cooling and a share of hardware manufacturing. The result is a range, because providers do not publish the size of their models. Hidden model reasoning, images and files are not counted, so the estimate tends to be low.',
  ],
  contact: ['Contact : $1', 'Kontakt: $1', 'Contact: $1'],
  privacyLink: ['Politique de confidentialité', 'Datenschutzerklärung', 'Privacy policy'],
  tipTitle: ['Un conseil', 'Ein Tipp', 'A tip'],
  tipNext: ['Conseil suivant', 'Nächster Tipp', 'Next tip'],
  tipLighter: [
    'Votre dernière réponse ($1) a émis $2. Avec $3, elle en aurait émis $4, soit $5 fois moins. Pour une question simple, un modèle léger suffit.',
    'Ihre letzte Antwort ($1) verursachte $2. Mit $3 wären es $4 gewesen, also $5-mal weniger. Für eine einfache Frage reicht ein leichtes Modell.',
    'Your last answer ($1) emitted $2. With $3 it would have emitted $4, $5 times less. For a simple question, a light model is enough.',
  ],
  tipGoogle: [
    "Cette semaine, Google vous a servi $1 Aperçus IA que vous n'aviez pas demandés ($2 de CO₂). La recherche sans IA les supprime.",
    'Diese Woche hat Ihnen Google $1 KI-Übersichten angezeigt, um die Sie nicht gebeten hatten ($2 CO₂). Die Suche ohne KI entfernt sie.',
    "This week Google served you $1 AI Overviews you did not ask for ($2 of CO₂). Search without AI removes them.",
  ],
  tipShort: [
    'Vos réponses font en moyenne $1 mots. Demandez une réponse courte (« en trois phrases ») : l\'empreinte baisse avec la longueur.',
    'Ihre Antworten haben im Schnitt $1 Wörter. Bitten Sie um eine kurze Antwort („in drei Sätzen“): Der Fussabdruck sinkt mit der Länge.',
    'Your answers average $1 words. Ask for a short answer ("in three sentences"): the footprint shrinks with length.',
  ],
  tipSearch: [
    "Pour une information simple (horaire, adresse, définition), une recherche classique suffit et consomme bien moins qu'une réponse d'IA.",
    'Für eine einfache Information (Fahrplan, Adresse, Definition) reicht eine normale Suche, und sie verbraucht viel weniger als eine KI-Antwort.',
    'For simple information (a timetable, an address, a definition), a regular search is enough and uses far less than an AI answer.',
  ],
  tipRegenerate: [
    'Évitez de régénérer une réponse pour la reformuler : chaque nouvelle version est une réponse complète. Précisez plutôt votre demande.',
    'Lassen Sie eine Antwort nicht neu generieren, nur um sie umzuformulieren: Jede neue Version ist eine vollständige Antwort. Präzisieren Sie lieber Ihre Frage.',
    'Avoid regenerating an answer just to reword it: each new version is a full answer. Refine your request instead.',
  ],
  tipNoAi: [
    'Google ajoute un Aperçu IA à de nombreuses recherches, même quand vous ne le demandez pas. La recherche sans IA affiche les résultats sans lui.',
    'Google fügt vielen Suchen eine KI-Übersicht hinzu, auch wenn Sie nicht danach fragen. Die Suche ohne KI zeigt die Ergebnisse ohne sie.',
    'Google adds an AI Overview to many searches, even when you do not ask for one. Search without AI shows the results without it.',
  ],
  noAiTitle: ['Recherche sans IA', 'Suche ohne KI', 'Search without AI'],
  noAiOff: [
    'Ouvre vos recherches Google, Bing, DuckDuckGo et Brave dans leur version sans réponse IA.',
    'Öffnet Ihre Suchen bei Google, Bing, DuckDuckGo und Brave in der Version ohne KI-Antwort.',
    'Opens your Google, Bing, DuckDuckGo and Brave searches in their version without an AI answer.',
  ],
  noAiOn: ['Activée.', 'Aktiviert.', 'On.'],
  noAiCount: ['Activée : $1 recherches sans réponse IA.', 'Aktiviert: $1 Suchen ohne KI-Antwort.', 'On: $1 searches without an AI answer.'],
  noAiEnable: ['Activer', 'Aktivieren', 'Turn on'],
  noAiRedo: ['Refaire sans IA', 'Ohne KI wiederholen', 'Redo without AI'],
  noAiHelp: [
    "Vos recherches s'ouvrent dans la version sans IA que chaque moteur propose : vue « Web » de Google, « Web Mode » de Bing, noai.duckduckgo.com et Brave Search sans résumé. Pour revoir la réponse IA d'une recherche, revenez sur l'onglet « Tous » : l'extension ne rebascule pas cette recherche. Seul le nombre de recherches faites ainsi est conservé, jamais leur contenu.",
    'Ihre Suchen öffnen sich in der Version ohne KI, die jede Suchmaschine anbietet: Google-Ansicht „Web“, „Web Mode“ von Bing, noai.duckduckgo.com und Brave Search ohne Zusammenfassung. Um die KI-Antwort einer Suche wieder zu sehen, wechseln Sie zum Tab „Alle“: Die Erweiterung schaltet diese Suche nicht erneut um. Gespeichert wird nur die Anzahl dieser Suchen, nie ihr Inhalt.',
    'Your searches open in the AI-free version each engine offers: Google\'s "Web" view, Bing\'s "Web Mode", noai.duckduckgo.com and Brave Search without summary. To see the AI answer of a search again, go back to the "All" tab: the extension does not switch that search again. Only the number of such searches is kept, never their content.',
  ],
  reportButton: ['Voir mon bilan complet sur carbweb.ch', 'Meine vollständige Bilanz auf carbweb.ch', 'See my full report on carbweb.ch'],
  svc_google: ['Aperçu IA Google', 'Google KI-Übersicht', 'Google AI Overview'],
  unknownModel: ['modèle non affiché', 'Modell nicht angezeigt', 'model not shown'],
};

const langs = ['fr', 'de', 'en'];
langs.forEach((lang, i) => {
  const out = {};
  for (const [k, v] of Object.entries(M)) {
    const message = v[i];
    if (/[—–]/.test(message)) throw new Error(`tiret long dans ${k} (${lang})`);
    out[k] = { message };
    if (message.includes('$1')) out[k].placeholders = undefined;
  }
  mkdirSync(`_locales/${lang}`, { recursive: true });
  writeFileSync(`_locales/${lang}/messages.json`, JSON.stringify(out, null, 2) + '\n');
});
console.log('locales ok');
