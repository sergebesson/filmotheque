# Revue du code client du 18 décembre 2026

**Statut au 19 décembre 2026** — En cours. Points 1 et 2 corrigés et commités. Point 3 corrigé et validé sur ordinateur et mobile. Reprendre au point 4.

## Contexte

La revue porte sur les listes de films, d’utilisateurs et de statistiques, les composants communs, les stores et les services. Les trois premiers constats ont été reproduits en isolation. Les limites de concurrence déjà acceptées dans COR-01 restent hors périmètre.

## 1. Priorité haute — Résultats incohérents après une erreur de recherche

**Corrigé dans `6e176d4`** — En cas d’échec de la première page, `AbstractListStore` réinitialise la pagination et appelle `clearList()`. La recherche est conservée et la liste affiche « Liste indisponible ». Pour les films, la sélection est effacée et la fiche se ferme. Une erreur de pagination conserve les lignes précédentes.

**Vérifications** — Les 12 tests des stores et les 4 scénarios Playwright de recherche en erreur puis de reprise ont réussi pour les films et les utilisateurs sur ordinateur et mobile.

## 2. Priorité moyenne — Retour en haut après un échec de la deuxième page

**Corrigé dans `11210c0`** — Dans `infinite-list.vue`, le watch de `loading` remet la liste en haut uniquement après le chargement réussi de la première page. La condition est désormais `!loading && !failed && page === 1`.

**Vérifications** — Tests isolés réussis sur les trois stores. Après un échec de la deuxième page, les lignes et la position sont conservées sans relance automatique. Une nouvelle recherche réussie ramène la liste en haut.

## 3. Priorité moyenne — Sortie sans confirmation pendant la saisie du nom

**Corrigé et validé** — Dans `user-detail.vue`, le computed `dirty` tient compte de `v$.$anyDirty` et, en création, de l’écart entre `createName` et `user.name`. Le formulaire signale ainsi la modification dès la saisie. Le délai de validation de 1 000 ms reste inchangé.

**Vérifications** — ESLint, compilation et test isolé avec Vue et Vuelidate réussis. Après correction de l’horloge du test Playwright, le scénario de refus puis de confirmation de l’abandon avant validation du nom a réussi sur ordinateur et mobile.

## 4. Priorité faible — Premier chargement des statistiques sur une fenêtre très basse

Dans `infinite-list.vue`, si l’en-tête et le spinner dépassent déjà la hauteur disponible, `fillIfNeeded()` peut attendre un défilement ou un redimensionnement avant de demander la première page. Cas à confirmer dans un navigateur.

**Proposition** — Déclencher le chargement si `clientHeight > 0 && (this.storeList.state.page === 0 || scrollHeight <= clientHeight)`.

**À vérifier** — Charger l’onglet visible sans interaction, y compris avec une hauteur réduite. L’onglet masqué doit attendre son affichage.

## 5. Simplifications facultatives

- Dans `www/modules/movie-list/movie-list.vue`, envisager `@close="playingMovie = null"` à la place de `closePlayer()`. Conserver `watchMovie()`, transmise par `provide`.
- Dans `www/services/user.service.js`, simplifier `User.getByName(name)` avec `return new User().load(name)` sans `async` ni `await`.
- Dans `www/stores/user-list.store.js`, examiner la construction des paramètres de `update()` en conservant la taille nécessaire au rechargement de toutes les pages déjà affichées.

## Vérifications réalisées pendant la revue

TypeScript et ESLint ont réussi. Les 27 tests de configuration, de transport HTTP, des stores et de comptabilisation des visionnages ont réussi.
