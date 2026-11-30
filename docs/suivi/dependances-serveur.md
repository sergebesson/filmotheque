# Mettre à jour les dépendances à la racine de Filmothèque

**Statut : terminé sur `dev` le 29 novembre 2026.** Les trois lots et la validation finale sous Node 24 sont passés. Le périmètre couvre le manifeste et le verrou à la racine. Le [ticket des dépendances de `www`](dependances-www.md) et la [modernisation serveur](modernisation-serveur.md) sont terminés.

## Inventaire

Le relevé `npm outdated` du 29 novembre 2026 a été confirmé auprès du registre npm.

| Paquet | Plage déclarée | Version verrouillée | Wanted | Latest |
| --- | --- | --- | --- | --- |
| `@types/lodash` | `^4.17.27` | 4.17.27 | 4.17.28 | 4.17.28 |
| `eslint` | `10.15.0` | 10.15.0 | 10.15.0 | 10.16.0 |
| `js-yaml` | `^4.3.2` | 4.3.2 | 4.3.2 | 5.5.0 |
| `typescript` | `^6.0.3` | 6.0.3 | 6.0.3 | 7.0.2 |

## Lots de qualification

- [x] **Outillage courant.** Passer `@types/lodash` à `^4.17.28` et ESLint à `^10.16.0`. Examiner les changements du verrou, puis lancer `npm run lint` et `npm run typecheck:server` sous Node 24.
- [x] **`js-yaml` 5.** Qualifier la compatibilité de l’import ESM `load` utilisé par le service OpenAPI. Vérifier l’assemblage de la spécification, le chargement des routes, les contrats HTTP et la documentation `/api` avec les fixtures. Vérifier dans l’arbre actuel la copie transitive via `require-yml` signalée par le [suivi historique](modernisation-serveur.md#lot-4--mettre-à-jour-les-dépendances-serveur).
- [x] **TypeScript 7 côté serveur.** Évaluer séparément le passage à 7.0.2 pour `npm run typecheck:server`, qui utilise `tsc` à la racine. Vérifier la prise en charge de la configuration et des contrôles JavaScript/JSDoc du projet ainsi que les contraintes des dépendances. Conserver TypeScript 6 côté client pour le contrôle qui passe par `vue-tsc`.
- [x] **Validation sous Node 24.** Contrôler les versions installées et les différences transitives du verrou. Exécuter `npm run lint`, `npm run typecheck:server`, `npm run typecheck:search` et `npm test` avec les fixtures du port 4173. Consigner les versions retenues et les écarts observés.

## Bilan du lot d’outillage courant

Le 29 novembre 2026, `npm ls` confirme les versions installées et verrouillées à la racine, `@types/lodash` **4.17.28** et ESLint **10.16.0**, déclarées avec les plages `^4.17.28` et `^10.16.0`.

ESLint demande désormais `@eslint/config-array` `^0.23.7`. Le verrou fait passer ce paquet de **0.23.6** à **0.23.7**. Dans son sous-arbre, `minimatch` passe de **11.0.8** à **11.0.9** et `brace-expansion` de **5.0.13** à **5.1.0**. Le diff du verrou confirme que les mises à jour transitives se limitent à ces trois entrées.

Sous Node **24.19.0** et npm **11.17.0**, `npm run lint` (serveur et client) et `npm run typecheck:server` réussissent sans diagnostic. `js-yaml` reste verrouillé en **4.3.2** (`^4.3.2`) et TypeScript en **6.0.3** (`^6.0.3`). Les deux fichiers de dépendances de `www` restent identiques.

## Bilan du lot `js-yaml` 5

Le 29 novembre 2026, `js-yaml` **5.5.0** est installé et verrouillé à la racine, avec la plage `^5.5.0`. Sous Node **24.19.0** et npm **11.17.0**, l’import ESM nommé `load` fonctionne avec l’option `filename` sans adaptation du service. La spécification OpenAPI 3.0.0 assemblée et validée par `OpenapiService.getApiSpec()` est identique à celle produite sous 4.3.2, avec 11 chemins et les références résolues.

- Les **29 tests serveur** passent avec `npm run test:server`. Les contrôles HTTP emploient les fixtures temporaires sur **4173**. `npm run lint` et `npm run typecheck:server` passent aussi.
- Sur une fixture dédiée au port **4173**, les routes infos, films et profil répondent `200`. Un tri hors contrat renvoie `400`, une méthode absente `405` et une route inconnue `404`. Une réponse d’infos de fixture privée du champ obligatoire `version` est rejetée avec `500` par le validateur de réponses OpenAPI.
- Avec l’authentification de la fixture, `/api` redirige vers `/api/` et Swagger UI affiche dans Chromium les quatre groupes de la spécification, sans erreur JavaScript. La spécification servie est identique à celle de référence. L’accès anonyme à `/api` renvoie `401`.
- `npm ls js-yaml require-yml --all` et le verrou avant et après le lot confirment l’absence de `require-yml`, retiré lors de la migration ESM (`0c728b1`). La configuration YAML reste lue par `@sbesson/configuration-loader` avec sa copie de `js-yaml` **3.15.2**.
- `swagger-parser` et `express-openapi-validator` conservent chacun une copie de `js-yaml` **4.3.2** et d’`argparse` **2.0.1** dans leurs sous-arbres. `eslint-plugin-n` partage désormais `js-yaml` **5.5.0** à la racine, et `markdown-it` partage `argparse` **3.0.4** à la racine avec `js-yaml` 5. Ces changements de placement constituent l’ensemble du diff transitif du lot. Les fichiers de dépendances de `www` sont identiques.

## Bilan du lot TypeScript 7 côté serveur

Le 29 novembre 2026, TypeScript **7.0.2** est installé et verrouillé à la racine avec la plage `^7.0.2`. Sous Node **24.19.0** et npm **11.17.0**, `npm run typecheck:server` réussit sans diagnostic ni modification de `tsconfig.server.json` ou des sources. `--showConfig` confirme notamment `NodeNext`, `ES2024`, `strict`, `allowJs: true`, `checkJs: false` et `noEmit: true`. `--listFilesOnly` retrouve les mêmes **20 fichiers serveur** qu’en 6.0.3. Le contrôle des corps JavaScript reste ciblé sur `server/services/search.js`, qui porte `@ts-check`.

- Sur une copie temporaire de `search.js`, le compilateur signale deux erreurs `TS2322` quand un chemin de propriété Lodash reçoit un booléen et quand une propriété texte du résultat générique est affectée à un nombre. Les deux diagnostics disparaissent quand seul `@ts-check` est retiré de la copie.
- La contrainte `typescript >=5.0.0` d’`eslint-plugin-n` est satisfaite et `npm run lint` réussit. La configuration ESLint actuelle utilise le parseur JavaScript standard, sans services TypeScript ni option d’exclusion typée pour `n/no-sync`.
- Le verrou ajoute **20 paquets natifs optionnels** `@typescript/typescript-*`, tous en **7.0.2**. Le binaire Linux x64 est celui vérifié. Les autres entrées du verrou conservent leurs versions.
- `www` conserve TypeScript **6.0.3** et `vue-tsc` **3.3.14**. `npm run typecheck:search` réussit avec cette installation, et les fichiers de dépendances de `www` restent identiques.

## Validation finale sous Node 24

La validation du 29 novembre 2026 sur `dev` a utilisé Node **24.19.0**, npm **11.17.0** et Chromium **158.0.8127.88**. Les versions déclarées, verrouillées et installées à la racine correspondent à `@types/lodash` **4.17.28** (`^4.17.28`), ESLint **10.16.0** (`^10.16.0`), `js-yaml` **5.5.0** (`^5.5.0`) et TypeScript **7.0.2** (`^7.0.2`). `www` conserve TypeScript **6.0.3** avec `vue-tsc` **3.3.14**, et ses deux fichiers de dépendances restent identiques.

La lecture des fichiers installés a révélé cinq écarts à la racine que `npm ls` ne faisait pas apparaître. Ils concernaient `@types/lodash`, ESLint, `@eslint/config-array`, `minimatch` et `brace-expansion`. Après `npm ci --ignore-scripts` à la racine, les **358 paquets installés à la racine** et les **195 paquets installés dans `www`** correspondent à leurs verrous. Les quatre commandes ci-dessous ont été relancées après cette correction.

La comparaison avec le verrou avant les lots confirme les mises à jour d’`@eslint/config-array`, de son `minimatch` et de son `brace-expansion`, les nouveaux emplacements des copies de `js-yaml` et d’`argparse`, et les 20 entrées natives optionnelles de TypeScript 7. `require-yml` est absent et le binaire TypeScript Linux x64 installé est en **7.0.2**.

| Commande | Résultat |
| --- | --- |
| `npm run lint` | Réussi côté serveur et côté client |
| `npm run typecheck:server` | Réussi avec TypeScript 7.0.2 |
| `npm run typecheck:search` | Réussi avec TypeScript 6.0.3 dans `www` |
| `npm test` | Build réussi et **145 tests passés**. 29 serveur, 106 dans la suite client principale, 2 pour le catalogue vide et 8 pour le transfert de comptes. |

Les suites HTTP ont utilisé les fixtures temporaires du port **4173**. Les scénarios Playwright ont utilisé les profils bureau et mobile sous Chromium.
