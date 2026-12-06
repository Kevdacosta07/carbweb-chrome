# CarbWeb pour Chrome

Extension Chrome (Manifest V3) qui estime le CO₂ des pages web que vous visitez et l'énergie et le CO₂ des réponses d'IA générative que vous recevez. Elle en tient des statistiques locales : aujourd'hui, 7 jours, total, détail par site et par service.

## Pages web visitées

Option désactivée par défaut, activée depuis la popup (« Activer la mesure des pages ») ou les réglages. L'activation demande l'accès à tous les sites (`optional_host_permissions: <all_urls>`) ; la désactivation dans les réglages le rend à Chrome. Sans cet accès, Chrome n'envoie aucun événement réseau à l'extension.

1. **Une page = un chargement complet dans un onglet.** Elle commence à la requête `main_frame` de l'onglet (`webRequest.onBeforeRequest`) et dure jusqu'au chargement suivant. Les redirections d'une même navigation restent une seule page. Les changements d'adresse sans rechargement (applications d'une seule page) s'ajoutent à la page en cours.
2. **Poids.** Pour chaque fichier reçu dans l'onglet (`webRequest.onCompleted`), l'extension ajoute la taille annoncée par le serveur (`Content-Length`), comme [Carbonalyser](https://github.com/carbonalyser/Carbonalyser) de The Shift Project. Un fichier servi par le cache du navigateur compte zéro : une page déjà visitée pèse donc moins, comme dans la réalité. Un fichier envoyé par morceaux, sans taille annoncée, n'est pas compté ; la popup indique combien de fichiers sont dans ce cas pour la page ouverte.
3. **CO₂ et note.** [src/pages.js](src/pages.js) applique le modèle Sustainable Web Design v4 de carbweb.ch (CO2.js) : 0,300 kWh par Go x 494 g CO₂/kWh, soit 0,1482 g par Mo, et les mêmes seuils de note A+ à F. L'hébergement vert n'est pas vérifié (il faudrait une requête réseau) : un site hébergé en vert obtient sur carbweb.ch un chiffre jusqu'à 18 % plus bas. `npm test` compare le calcul à CO2.js.
4. **Exclus.** Les moteurs de recherche (Google, Bing, DuckDuckGo, Brave Search, Yahoo, Ecosia, Qwant, Startpage, Yandex, Baidu, Lilo, Swisscows, Mojeek, AOL) : seule l'arrivée sur un site compte. Pour Google, seul le domaine de recherche (`www.google.*`) est exclu : Maps, Gmail ou Docs ont leur propre sous-domaine et sont comptés. Sont aussi exclus les pages du navigateur, les sites de la liste « Sites désactivés » et les requêtes hors onglet (service workers des sites).
5. **Stockage.** `chrome.storage.local`, clé `web` : par jour, nombre de pages et octets, avec le détail par domaine (`{ domaine: [pages, octets] }`) gardé 31 jours ; total depuis le début, avec les 300 domaines les plus lourds. Jamais l'adresse complète ni le contenu des pages. La page en cours de chaque onglet (domaine, octets, fichiers) est dans `chrome.storage.session`, effacée à la fermeture du navigateur.

Services suivis :

| Service | Adresses | Modèle retenu si la page ne l'affiche pas |
|---|---|---|
| ChatGPT | chatgpt.com, chat.openai.com | GPT-6.2 Sol |
| Claude | claude.ai | Claude Sonnet 5.5 |
| Gemini | gemini.google.com | Gemini Flash |
| Le Chat | chat.mistral.ai | Mistral Large 4 |
| Perplexity | perplexity.ai | modèle inconnu (fourchette large) |
| Copilot | copilot.com, copilot.microsoft.com | GPT-6.2 Sol |
| Aperçu IA Google | www.google.ch, .com, .fr, .de, etc. (page `/search`) | Gemini Flash |

## Méthode

1. **Repérer une réponse.** Le content script observe la page (`MutationObserver`) et y cherche les réponses de l'IA avec les sélecteurs de [src/services.js](src/services.js).
2. **Attendre la fin du streaming.** Une réponse est terminée quand l'indicateur de génération du service a disparu (bouton Stop, `data-is-streaming="true"`, etc.) et que son nombre de mots n'a pas bougé depuis 1,5 s. Si un service n'a pas d'indicateur, comme l'Aperçu IA de Google, on attend 3 s de texte stable.
3. **Ne compter que les nouvelles réponses.** Une réponse n'est comptée que dans deux cas : elle apparaît dans la minute qui suit un envoi (touche Entrée dans le champ de saisie ou clic sur le bouton d'envoi), ou elle apparaît ou grandit pendant une génération en cours. L'historique d'une conversation rouverte n'est donc pas recompté. Une réponse que le site réaffiche (même identifiant ou même texte) ne l'est pas non plus. Si une réponse comptée s'allonge ensuite, seule la différence est ajoutée.
4. **Convertir en tokens.** Mots comptés, plus un par idéogramme (chinois, japonais, coréen), divisés par 0,75 (1 token ≈ 0,75 mot).
5. **Estimer l'empreinte.** [src/footprint.js](src/footprint.js) applique la méthode [EcoLogits](https://ecologits.ai) déjà utilisée dans l'onglet « Votre IA » de carbweb.ch (copie de `CarbWeb/utils/aiFootprint.ts`). Le calcul couvre l'énergie des GPU et du serveur, le PUE du centre de données, l'intensité carbone de l'électricité du pays du fournisseur et une part de la fabrication du matériel. Il donne une fourchette basse et haute, car les fournisseurs ne publient pas la taille de leurs modèles. La popup affiche le milieu de cette fourchette, puis la fourchette en dessous.
6. **Reconnaître le modèle.** Quand la page affiche le modèle, il est reconnu : attribut `data-message-model-slug` de ChatGPT, sélecteur de modèle de Claude et de Gemini. La correspondance avec les modèles connus est faite par les motifs `MODEL_PATTERNS` de `services.js`. Sinon, le modèle par défaut du service s'applique, et la popup indique combien de réponses sont dans ce cas.
7. **Équivalences.** Mêmes facteurs que CarbWeb : 193 g CO₂ par km en voiture (ADEME) et 8,22 g par recharge de smartphone.

Le modèle « inconnu » est propre à l'extension. Il va de 10 à 200 milliards de paramètres actifs (100 à 1200 au total), avec le PUE le plus bas et le plus haut des fournisseurs connus et l'électricité des États-Unis.

## Recherche sans IA

Option de la popup et des réglages, désactivée par défaut. Quand elle est active, une recherche est rouverte, avant son affichage, dans la version sans IA que le moteur propose lui-même. Le script [src/noai.js](src/noai.js) est injecté au tout début du chargement des pages de résultats. Relevé sur les vrais sites le 4 décembre 2026 :

| Moteur | Version sans IA | Vérifié |
|---|---|---|
| Google | vue « Web », paramètre `udm=14` | plus d'Aperçu IA, 10 résultats classiques |
| Bing | « Web Mode », paramètre `webscp=1` | plus de réponse Copilot en tête |
| DuckDuckGo | `noai.duckduckgo.com` (même adresse, autre sous-domaine) | plus de Search Assist ni de Duck.ai |
| Brave Search | paramètre `summary=0` | plus de résumé IA |
| Ecosia | rien à faire | pas de réponse IA affichée par défaut |

- Les autres onglets (images, actualités, mode IA de Google, Duck.ai) ne sont pas touchés.
- Si l'utilisateur revient sur « Tous » pour voir la réponse IA, l'extension ne rebascule pas cette même recherche (elle retient la dernière recherche basculée dans le `sessionStorage` de l'onglet).
- Sur une page Google qui affiche un Aperçu IA, la popup propose aussi « Refaire sans IA ».
- Seul le nombre de recherches ainsi basculées est conservé (`stats.avoided`), jamais leur contenu. La popup affiche un nombre de recherches, pas des grammes évités, car toutes n'auraient pas eu de réponse IA.
- Sur Bing, DuckDuckGo et Brave, l'extension ne lit rien de la page : seul `noai.js` y est injecté, pas le compteur de réponses.

## Conseils

La popup affiche un conseil de réduction, calculé par [src/tips.js](src/tips.js) à partir des compteurs et du journal (sans texte), du plus personnel au plus général :

1. **Modèle plus léger** : pour la dernière réponse de la semaine d'un grand modèle (Claude Opus ou Sonnet, GPT-6.2 Sol, Gemini Pro, Mistral Large), l'empreinte de la même réponse avec le petit modèle du même fournisseur, si l'écart dépasse 1,5 fois.
2. **Aperçus IA de Google** reçus dans la semaine, avec un bouton pour activer la recherche sans IA.
3. **Réponses longues** : si les réponses de la semaine dépassent 400 mots en moyenne, inviter à demander plus court.
4. **Conseils généraux** : recherche classique pour une information simple, éviter de régénérer une réponse.

## Bilan sur carbweb.ch

Le bouton « Voir mon bilan complet sur carbweb.ch » de la popup ([src/export.js](src/export.js)) ouvre `https://carbweb.ch/extension` (ou `/de/extension`, `/en/extension`) avec les statistiques dans le fragment de l'adresse : `#b1.` suivi du JSON compressé (deflate-raw) en base64url. Le navigateur n'envoie jamais le fragment au serveur : la page de CarbWeb (`app/[lang]/extension`, `utils/extensionReport.ts`) le décode dans le navigateur, puis le retire de l'adresse et le garde dans le `sessionStorage` de l'onglet. Le fragment contient les compteurs par service, le détail des 365 derniers jours, le journal des dernières réponses (sans texte) et le nombre de recherches sans IA. Si la mesure des pages est activée, il contient aussi les pages et octets par jour et les 100 sites les plus lourds depuis le début (domaine, pages, octets, jamais l'adresse complète) : la page du bilan les affiche dans « Sites consultés », avec le CO₂ et la note de chaque site. Environ 6 Ko pour 45 jours d'usage, quelques Ko de plus avec les sites.

## Confidentialité

- Le texte des questions et des réponses n'est **jamais enregistré ni transmis**. Il est lu dans la page, seulement pour compter les mots. Une empreinte numérique (hash) sert à éviter les doublons : elle reste en mémoire le temps de la page et n'est jamais stockée.
- `chrome.storage.local` ne contient que des compteurs par jour et par service : nombre de réponses, tokens estimés, Wh et g CO₂ (bas et haut), nombre de réponses au modèle supposé. S'y ajoutent les réglages (services suivis, sites désactivés) un journal des 30 dernières réponses comptées (heure, service, modèle, tokens, Wh et g CO₂), sans texte, et le nombre de recherches rouvertes sans IA, par jour.
- **Aperçu dans la popup.** Pour vérifier ce qui a été mesuré, la popup affiche, pour l'onglet ouvert, les dernières réponses comptées avec un extrait (début et fin) et, en dépliant « Voir le texte mesuré », le texte exact qui a été compté (pour l'Aperçu IA de Google, la réponse affichée par Google). Ce texte est gardé dans la mémoire de l'onglet, au plus 10 réponses de 20 000 caractères, et n'est transmis qu'à la popup quand elle le demande. Il n'est jamais enregistré et disparaît quand on ferme ou recharge l'onglet.
- Le détail par jour est gardé 400 jours. Le total est conservé jusqu'à ce que l'utilisateur efface ses statistiques dans les réglages.
- **Aucune requête réseau.** La CSP des pages de l'extension contient `connect-src 'none'`, et le service worker ne fait aucun appel. Permissions : `storage`, et `webRequest` pour observer la taille des fichiers téléchargés (sans bloquer ni modifier aucune requête). L'accès à tous les sites n'est demandé que si l'utilisateur active la mesure des pages. Les content scripts ne sont injectés que sur les adresses des services suivis.
- **Pages web.** Seuls le domaine, le nombre de pages et les octets sont enregistrés (voir plus haut).
- Le service worker n'accepte des comptes que des content scripts de l'extension (`sender.id`), pas d'une page web.

### Paragraphe proposé pour carbweb.ch/confidentialite

> **Extension Chrome CarbWeb.** L'extension estime l'empreinte des réponses d'IA générative affichées sur ChatGPT, Claude, Gemini, Le Chat, Perplexity, Copilot et dans l'Aperçu IA de Google. Elle lit le texte de ces réponses dans votre navigateur uniquement pour en compter les mots ; ce texte n'est ni enregistré, ni transmis. Elle conserve dans le stockage local de votre navigateur des compteurs anonymes (nombre de réponses, tokens, énergie et CO₂ estimés, par jour et par service) et vos réglages. Aucune donnée n'est envoyée à CarbWeb ni à un tiers. Vous pouvez effacer ces statistiques depuis les réglages de l'extension, ou désinstaller l'extension pour tout supprimer. Contact : info@carbweb.ch.

## Limites

- **Sélecteurs.** Les services changent leur interface sans prévenir. Les sélecteurs de `services.js` sont testés sur des pages qui imitent chaque service, et ont été vérifiés sur les vrais sites le 3 décembre 2026 pour ChatGPT, Claude, Gemini, Perplexity et l'Aperçu IA de Google. Le Chat et Copilot demandent un compte et n'ont pas encore été vérifiés : il faut le faire à la main (voir plus bas).
- **Partie visible seulement.** Le raisonnement caché des modèles « thinking », les recherches web, les images, l'audio et les fichiers générés ne sont pas comptés. Le contexte envoyé (la question et l'historique) ne l'est pas non plus, conformément à EcoLogits, qui ne compte que les tokens générés. L'estimation est donc plutôt basse.
- **Mots et tokens.** Le ratio de 0,75 mot par token est une moyenne pour l'anglais. Le français et l'allemand en consomment un peu plus, et le code beaucoup plus.
- **Réponses très courtes.** Une réponse affichée d'un coup, plus d'une minute après l'envoi et sans indicateur de génération, n'est pas comptée.
- **Aperçu IA de Google.** Google ne pose pas d'attribut stable sur ce bloc. L'extension le repère par son titre visible (« Aperçu IA », « AI Overview », « Übersicht mit KI », etc.), puis remonte jusqu'au bloc qui le contient, en s'arrêtant avant les résultats classiques. Elle ne mesure ensuite que la colonne du texte généré (voir les relevés plus bas). Si Google sert un aperçu en cache, il est quand même compté. Le mode IA de Google (`udm=50`) n'est pas suivi.
- **Modèles.** Les tailles des modèles fermés sont les estimations d'EcoLogits. Perplexity et Copilot n'affichent pas toujours le modèle utilisé.

## Mettre à jour un service

Tout se trouve dans [src/services.js](src/services.js) : `response` (une réponse), `text` (la partie qui contient le texte), `exclude` (éléments à retirer du texte), `streaming` (présent seulement pendant la génération), `modelAttr` ou `modelLabel` (modèle affiché), `defaultModel`. Pour ajouter un domaine, il faut aussi l'ajouter dans `content_scripts.matches` de `manifest.json`.

Pour vérifier un service à la main :

1. Charger l'extension : `chrome://extensions`, activer le mode développeur, puis « Charger l'extension non empaquetée » et choisir ce dossier.
2. Poser une question sur le service, attendre la fin de la réponse, puis ouvrir la popup. La ligne « Sur cette page : repérées N, comptées M » montre si les sélecteurs trouvent les réponses, et l'extrait en dessous montre quel texte a été mesuré.
3. Si N vaut 0, inspecter le DOM d'une réponse et ajuster `response`. Si M reste à 0 alors que N est bon, c'est en général le sélecteur `streaming` qui reste vrai après la fin de la réponse. Si l'extrait contient autre chose que la réponse (boutons, sources), ajuster `text`.

Relevés sur les vrais sites :
- **ChatGPT, 3 décembre 2026.** ChatGPT sert plusieurs interfaces selon les comptes. Les deux premières sont reconnues, l'ancienne est gardée en secours :
  - **interface « app shell »** (compte connecté) : la réponse est dans `[data-chatgpt-assistant-response]`, son texte dans `[data-markdown-text-style="assistant-message"]`, et le bouton Stop s'appelle « Arrêter », sans `data-testid`. Le sélecteur de modèle affiche par exemple « 6 Pro ». Avec ce modèle, la réponse apparaît d'un bloc après la réflexion, qui peut dépasser une minute ;
  - **interface « octane »** (sans compte) : la réponse est dans `li[data-message-role="assistant"]`, son texte dans `[data-assistant-markdown-root]`. L'élément porte `data-message-streaming` pendant la génération, et son `id` passe de `pending-...` à l'identifiant définitif. Le bouton Stop s'appelle « Arrêter la génération » ;
  - **ancienne interface** : `[data-message-author-role="assistant"]` et `.markdown`.
- **Gemini, 3 décembre 2026.** Réponse dans `model-response`, texte dans `message-content`. Pendant la réflexion, le bouton s'appelle « Interrompre la réponse » ; pendant l'écriture, le texte porte `aria-busy="true"`. Le sélecteur de mode affiche un nom de mode (par exemple « Hydrogen »), qui ne dit pas toujours le modèle : Gemini Flash s'applique alors.
- **Perplexity, 3 décembre 2026.** Réponse dans `.prose`, bouton « Arrêter la réponse (Échap) » pendant la génération. Les pastilles de sources (« learn.microsoft +1 ») sont comptées avec la réponse, deux ou trois mots chacune.
- **Aperçu IA de Google, 3 décembre 2026.** Le texte généré est dans `[data-container-id="main-col"]`, sous `[data-subtree="aimc"]`. Le panneau des sources (`rhs-col`), le titre caché « Le Mode IA a répondu : » (`data-ignore-copy`), les pastilles de sources (`data-icl-uuid`, `data-amic`) et les marqueurs pour lecteurs d'écran (`data-skip-highlighting`) sont retirés : sur une réponse relevée, 248 mots mesurés au lieu de 409. Google pose `data-complete="false"` pendant la génération, ce qui sert d'indicateur de fin.
- **Copilot.** `copilot.microsoft.com` redirige maintenant vers `copilot.com`, ajouté au manifest. Les sélecteurs de réponse restent à vérifier avec un compte.
- **Le Chat.** chat.mistral.ai demande un compte et l'acceptation des conditions : sélecteurs non vérifiés.
- **Lecture du texte.** Le texte est lu avec `innerText`, qui garde les retours à la ligne entre paragraphes. `textContent` collerait « fin.Début » en un seul mot. Le champ `exclude` d'un service retire du texte les éléments qui ne sont pas générés par l'IA.

## Développement

Pas d'étape de build : les fichiers de `src/` sont chargés tels quels.

```bash
npm install                 # playwright-core, pour les tests dans Chrome
npm test                    # calcul identique à CarbWeb, mots, modèles, détection
npm run e2e                 # 17 scénarios dans Google Chrome (pages imitant chaque service)
npm run e2e:pages           # 7 scénarios de mesure des pages web (serveur local, tailles connues)
npm run screens             # idem, et met à jour store/*.png
npm run locales             # régénère _locales/*/messages.json depuis scripts/locales.mjs
npm run icons               # régénère les PNG depuis icons/icon.svg
npm run zip                 # dist/carbweb-chrome-<version>.zip pour le Chrome Web Store
```

- **Textes.** Le français est la langue source. Tous les textes sont dans `scripts/locales.mjs`, avec l'allemand et l'anglais. Le script refuse les tirets longs.
- **Chrome.** Depuis la version 137, Chrome ignore `--load-extension`. Les tests chargent donc l'extension par le protocole DevTools (`Extensions.loadUnpacked`, avec `--enable-unsafe-extension-debugging`).
- **Calcul.** `npm test` compare `src/footprint.js` à `../CarbWeb/utils/aiFootprint.ts`, modèle par modèle. Si CarbWeb change de modèles ou de facteurs, le test échoue tant que `footprint.js` n'est pas mis à jour.

## Publication

Le zip de `dist/` et les textes de [store/listing.md](store/listing.md) sont prêts pour le Chrome Web Store. Rien n'est publié.

Licence : MPL 2.0, comme EcoLogits.
