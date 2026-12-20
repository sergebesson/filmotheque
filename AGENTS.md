# Développement de Filmothèque

- Lire et appliquer aussi les consignes du fichier `../AGENTS.md`.
- Les commandes d’installation, de démarrage et de vérification sont dans le [README](README.md). Les choix techniques, invariants et limites acceptées sont dans [Architecture et décisions techniques](docs/architecture.md).
- La modernisation est close ; ses documents archivés servent de références historiques, pas de liste de travaux à démarrer. La correction de concurrence des listes (COR-01) a été abandonnée : ne pas la réintroduire sans nouvelle demande explicite.
- Pour les tests, utiliser le serveur de fixtures et ses données temporaires sur 4173, jamais les données habituelles de l’application sur 8080. `npm test` reconstruit le même `www/dist` que l’application normale.
- Pour les prochaines mises à jour de dépendances, déclarer par défaut une plage avec `^` dans le `package.json` (par exemple `^5.3.0`) plutôt qu’une version exacte. Mettre à jour le `package-lock.json` correspondant avec la version exacte vérifiée.

## Architecture du client (`www`)

Respecter la séparation par responsabilité technique lors de tout ajout ou modification.

- `modules/` regroupe les composants Vue 3 en Options API, l’affichage et les interactions. Utiliser les stores pour l’état partagé et appeler directement les services pour les besoins locaux. Placer les composants et utilitaires d’interface communs dans `modules/common/`.
- `stores/` regroupe l’état réactif dans `state` et les actions qui le modifient. Les consommateurs lisent `state` et passent par les actions pour toute écriture. Un store peut utiliser d’autres stores et des services. Il ne dépend pas des modules graphiques. Conserver les stores singletons et les deux instances indépendantes créées à chaque ouverture des statistiques.
- `services/` regroupe les opérations par domaine. Plusieurs stores ou composants peuvent partager un service. Les services définissent les chemins des ressources et les méthodes HTTP, sans dépendre de Vue, des composants ou des stores.
- `common/` contient les utilitaires techniques transverses, dont le transport HTTP. Ne pas placer de store ou de service sous `modules/`.

## Accès à l’API du client

- Seul `www/common/call-api-backend.js` définit le préfixe `/api` et exécute les requêtes `fetch`. Les composants et les stores passent par les services pour accéder à l’API.
- Dans les services, utiliser `callApiBackend()` pour les requêtes et `getApiUrl()` pour les URL ouvertes par le navigateur (avatars, streaming, téléchargements, export JSON, documentation). Fournir des chemins relatifs comme `movies` ou `users/me`.
- Conserver les noms d’utilisateur bruts dans les données et encoder leur segment d’URL avec `encodeURIComponent`.
- Charger `/configuration` via `callApiBackend()` avec son chemin absolu. La déconnexion HTTP Basic reste hors API.

## Nommage et typage du client

- Utiliser le kebab-case pour les noms de fichiers et de répertoires, avec les suffixes correspondant à leur rôle.
- Pour une classe abstraite, préfixer le nom du fichier par `abstract-` et le nom de la classe par `Abstract`. Conserver le suffixe du rôle et annoter la classe avec `@abstract` en JSDoc.

| Rôle | Exemple de fichier | Exemple de nom JavaScript |
| --- | --- | --- |
| Composant Vue | `movie-detail.vue` | `MovieDetail` |
| Store | `movie-list.store.js` | `movieListStore` |
| Classe abstraite de store | `abstract-list.store.js` | `AbstractListStore` |
| Fabrique de stores | `statistics-list.store.js` | `createStatisticsListStore()` |
| Service | `movie.service.js` | `movieService` |
| Utilitaire | `call-api-backend.js` | `callApiBackend()` |

- Commencer chaque fichier JavaScript de `www/common/`, `www/services/` et `www/stores/` par `// @ts-check`. Utiliser JSDoc pour préciser les types que TypeScript ne peut pas déduire et réutiliser les types des services dans les stores.
- Dans `www/common/`, `www/services/` et `www/stores/`, déclarer les types d’objets JSDoc avec la syntaxe `@typedef {{ ... }} NomDuType`. Éviter `@typedef {object}` suivi de `@property`. Garder les types simples sur une ligne (par exemple `/** @typedef {{downloads: number, viewings: number}} Counters */`). Pour les types complexes, écrire une propriété par ligne avec une virgule finale. Marquer les propriétés facultatives avec `?` (par exemple `search?: string`).
- Le transport expose les données reçues en `unknown`. Décrire les réponses attendues dans les services d’après les schémas OpenAPI du serveur. Ces annotations ne valident pas le JSON à l’exécution.
- Après modification de ces fichiers, lancer `npm run typecheck:client` depuis la racine du dépôt. Cette commande couvre les trois répertoires ainsi que la recherche.
