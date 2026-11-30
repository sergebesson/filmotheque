# Améliorer la lisibilité du code de Filmothèque

**Statut** — Terminé. Points relevés lors de la revue du commit `81026e0`.

Le ticket vise des améliorations de maintenance à comportement constant. Traiter une sous-tâche à la fois et consigner sa vérification avant de passer à la suivante. Les contrats HTTP et OpenAPI, les droits d’accès et les garanties des transactions LMDB restent les références. Les choix d’architecture existants, dont l’arbitrage COR-01, s’appliquent. Voir les [décisions techniques](../architecture.md) et les [commandes de vérification](../../README.md#vérifications).

## Sous-tâches

- [x] **1. Rendre explicites les erreurs métier des comptes.** Dans le [store utilisateurs](../../server/stores/users.store.js), donner un code stable aux erreurs de création, de modification et de suppression que le [routeur](../../server/api/modules/users/users.module.js) identifie aujourd’hui par leur message. Faire lire ces codes au routeur. Vérifier avec `npm run test:server` les doublons, les comptes introuvables, la suppression refusée de l’administrateur et les réponses HTTP correspondantes.

  Vérifié sous Node 24.19.0 avec `npm run lint` et `npm run test:server`. Les 29 tests serveur ont réussi avec les fixtures temporaires sur le port 4173. Les assertions couvrent les codes du store, le doublon en HTTP 400, le compte absent en HTTP 404, le refus de suppression de l’administrateur en HTTP 401, les droits et le rollback LMDB.

- [x] **2. Rendre le parcours d’import plus lisible dans Vue.** Dans [l’écran de transfert](../../www/modules/users/user-transfer.vue), extraire la traduction des erreurs en messages dans une fonction locale. Garder l’enchaînement de l’envoi, du bilan et de la remise à zéro lisible dans `importUsers()`. Vérifier les parcours d’ajout et de remplacement, les messages d’erreur et le cas où le résultat de l’import reste incertain avec `npm run test:client:transfer`, après compilation du client.

  Vérifié sous Node 24.19.0 avec `npm run lint`, `npm run build` et `npm run test:client:transfer`. La compilation a reconstruit `www/dist`. Les 8 tests Chromium (ordinateur et mobile émulé) ont réussi avec les fixtures temporaires sur le port 4173. Ils couvrent l’ajout, le remplacement, les messages de refus et les résultats incertains en cas de réponse réseau perdue ou de synchronisation sur disque non confirmée.

- [x] **3. Corriger le commentaire sur le chargement de la liste utilisateurs.** Dans le [store de liste](../../www/stores/user-list.store.js), aligner le commentaire de `getUsers()` sur la remise à zéro de `loading` dans `finally`. Vérifier à la lecture que la modification porte uniquement sur le commentaire.

  Vérifié à la lecture et dans le diff. Seul le commentaire de `getUsers()` a changé. Lorsque la recherche a changé pendant la requête, la réponse est ignorée et le bloc `finally` remet `loading` à `false`.

- [x] **4. Mutualiser l’écriture d’un compte et de son index.** Dans le [store utilisateurs](../../server/stores/users.store.js), partager la génération et le contrôle de l’UUID ainsi que les deux écritures, à l’intérieur des transactions existantes. Garder dans chaque parcours sa décision face à un login déjà présent. Vérifier avec `npm run test:server` la création, l’import, le remplacement et leur annulation en cas d’échec avant commit.

  Vérifié sous Node 24.19.0 avec `npm run lint` et `npm run test:server`. Les 29 tests serveur ont réussi avec les fixtures temporaires sur le port 4173. Ils couvrent le refus d’un login existant à la création, l’ajout sans écrasement, le remplacement des comptes ordinaires et l’annulation des écritures du compte et de l’index en cas d’échec avant commit dans les trois parcours.

  Validation utilisateur obtenue le 30 novembre 2026.

- [x] **5. Rapprocher les déclarations des routes de transfert.** Examiner le [module utilisateurs](../../server/api/modules/users/users.module.js) et le [gestionnaire d’erreurs API](../../server/api/api.js). Chercher un moyen local de réutiliser l’identification des routes d’import et d’export, en conservant l’ordre des middlewares, les droits et la couverture des erreurs de parsing et de validation. Si la simplification exige de revoir l’assemblage général des routes ou d’OpenAPI, consigner l’arbitrage dans le ticket. En cas de modification, vérifier les contrats et les droits avec `npm run test:server`.

  Les [déclarations locales](../../server/api/modules/users/users.transfer-routes.js) fournissent les chemins et méthodes au routeur utilisateurs et au gestionnaire d’erreurs API. La liste des accès administrateur reprend les mêmes chemins. Le gestionnaire reconnaît toujours les erreurs de lecture du JSON avant le routage et celles de validation OpenAPI. La modification conserve l’ordre des middlewares et l’assemblage OpenAPI.

  Vérifié sous Node 24.19.0 avec `npm run lint` et `npm run test:server`. Les 29 tests serveur ont réussi avec les fixtures temporaires sur le port 4173. Les vérifications couvrent les droits d’accès, les contrats d’import et d’export et les erreurs de lecture et de validation. Deux assertions HTTP vérifient qu’un JSON mal formé envoyé au chemin d’import en majuscules avec une barre oblique finale reçoit l’erreur de transfert en POST et l’erreur JSON générique en PATCH.

  Validation utilisateur obtenue le 30 novembre 2026.

Pour chaque sous-tâche qui modifie du code, lancer aussi `npm run lint`. Utiliser les fixtures temporaires du port **4173** pour les vérifications HTTP et navigateur. La compilation écrit dans le `www/dist` partagé avec l’application habituelle.
