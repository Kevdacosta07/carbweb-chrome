# Fiche Chrome Web Store (brouillon, rien n'est publié)

## Nom
CarbWeb : empreinte de vos IA

## Description courte (132 caractères max., reprise du manifest)
Estime le CO₂ des pages web que vous visitez et des réponses de vos assistants d'IA. Tout reste dans votre navigateur.

## Description détaillée

Combien de CO₂ émet chaque page web que vous ouvrez ? Et une réponse d'un assistant d'IA ? Combien sur une semaine ?

Pages web visitées (à activer d'un clic) : chaque page chargée est pesée, puis convertie en CO₂ avec le modèle Sustainable Web Design v4, le même calcul que carbweb.ch. La popup affiche la note A+ à F de la page ouverte, le total du jour, de la semaine ou depuis le début, et les sites les plus lourds. Les moteurs de recherche ne sont pas comptés.

Réponses d'IA : CarbWeb compte les réponses que vous recevez des principaux assistants d'IA en ligne, et de l'Aperçu IA de Google, et en estime l'empreinte, réponse par réponse. La liste des services pris en charge figure sur carbweb.ch/extension.

Pour chaque réponse, l'extension attend la fin de la génération, compte les mots, en déduit le nombre de tokens, puis estime l'énergie (Wh) et le CO₂ (g) avec la méthode ouverte EcoLogits, celle de l'outil « Votre IA » de carbweb.ch. Quand la page affiche le modèle utilisé, il est pris en compte.

Recherche sans IA : en un clic, vos recherches s'ouvrent dans la version sans réponse IA que votre moteur propose. Pour revoir la réponse IA d'une recherche, il suffit de revenir sur « Tous ».

Dans la popup :
- aujourd'hui, 7 derniers jours et total ;
- un conseil adapté à votre usage, par exemple l'empreinte de votre dernière réponse avec un modèle plus léger ;
- détail par service ;
- équivalences en kilomètres de voiture et en recharges de smartphone.

Vos données restent chez vous :
- pour les pages web, seuls le domaine, le nombre de pages et leur poids sont gardés, jamais l'adresse complète ni le contenu ;
- le texte de vos questions et des réponses n'est jamais enregistré ni envoyé ;
- seuls des compteurs (nombre de réponses, tokens, Wh, g CO₂, par jour et par service, nombre de recherches sans IA) et le journal des 30 dernières réponses (heure, service, modèle, sans texte) sont gardés dans votre navigateur ;
- la popup affiche le texte des réponses comptées dans l'onglet ouvert, pour vérifier la mesure : il reste dans l'onglet et n'est jamais enregistré ;
- l'extension ne fait aucune requête réseau.

Dans les réglages, vous pouvez choisir les services suivis, couper le suivi sur un site et effacer vos statistiques.

Les chiffres sont des estimations : les fournisseurs ne publient pas la taille de leurs modèles, et le raisonnement caché ou les images générées ne sont pas comptés. La méthode et ses limites sont décrites sur carbweb.ch.

## Catégorie
Outils (ou Mode de vie)

## Langues
Français (par défaut), allemand, anglais

## Visuels
- Icône 128 x 128 : `icons/icon-128.png`
- Capture 1280 x 800 : `store/screenshot-1280x800.png`
- Autres captures : `store/popup-today.png`, `store/options.png` (à placer sur un fond 1280 x 800 si le Store les refuse)

## Onglet « Pratiques de confidentialité »

**Objectif unique :** estimer l'empreinte carbone de la navigation de l'utilisateur, pages web visitées et réponses d'IA générative, et en tenir des statistiques locales.

**Justification de `storage` :** conserver dans le navigateur les compteurs agrégés (réponses, tokens, Wh, g CO₂ par jour et par service) et les réglages de l'utilisateur.

**Justification de `webRequest` et de l'accès optionnel à tous les sites (`<all_urls>`, demandé seulement quand l'utilisateur active la mesure des pages) :** pour peser chaque page chargée, l'extension lit la taille annoncée (en-tête `Content-Length`) des fichiers téléchargés dans l'onglet. Elle ne lit ni ne modifie le contenu des pages, ne bloque aucune requête et ne garde que le domaine, le nombre de pages et les octets. Désactiver la mesure rend l'accès à Chrome.

**Justification des accès aux sites (content scripts) :** l'extension doit lire, sur ces seuls sites, la longueur des réponses d'IA affichées pour estimer leur empreinte : chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, chat.mistral.ai, perplexity.ai, copilot.com, copilot.microsoft.com et les pages de résultats de Google (`/search`). Le texte n'est ni conservé ni transmis. Sur les pages de résultats de Google, Bing (`www.bing.com/search`), DuckDuckGo et Brave Search (`search.brave.com/search`), un script lit seulement l'adresse de la page pour l'ouvrir dans la version sans IA du moteur, si l'utilisateur a activé l'option « Recherche sans IA ».

**Code distant :** non. Tout le code est dans le paquet.

**Données collectées :** aucune. L'extension ne transmet aucune donnée (à cocher : aucune catégorie). Elle lit le contenu de pages web (« Contenu de sites web ») seulement en local, pour compter des mots, sans le stocker ni l'envoyer. Si la mesure des pages est activée, les domaines visités, avec un nombre de pages et d'octets, sont gardés dans le navigateur seulement ; rien n'est envoyé.

**Certifications :**
- les données ne sont pas vendues à des tiers ;
- elles ne sont pas utilisées ni transférées à des fins sans rapport avec l'objectif unique ;
- elles ne servent pas à évaluer la solvabilité ni à accorder des prêts.

**Politique de confidentialité :** https://carbweb.ch/confidentialite. Elle doit mentionner l'extension avant la soumission : un paragraphe est proposé dans le README.

**Contact :** info@carbweb.ch
