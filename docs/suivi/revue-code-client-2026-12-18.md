# Revue du code client du 18 décembre 2026

**Statut** — À traiter

## Contexte

La revue porte sur les listes de films, d’utilisateurs et de statistiques, les composants communs, les stores et les services. Les trois premiers constats ont été reproduits en isolation. Les solutions restent à discuter. Les limites de concurrence déjà acceptées dans COR-01 restent hors périmètre.

## 1. Priorité haute — Résultats incohérents après une erreur de recherche

Dans `www/stores/abstract-list.store.js`, `setSearch()` mémorise le nouveau filtre avant la réponse. Si la recherche « Alien » réussit puis que la recherche « Terminator » échoue, les résultats et la sélection d’« Alien » restent disponibles sous le nouveau filtre après fermeture du dialogue d’erreur.

**Proposition** — Vider les anciens résultats en cas d’échec d’une nouvelle recherche. Pour les films, supprimer aussi la sélection et fermer la fiche. Conserver les lignes déjà chargées si seule la page suivante échoue.

**À vérifier** — Couvrir les films et les utilisateurs, puis vérifier qu’une nouvelle recherche réussie rétablit la liste et la pagination.

## 2. Priorité moyenne — Retour en haut après un échec de la deuxième page

Dans `www/modules/common/infinite-list/infinite-list.vue`, le watch de `loading` remet le défilement à zéro quand `page === 1`. Cette valeur reste à 1 si la deuxième page échoue.

**Proposition** — Utiliser `!loading && !failed && page === 1`. Le test `search !== undefined` est devenu inutile depuis que les trois stores héritent de `AbstractListStore`.

**À vérifier** — Après un échec de la page 2, conserver la position et les lignes de la page 1 sans relance automatique. Une nouvelle recherche réussie doit toujours ramener la liste en haut.

## 3. Priorité moyenne — Sortie sans confirmation pendant la saisie du nom

Dans `www/modules/users/components/user-detail.vue`, le délai de 1 000 ms retarde la mise à jour du modèle Vuelidate. En création, saisir uniquement le nom puis quitter immédiatement le formulaire. Tant que le délai n’est pas écoulé, `$anyDirty` reste faux et la saisie peut être perdue sans confirmation. Ce comportement existait avant les derniers changements.

**Proposition** — Signaler la modification dès la saisie et différer uniquement la vérification de disponibilité auprès de l’API.

**À vérifier** — Demander confirmation même si la sortie intervient avant une seconde. Préserver le regroupement des requêtes et empêcher l’enregistrement d’un nom encore en cours de vérification.

## 4. Priorité faible — Premier chargement des statistiques sur une fenêtre très basse

Dans `infinite-list.vue`, si l’en-tête et le spinner dépassent déjà la hauteur disponible, `fillIfNeeded()` peut attendre un défilement ou un redimensionnement avant de demander la première page. Cas à confirmer dans un navigateur.

**Proposition** — Déclencher le chargement si `clientHeight > 0 && (this.storeList.state.page === 0 || scrollHeight <= clientHeight)`.

**À vérifier** — Charger l’onglet visible sans interaction, y compris avec une hauteur réduite. L’onglet masqué doit attendre son affichage.

## 5. Simplifications facultatives

- Dans `www/modules/movie-list/movie-list.vue`, envisager `@close="playingMovie = null"` à la place de `closePlayer()`. Conserver `watchMovie()`, transmise par `provide`.
- Dans `www/services/user.service.js`, simplifier `User.getByName(name)` avec `return new User().load(name)` sans `async` ni `await`.
- Dans `www/stores/user-list.store.js`, examiner la construction des paramètres de `update()` en conservant la taille nécessaire au rechargement de toutes les pages déjà affichées.

## Vérifications réalisées pendant la revue

TypeScript et ESLint ont réussi. Les 27 tests de configuration, de transport HTTP, des stores et de comptabilisation des visionnages ont réussi. Les scénarios d’interface sous Chromium restent à vérifier.
