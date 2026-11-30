# Mettre à jour les dépendances de `www`

**Statut : terminé sur `dev`.** Les lots Vue et Vite ainsi que la mise à jour de l’outillage client ont été validés sous Node 24. Ce ticket client est indépendant du [lot 4 serveur](modernisation-serveur.md#lot-4--mettre-à-jour-les-dépendances-serveur).

## Périmètre

| Paquet | Version verrouillée au départ | Version qualifiée | Plage actuelle |
| --- | --- | --- | --- |
| `vue` | 3.5.45 | 3.5.46 | `^3.5.46` |
| `vue-router` | 5.5.1 | 5.5.3 | `^5.5.3` |
| `vuetify` | 4.3.4 | 4.3.5 | `^4.3.5` |
| `vite` | 8.3.8 | 8.4.0 | `^8.4.0` |
| `@types/lodash` | 4.17.27 | 4.17.28 | `^4.17.28` |
| `eslint` | 10.15.0 | 10.16.0 | `^10.16.0` |

Les minimums déclarés dans `www/package.json` correspondent aux versions qualifiées du tableau. Le verrou client reprend ces plages et fixe les versions exactes.

**Hors périmètre : TypeScript 7.** Les plages déclarées sont `^6.0.3` pour TypeScript et `^3.3.14` pour `vue-tsc`, avec les versions 6.0.3 et 3.3.14 dans le verrou. `vue-tsc` 3.3.14 charge `typescript/lib/tsc`, que TypeScript 7.0.2 n’exporte plus. La migration vers TypeScript 7 reste à qualifier séparément avec un `vue-tsc` compatible et le contrôle `typecheck:search` activé.

## Mise à jour et validation

- [x] **Vue 3.5.46, Vue Router 5.5.3 et Vuetify 4.3.5.** Qualifiés ensemble le 29 novembre 2026 sous Node 24.19.0. Le verrou aligne les composants `@vue/*` concernés sur 3.5.46, passe `source-map-js` à 1.2.4 et ajoute `muggle-string` 1.0.6 pour Vue Router. Ce lot utilise Vite 8.3.8 et Rolldown 1.2.19.
  - Installation propre, `npm --prefix www ls --all`, `npm run lint` et `npm run typecheck:search` réussis. npm a signalé les deux scripts d’installation de `vue-demi` 0.13.11, déjà présent dans le verrou initial.
  - `npm test` réussi sur les fixtures du port 4173. Les 29 tests serveur et 116 tests Playwright sont passés. Les parcours Chromium bureau et mobile émulé couvrent notamment les routes avec fragment (`#`), la recherche, les formulaires des comptes, le catalogue vide, les téléchargements et le transfert des comptes.
- [x] **Vite 8.4.0.** Qualifié le 29 novembre 2026 sous Node 24.19.0. Le verrou fait passer Rolldown et ses modules natifs à 1.3.4 ainsi que `@oxc-project/types` à 0.160.0. La branche de dépendances optionnelles de l’ancien module WASI disparaît du verrou et Vite ajoute `napi-windows-process-start-time` 0.1.0 comme dépendance optionnelle.
  - La compilation de production réussit. Par rapport à Vite 8.3.8, les scripts et styles locaux référencés par la page d’entrée passent de 10 à 2 fichiers et de 184,8 à 178,4 ko cumulés en gzip. Le test de navigation vers l’administration confirme le chargement différé de ses scripts et styles sur Chromium bureau et mobile émulé.
- [x] **Validation des lots Vue et Vite sous Node 24.19.0.** Installation propre, `npm --prefix www ls --all`, `npm run lint`, `npm run typecheck:search` et `npm test` réussis. Les 29 tests serveur et 116 tests Playwright sont passés sur les fixtures du port 4173, dont le catalogue vide, les téléchargements et le transfert des comptes. Une nouvelle installation propre a reproduit le même arbre après le relèvement des quatre minimums.
  - npm a de nouveau signalé les scripts d’installation de `vue-demi` 0.13.11. Aucune régression observée dans les parcours testés.
- [x] **Outillage client sous Node 24.19.0.** `@types/lodash` 4.17.28 et ESLint 10.16.0 sont verrouillés. Les versions transitives de `@eslint/config-array` et `brace-expansion` passent respectivement à 0.23.7 et 5.1.0. Installation propre, vérification de l’arbre installé, lint, contrôle de types et les 145 tests sur les fixtures du port 4173 ont réussi.
- [x] **Plages de l’outillage.** Passage à `^` pour `@eslint/js`, `eslint-plugin-vue`, `globals`, `vue-eslint-parser`, `vue-tsc` et TypeScript. Les résolutions du verrou restent celles de la suite complète. Après les cinq premiers changements, une installation propre a reproduit le même arbre et le lint ainsi que le contrôle de types ont réussi. Le contrôle de types a été relancé avec succès après le changement de plage de TypeScript.
