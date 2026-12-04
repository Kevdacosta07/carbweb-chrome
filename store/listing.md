# Fiche Chrome Web Store (brouillon, rien n'est publié)

## Nom
CarbWeb : empreinte de vos IA

## Description courte (132 caractères max., reprise du manifest)
Estime l'énergie et le CO₂ des réponses d'IA que vous recevez (ChatGPT, Claude, Gemini, Le Chat...). Tout reste dans votre navigateur.

## Description détaillée

Combien d'énergie consomme une réponse de ChatGPT ? Combien de CO₂ représentent vos conversations avec une IA sur une semaine ?

CarbWeb compte les réponses d'IA générative que vous recevez et en estime l'empreinte, réponse par réponse :
- ChatGPT, Claude, Gemini, Le Chat de Mistral, Perplexity, Copilot ;
- l'Aperçu IA des résultats de recherche Google.

Pour chaque réponse, l'extension attend la fin de la génération, compte les mots, en déduit le nombre de tokens, puis estime l'énergie (Wh) et le CO₂ (g) avec la méthode ouverte EcoLogits, celle de l'outil « Votre IA » de carbweb.ch. Quand la page affiche le modèle utilisé, il est pris en compte.

Recherche sans IA : en un clic, vos recherches Google, Bing, DuckDuckGo et Brave s'ouvrent dans la version sans réponse IA que chaque moteur propose. Pour revoir la réponse IA d'une recherche, il suffit de revenir sur « Tous ».

Dans la popup :
- aujourd'hui, 7 derniers jours et total ;
- un conseil adapté à votre usage, par exemple l'empreinte de votre dernière réponse avec un modèle plus léger ;
- détail par service ;
- équivalences en kilomètres de voiture et en recharges de smartphone.

Vos données restent chez vous :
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

**Objectif unique :** estimer l'empreinte énergétique et carbone des réponses d'IA générative affichées dans le navigateur, et en tenir des statistiques locales.

**Justification de `storage` :** conserver dans le navigateur les compteurs agrégés (réponses, tokens, Wh, g CO₂ par jour et par service) et les réglages de l'utilisateur.

**Justification des accès aux sites (content scripts) :** l'extension doit lire, sur ces seuls sites, la longueur des réponses d'IA affichées pour estimer leur empreinte : chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, chat.mistral.ai, perplexity.ai, copilot.com, copilot.microsoft.com et les pages de résultats de Google (`/search`). Le texte n'est ni conservé ni transmis. Sur les pages de résultats de Google, Bing (`www.bing.com/search`), DuckDuckGo et Brave Search (`search.brave.com/search`), un script lit seulement l'adresse de la page pour l'ouvrir dans la version sans IA du moteur, si l'utilisateur a activé l'option « Recherche sans IA ».

**Code distant :** non. Tout le code est dans le paquet.

**Données collectées :** aucune. L'extension ne transmet aucune donnée (à cocher : aucune catégorie). Elle lit le contenu de pages web (« Contenu de sites web ») seulement en local, pour compter des mots, sans le stocker ni l'envoyer.

**Certifications :**
- les données ne sont pas vendues à des tiers ;
- elles ne sont pas utilisées ni transférées à des fins sans rapport avec l'objectif unique ;
- elles ne servent pas à évaluer la solvabilité ni à accorder des prêts.

**Politique de confidentialité :** https://carbweb.ch/confidentialite. Elle doit mentionner l'extension avant la soumission : un paragraphe est proposé dans le README.

**Contact :** info@carbweb.ch
