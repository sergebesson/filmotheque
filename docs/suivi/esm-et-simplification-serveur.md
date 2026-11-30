# Modules ES et simplification du serveur

**Statut : chantier clos sur `dev`.** Les six points et la checklist sont validés. Le serveur avec client précompilé est validé sous Node 24.2.0 et `npm test` réussit sous Node 24.11.0 après correction des fixtures de transfert. Ce chantier fait suite à la [modernisation serveur](modernisation-serveur.md), sans rouvrir le lot 3.

**Node 24.2.0 est la borne du serveur et des scripts de comptes.** Ce relèvement depuis 22.20.0 permet d’utiliser `import.meta.main` sur toute la plage déclarée. L’outillage de développement utilise Node 24 à partir de 24.11. Si une borne change, mettre à jour `engines`, le [README](../../README.md) et, si nécessaire, `.nvmrc` dans le même changement, puis vérifier la nouvelle borne.

## 1 · Remplacer `require-yml` sans migrer vers ESM

- [x] Remplacer `require-yml`, utilisé pour charger les spécifications locales OpenAPI, par une lecture de fichier et un parseur YAML maintenu. Garder le format OpenAPI 3.0, la découverte automatique des fragments et la validation des requêtes et des réponses.
- [x] Comparer la spécification assemblée avant et après, notamment les `$ref` internes et externes, les chemins et les schémas. Vérifier `/api` et les contrats HTTP existants sur les fixtures.
- [x] Retirer `require-yml` du manifeste et du verrou racine. Vérifier l’arbre de dépendances et le résultat de `npm audit --omit=dev` : confirmer le sort des alertes liées à cette branche, sans assimiler leur disparition à un audit complet.

Cette sous-tâche peut être livrée seule, sans attendre la migration ESM.

## 2 · Migrer le serveur vers ESM à comportement constant

**Statut du point 2 — terminé.** Les cinq étapes ont été validées sur `dev`.

Les étapes ci-dessous forment une seule livraison. La conversion du serveur et celle de ses lanceurs se font ensemble, sans couche CommonJS transitoire. Le remplacement de `require-yml` et la simplification des utilitaires restent hors de cette sous-tâche.

### 2.1 · Établir la référence sur `dev`

- [x] Avant la bascule, relever les stores découverts, les routes et leur ordre de montage, ainsi que la spécification OpenAPI assemblée. Rejouer les tests existants sur les fixtures de 4173 et conserver les résultats pour la comparaison.

### 2.2 · Convertir le point d’entrée et le serveur

Au départ, le checkout `dev` au commit `519786b` contenait une conversion partielle locale. Le manifeste racine déclarait ESM. `index.js`, `server/server.js`, `server/api/api.js` et les deux services API utilisaient déjà `import` / `export`. Les deux chargeurs de modules utilisaient `fast-glob` et `import()`. Sous Node 24.19.0, le premier échec de chargement portait sur l’import nommé de `Database`, dont le fichier était encore en CommonJS.

**Statut du 2.2 : terminé.** Les quatre tâches et la vérification intégrée sous Node 24.19.0 sont terminées. Les changements du 2.2 sont regroupés dans le commit « Migrer le point d’entrée et le serveur vers ESM » sur `dev`.

- [x] **Tâche 1 · Services de base.** Convertir `server/services/database.js`, `load-configuration.js`, `logger.js` et `search.js` en conservant leurs exports nommés. Utiliser `open` de l’entrée ESM de LMDB et l’export nommé `ConfigLoader`. Importer Winston par défaut et en extraire les propriétés utilisées. Adapter les imports de Lodash, `remove-accents` et `escape-string-regexp`. Garder la configuration par défaut relative au module et le chemin de configuration fourni en ligne de commande relatif au répertoire de lancement. Vérifier les quatre imports et les comportements ciblés sous Node 24.19.0, avec une base LMDB temporaire pour le stockage.
- [x] **Tâche 2 · Modèle et stores.** Convertir `server/stores/user.js` et les trois fichiers `*.store.js`, en conservant aussi l’export nommé `UsersImportError`. Utiliser les imports par défaut d’Ajv, d’`ajv-formats` et de `decamelize-keys`. Extraire `safeCompare` de l’export par défaut d’`express-basic-auth`. Lire la version du manifeste par import JSON avec `with { type: "json" }` et garder `{ html: true }` pour `markdown-it`. Ancrer le flash et les avatars au module. Garder la découverte `stores/*.store.js` et la convention `movies.store.js` → `moviesStore` → `MoviesStore`. Ouvrir LMDB, construire et inscrire toutes les instances dans le contexte, puis les initialiser en parallèle. En cas d’échec, attendre toutes les initialisations avant de fermer la base. Vérifier la découverte, l’initialisation sur une base temporaire, la version et le rendu du flash.
- [x] **Tâche 3 · Routeurs et démarrage.** Convertir les routeurs public, authentification et statique, les deux middlewares de modules et les trois fichiers `*.module.js`. Garder `authorizedRoutes` et `routerFactory` comme exports nommés. Vérifier les extensions `.js` des imports locaux, les imports natifs `node:`, les imports par défaut des dépendances CommonJS et la résolution des ressources depuis leur module, notamment `www/dist`, le favicon et les YAML. Résoudre les imports découverts par `fast-glob` avec `pathToFileURL()`. Conserver les préfixes issus des dossiers, les droits `all` et `admin`, la relecture du compte authentifié, la priorité des middlewares et l’ordre des routes dans chaque routeur. L’ordre de découverte entre les préfixes distincts variait déjà avec les deux chargeurs. Garder l’ordre renvoyé par le glob. Conserver le parcours indépendant des fragments OpenAPI 3.0, l’assemblage des chemins et des tags, les `$ref` internes et la résolution des références externes depuis le dossier de leur YAML. La validation des requêtes et des réponses reste active.
- [x] **Tâche 4 · Dépendances.** Retirer `require-glob` du manifeste et du verrou racine, puis vérifier l’arbre et le diff du verrou. Retirer les entrées devenues orphelines et conserver les versions des dépendances restantes.

L’ordre de montage de référence est compression, contrôle de l’hôte, favicon, routes publiques, authentification, statique, `/api`, puis gestionnaire d’erreurs. Dans `/api`, monter l’analyse JSON, Swagger et le validateur, puis le contrôle des droits, les routeurs de module et les gestionnaires d’erreurs.

Pour la tâche 1, les quatre imports nommés ont été vérifiés sous Node 24.19.0. Les vérifications ciblées couvrent la configuration depuis un autre répertoire, les chemins CLI relatifs et absolus, la priorité de l’environnement, l’écriture du journal et la recherche. Sur une base LMDB temporaire, elles couvrent la réouverture des trois bases nommées, le rollback, l’attente des opérations engagées et le signalement d’une synchronisation rejetée.

Pour la tâche 2, les quatre modules ont été vérifiés sous Node 24.19.0. Depuis un répertoire temporaire, `Server.initializeContext()` découvre `infosStore`, `moviesStore` et `usersStore` et les inscrit tous avant leur initialisation. Les imports des routeurs ont été neutralisés pour cet essai hors HTTP. Sur LMDB temporaire, le catalogue est initialement vide et le compte initial et son index sont créés. À la réouverture, le film de fixture et l’UUID du compte sont conservés. Un échec injecté confirme que la fermeture attend la fin des initialisations en parallèle. La version `1.5.0` correspond au manifeste et le rendu du flash est identique au rendu CommonJS, ancre HTML comprise. Le chemin de l’avatar, la validation Ajv, l’authentification et l’export nommé `UsersImportError` ont aussi été vérifiés.

Pour la tâche 3, `server/server.js` s’importe sous Node 24.19.0 et les fichiers d’exécution du serveur passent le contrôle de syntaxe. Ils utilisent tous ESM. La comparaison avec la référence CommonJS `519786b` retrouve les trois stores, le montage Express, les préfixes, l’ordre des routes dans chaque module et les règles `all` et `admin`. Un contrôle ciblé confirme que les droits sont évalués à partir du compte relu à chaque requête. Le montage des modules suit l’ordre de découverte. La spécification OpenAPI 3.0 assemblée et celle servie par Swagger correspondent à la référence, après tri des tags pour la comparaison. Les 11 chemins, les schémas et les références internes et externes résolues ont été comparés.

Les deux versions ont démarré directement via `index.js` sous Node 24.19.0, avec le client précompilé et une configuration passée par chemin relatif depuis un répertoire temporaire. Sur 4173, avec des bases de fixtures temporaires, 32 cas HTTP comparés donnent les mêmes statuts, corps et en-têtes pertinents. Ils couvrent notamment le contrôle de l’hôte, la déconnexion publique, le favicon, le client et sa configuration, Swagger, les lectures authentifiées, les refus et les opérations réservées à l’administrateur. Les comptes exportés sont comparés par login, car les deux bases attribuent leurs propres UUID. Une requête invalide renvoie 400 et une réponse volontairement invalide renvoie 500. `SIGTERM` entraîne une sortie avec le code 0 et le port est libéré.

Les imports sensibles ont été vérifiés sous Node 24.19.0 avec les versions verrouillées. Les entrées ESM sont `node-index.js` pour LMDB 3.5.11, `dist/js-yaml.mjs` pour `js-yaml` 4.3.2 et `dist/markdown-it.mjs` pour `markdown-it` 15.0.3. Les vérifications ciblées ont donné le même flash et le même YAML racine qu’en CommonJS, et un aller-retour de lecture et d’écriture LMDB entre les deux entrées a réussi sur une base temporaire. Les relevés des chargeurs ont donné les mêmes trois clés de stores dans le même ordre observé, les mêmes modules API et une spécification assemblée de même contenu avec 11 chemins. L’ordre de présentation peut varier.

Pour la tâche 4, `require-glob` et sept entrées orphelines ont été retirés du verrou racine. `npm ls --all` et `npm ls --all --omit=dev` réussissent sous Node 24.19.0. La comparaison structurée du verrou confirme que toutes les versions restantes sont conservées. Les seules modifications aux entrées conservées sont le passage en dépendance de développement de `glob-parent` 6.0.2 et d’`ignore` 5.3.2. Le serveur conserve `fast-glob` 3.3.3 et son `glob-parent` 5.1.2.

- [x] **Vérification intégrée du 2.2.** Vérifier le chargement de `server/server.js`, les chemins depuis un autre répertoire de lancement et l’absence d’usages CommonJS dans les fichiers d’exécution convertis. Comparer à la référence les stores, l’ordre de montage et les droits, les chemins et schémas OpenAPI ainsi que les références résolues, en tenant compte de l’ordre de présentation variable. Démarrer directement via `index.js` avec un client précompilé et une configuration de fixture avec données temporaires sur 4173. Vérifier `/api`, des accès représentatifs anonyme, lecteur et administrateur, puis l’arrêt.

Après le retrait, le chargement de `server/server.js` a été confirmé sous Node 24.19.0, et les 21 fichiers d’exécution convertis passent le contrôle de syntaxe sans usage CommonJS. Le comparatif de la tâche 3, rejoué contre le commit CommonJS `519786b`, retrouve les trois stores, le montage et les droits des routeurs, ainsi que les 11 chemins, les schémas et les références OpenAPI résolues après tri des tags pour la comparaison.

Les deux versions ont démarré via `index.js` depuis des répertoires temporaires, avec un chemin de configuration relatif et le client précompilé. Sur les fixtures temporaires de 4173, les 32 cas HTTP donnent les mêmes statuts, corps et en-têtes comparés, notamment pour `/api`, Swagger et les accès anonyme, lecteur et administrateur. La requête invalide renvoie 400, la réponse volontairement invalide est rejetée avec 500, et `SIGTERM` termine chaque serveur avec le code 0 en libérant le port.

### 2.3 · Convertir les scripts, les tests et les fixtures

- [x] Adapter les deux scripts de comptes, les tests Node et le lint racine. Vérifier que les scripts s’exécutent en direct sans se lancer à l’import, que les options et codes de sortie restent identiques et que le bin npm `migration_users` fonctionne aussi via son lien.
- [x] Convertir `www/tests/server.cjs` en ESM et adapter les commandes Playwright normale et `--empty`, l’import de la fixture dans la suite de transfert et le lint de `www`. Vérifier le démarrage et la fermeture des fixtures dans les trois suites, sans autre changement du client.

Sous Node 24.19.0, la comparaison avec la référence CommonJS `519786b` retrouve les mêmes sorties et codes pour l’aide, la version, les options invalides ou manquantes et les exécutions testées sur des bases temporaires. Les deux scripts s’importent sans lancer leur commande. Le lien `migration_users` créé par `npm link` dans un préfixe temporaire affiche l’aide, effectue une migration et renvoie 1 au refus de relance. Le JSON source a été comparé octet pour octet après ces essais.

Le lint racine et celui de `www` passent sans erreur ni avertissement. La garde de lancement des scripts et la borne Node sont qualifiées au 2.5.

Après la compilation de `www/dist`, les suites ont été exécutées en séquence sous Node 24.19.0 et avec le Chromium du système. Les 29 tests Node et les trois suites Playwright passent, avec 106 tests pour la suite normale, 2 pour `--empty` et 8 pour le transfert.

Toutes les vérifications HTTP ont utilisé les fixtures temporaires sur 4173. Les suites normale et `--empty` ont chacune démarré un serveur et l’ont arrêté par `SIGTERM`. La suite de transfert a journalisé 12 démarrages et 12 fermetures des serveurs de fixture. Après chaque suite, le port 4173 était libre et les répertoires temporaires des fixtures avaient été supprimés.

### 2.4 · Vérifier les contrats et les garanties de stockage

- [x] Sur 4173 et des bases temporaires, comparer avec la référence la spécification OpenAPI, `/api`, les statuts, les en-têtes et les corps des réponses en succès et en refus pour les accès anonyme, lecteur et administrateur. Rejouer l’import/export `filmotheque-users` v1 et la migration de l’ancien `users.documents.json` sans modifier le fichier source.
- [x] Rouvrir après la bascule une base de fixture écrite avant celle-ci et comparer films, comptes, UUID et index de logins. Rejouer le rollback avant commit et, séparément, l’échec de synchronisation après commit : il signale une durabilité non confirmée, pas un rollback. Garder les transactions synchrones et l’attente de `root.flushed` avant confirmation.
- [x] Vérifier que `SIGUSR1` redémarre uniquement HTTP et que l’arrêt final ferme HTTP, attend les mutations engagées, synchronise puis ferme LMDB. Rejouer les tests serveur et les trois suites Playwright en séquence.

Sous Node 24.19.0, la spécification OpenAPI 3.0 assemblée et celle servie par Swagger correspondent entre CommonJS `519786b` et ESM `3ea919b`, après tri des tags. Les 11 chemins, les schémas et les références internes et externes résolues ont été comparés. Sur 4173, 70 cas HTTP par version donnent les mêmes statuts, corps et en-têtes comparés, dont `Location`, `WWW-Authenticate`, `Content-Type`, `Content-Disposition` et `Cache-Control`. Les cas couvrent `/api`, les accès anonyme, lecteur et administrateur, les lectures et téléchargements, la gestion des comptes et les opérations d’administration. Une réponse volontairement invalide est rejetée avec le même 500 dans un essai supplémentaire.

Lors de la comparaison, le téléchargement d’un film inexistant renvoyait 500 dans les deux versions. Le validateur OpenAPI rejetait le 404 produit par le serveur, car la spécification déclarait uniquement le 200 pour cette route. La réponse 404 est désormais déclarée dans OpenAPI et vérifiée par le test HTTP sur 4173.

Le transfert `filmotheque-users` v1 a été comparé en ajout et en remplacement, avec un compte inactif et un login accentué. Le JSON exporté par CommonJS est réimporté en ESM après suppression d’un compte de fixture. Le compte manquant est recréé, l’administrateur existant est ignoré et le nouvel export contient les mêmes profils. Les deux versions du script de migration de `users.documents.json` produisent les mêmes profils et des index cohérents, conservent les films, remplacent le compte initial avec un nouvel UUID et refusent une relance sur la base désormais peuplée. Le JSON source est identique octet pour octet après les migrations et les relances refusées.

La base de fixture écrite par CommonJS `519786b` a été fermée puis rouverte lors de l’initialisation du serveur ESM sur `dev` à `3ea919b`. Les deux films, les trois comptes, leurs UUID et les trois entrées SHA-256 de l’index sont identiques. L’authentification retrouve les mêmes UUID pour les comptes actifs et refuse le compte inactif.

Sur chaque version, un échec injecté après la deuxième écriture d’index, dans le callback synchrone d’un import en remplacement, déclenche un rollback complet des comptes et de l’index. Aucun appel à `root.flushed` n’intervient sur ce chemin. Dans un essai distinct, le commit rend les nouveaux comptes visibles alors que la confirmation attend encore `root.flushed`. Le rejet injecté de cette attente renvoie `durability_unconfirmed`. Après rétablissement de la synchronisation et fermeture, la réouverture retrouve l’état commité.

Sur 4173, l’envoi de `SIGUSR1` remplace le serveur HTTP et conserve le même contexte et la même instance LMDB, pendant qu’une mutation attend sa synchronisation. Après `SIGTERM`, une requête en cours se termine avant la fermeture HTTP. L’arrêt attend ensuite la mutation engagée, synchronise puis ferme LMDB. Une nouvelle mutation est refusée pendant cette fermeture. Le processus sort avec le code 0, le port est libéré et la réouverture retrouve le compte écrit.

`npm test` a recompilé le client puis exécuté les suites en séquence sous Node 24.19.0 avec le Chromium du système. Les 29 tests Node et les 106 tests Playwright de la suite normale, les 2 tests `--empty` et les 8 tests de transfert passent. Les vérifications HTTP ont utilisé exclusivement le port 4173 et des données temporaires. Les trois contrôles du 2.4 sont terminés.

### 2.5 · Qualifier la borne Node

- [x] Qualifier la borne Node 24.2.0 avec le serveur et le client précompilé, les deux scripts en exécution directe et à l’import, et le lien npm `migration_users`. Vérifier le lint et la compilation sous Node 24 d’outillage.

Les deux scripts utilisent directement `import.meta.main`. Le manifeste et le verrou racine déclarent `>=24.2.0`. Le minimum d’outillage reste à 24.11 et `.nvmrc` continue de sélectionner la branche 24.

Sous Node 24.2.0 et npm 11.3.0, les deux scripts s’importent sans lancer leur commande. Les exécutions directes couvrent l’aide, la version, les codes de sortie 0 et 1, la migration et la reconstruction de l’index. Le lien `migration_users` créé par `npm link` dans un préfixe temporaire affiche l’aide, migre un compte puis refuse la relance avec le code 1. Le fichier JSON source est identique après les essais.

Sous Node 24.2.0, `index.js` démarre avec un client précompilé et une configuration passée par chemin relatif depuis un répertoire temporaire. La fixture de 4173 sert le client et répond aux accès anonymes et authentifiés vérifiés, dont `/api/infos` et `/api/users/me`. L’arrêt sur `SIGTERM` renvoie 0 et libère le port. Les données temporaires ont été supprimées. Sous Node 24.19.0, le lint, la compilation et les 29 tests serveur passent après le changement.

## 3 · Retirer `decamelize-keys`

- [x] Remplacer `decamelize-keys` par une projection explicite dans `User.jsonAll`. La comparaison sur fixtures retrouve les mêmes documents LMDB en création et en mise à jour, y compris après réouverture d’une base écrite par la version précédente. Les parcours de transfert `filmotheque-users` v1 et de migration de `users.documents.json` ont été vérifiés. La dépendance a été retirée du manifeste et du verrou racine. Le verrou perd aussi les quatre dépendances devenues orphelines.

Sous Node 24.19.0, le lint, les 29 tests serveur et les 8 scénarios Chromium de transfert passent après retrait de la dépendance. Les vérifications HTTP ont utilisé les fixtures temporaires sur 4173. `npm ls --all` réussit et la comparaison des verrous confirme que les versions restantes sont conservées.

## 4 · Simplifier les usages de Lodash et des autres utilitaires

### 4.1 · Retirer `traverse` du chargeur OpenAPI

- [x] Mutualiser le parcours des `$ref` du document racine et des fragments dans un parcours natif des objets et tableaux YAML. Préserver les références internes, la résolution des références externes depuis le dossier du YAML qui les déclare et le traitement des alias partagés et des cycles.
- [x] Comparer la spécification OpenAPI 3.0 assemblée, notamment ses 11 chemins, ses schémas et ses références résolues. Sur les fixtures de 4173, vérifier `/api` et le rejet des requêtes et réponses invalides.
- [x] Retirer `traverse` du manifeste et du verrou racine. Vérifier sa disparition de l’arbre et conserver les versions des autres dépendances.

Sous Node 24.19.0, la spécification OpenAPI 3.0.0 assemblée et celle servie par Swagger sont identiques à celles de `dev` (`f99bb54`), après tri des tags pour la comparaison. Les 11 chemins, les trois schémas de pagination et les références internes et externes résolues ont été comparés. Un essai sur des YAML synthétiques a vérifié avant validation Swagger les tableaux imbriqués, la résolution depuis le dossier de chaque YAML, la conservation des références internes et l’identité des alias partagés et cycliques.

Sur les fixtures et les données temporaires de 4173, `/api` renvoie 401 sans authentification et redirige vers `/api/` avec un 301 après authentification. Swagger et `/api/infos` répondent 200. Un paramètre de pagination invalide est rejeté avec 400 et une réponse `/api/infos` volontairement non conforme est rejetée avec 500. Les corps JSON des deux erreurs correspondent à ceux de `dev`.

Le verrou racine a perdu `traverse` et 72 entrées devenues inutiles. Les 366 entrées de dépendances conservées sont identiques. `npm ls --all` et `npm ls --all --omit=dev` réussissent et confirment l’absence de `traverse`. Le lint passe.

`npm test` a compilé le client et réussi les 29 tests serveur et les trois suites avec le Chromium du système. La suite normale compte 106 tests, celle du catalogue vide 2 et celle du transfert 8.

### 4.2 · Retirer `escape-string-regexp` des dépendances de production

**Statut du point 4.2.** Terminé et validé sur `dev`.

- [x] Remplacer l’appel par un échappement local avec `String.replace`. Conserver la sortie actuelle, y compris `\x2d` pour le tiret, et l’ordre des transformations de la requête.
- [x] Comparer les identifiants et l’ordre des résultats avant et après sur les films et les comptes. Couvrir les accents, la casse (dont `-Σ` et `-ς`), la ponctuation littérale, les fragments dans les deux ordres, la requête vide et les sauts de ligne simples ou multiples.
- [x] Retirer `escape-string-regexp` des dépendances directes du manifeste et du verrou racine. Vérifier son absence de l’arbre de production. La version 4 utilisée par ESLint relève de l’arbre de développement.

Sous Node 24.19.0, la comparaison avec la référence capturée sur `dev` (`a314117`) retrouve les mêmes 21 motifs, dont `\x2d` pour le tiret et `\x2dς` pour les requêtes `-Σ` et `-ς`. Le service retire les blancs de bord et les accents, échappe les caractères spéciaux puis le tiret, passe en minuscules et remplace les suites de blancs par `.*`.

Sur les mêmes données temporaires de 4173, les 27 recherches de films et les 27 recherches de comptes renvoient les mêmes identifiants dans le même ordre. La comparaison couvre les identifiants des films, les logins et les UUID associés aux comptes, ainsi que l’ordre renvoyé par les stores avant le tri HTTP. Dans ces fixtures, `-Σ` et `-ς` retrouvent le film `17` et le compte `alpha`. La chaîne de ponctuation complète retrouve uniquement le film `11` et le compte `literal`. Un saut de ligne ou plusieurs entre les fragments de la requête donnent le même résultat qu’un espace. Dans les données, un saut isolé empêche la correspondance entre les fragments, tandis qu’une suite de sauts est ramenée à un espace. Les stores acceptent une recherche vide. En HTTP, omettre `search` renvoie la liste entière et transmettre `search=` renvoie le même 400 sur les deux routes.

Le retrait de la version 5 laisse toutes les autres entrées du verrou identiques. Après une installation de production à partir du verrou dans un répertoire temporaire, `npm ls --all --omit=dev` confirme l’absence du paquet. Dans l’installation de développement, `npm ls escape-string-regexp --all` le retrouve uniquement sous ESLint en version `4.0.0`.

Le lint et `npm test` passent sous Node 24.19.0 avec le Chromium du système. La suite compte 29 tests serveur, 106 scénarios Chromium ordinaires, 2 sur le catalogue vide et 8 sur le transfert.

### 4.3 · Acter les usages conservés

- [x] Consigner à la clôture le maintien de `fast-glob` pour les règles de découverte des fichiers, de `remove-accents` pour sa table de caractères et de Lodash pour le tri stable et les prédicats de recherche. `@sbesson/configuration-loader` dépend aussi de Lodash.

- `fast-glob` 3.3.3 découvre les stores (`stores/*.store.js`), les modules API (`*/*.module.js`) et les fragments OpenAPI (`./*/openapi/openapi.yml`). Chaque motif s’applique depuis le répertoire du chargeur ou le répertoire de modules qu’il reçoit. Les trois motifs retrouvent chacun les fichiers d’Infos, Films et Comptes.
- `remove-accents` 0.5.0 applique sa table de caractères à la requête et au texte des films et des comptes avant leur passage en minuscules. La table transforme `Việt Nam` en `Viet Nam` et conserve `ß` dans `Straße`.
- Lodash 4.18.1 fournit `_.orderBy` pour le tri des listes avant pagination. Les films sont triés par titre, ou par date d’ajout décroissante puis par titre. Les comptes sont triés par login. À critères égaux, Lodash départage selon la position d’origine. Le service de recherche applique aussi `_.filter(documents, query)` avant la comparaison textuelle. Il accepte une fonction, un objet de critères, une paire chemin-valeur ou un nom de propriété. Les autres appels relevés concernent le chargement des stores et des modules, l’assemblage OpenAPI, la journalisation, la gestion des profils et la migration des comptes.
- `@sbesson/configuration-loader` 2.0.0 déclare `lodash` en dépendance de production (`^4.18.1`) et l’utilise notamment pour lire et copier les valeurs de configuration (`_.get`, `_.cloneDeep`) et fusionner les couches (`_.merge`). Le verrou racine et `npm ls --omit=dev --all` confirment les versions relevées et l’installation partagée de Lodash 4.18.1.

Sous Node 26.13.1, les contrôles ciblés ont vérifié les trois motifs sur les fichiers du dépôt, les substitutions de caractères, les quatre formes de prédicat et la conservation de l’ordre à critères égaux dans les deux middlewares de pagination sur données synthétiques.

Les simplifications locales de Lodash peuvent être faites lors de prochaines interventions sur les fichiers concernés. Leur réalisation ne conditionne pas la clôture du point 4. Express, Ajv et LMDB restent hors périmètre.

## 5 · Simplifier le JavaScript du serveur

**Le point 5 est terminé et validé sur `dev`.**

### 5.1 · Clarifier les champs et méthodes des classes

- [x] Déclarer directement dans la classe les champs dont la valeur initiale est indépendante des arguments du constructeur. Garder dans le constructeur les affectations qui dépendent de ces arguments et préserver l’ordre d’initialisation.
- [x] Utiliser `#` pour les champs et méthodes internes dont les usages dans le serveur, les scripts et les tests ont été vérifiés. Garder les méthodes ordinaires sur le prototype et vérifier les comportements des classes modifiées.

Les constructeurs conservent les affectations qui dépendent de leurs arguments et la compilation Ajv par instance, après les affectations des dépendances. Les accès utilisés par les scripts et les tests restent disponibles, notamment `Server.initializeContext()`, `server.context`, `server.server`, les bases nommées de LMDB, `Database.flush()`, `UsersStore.resolve()` et `UsersStore.validateUser()`.

Sous Node 24.19.0, le lint et les 29 tests serveur passent avec les fixtures temporaires de 4173. Un contrôle complémentaire sur 4173 vérifie le rendu HTML du flash, les accès anonyme et lecteur, la conservation des mêmes écouteurs après redémarrage HTTP et leur retrait à la fermeture, ainsi que la libération du port.

### 5.2 · Simplifier les autres usages JavaScript au cas par cas

- [x] Dans `Server.initializeContext()`, parcourir les couples nom/module avec `Object.entries(stores).map()`. La déstructuration rend l’association explicite et permet de retirer l’import Lodash de `server.js`. Toutes les instances sont inscrites dans le contexte avant l’initialisation parallèle. En cas d’échec, `Promise.allSettled()` attend les autres initialisations avant la fermeture de LMDB.
- [x] Dans `ModulesService`, parcourir les groupes avec `Object.entries()` et leurs modules avec `Object.values()`. Les deux boucles montrent où le préfixe est utilisé et où le nom de fichier est ignoré. Le contrôle des droits précède le montage, qui suit l’ordre des groupes et modules découverts.
- [x] Dans les middlewares des films et des comptes, paginer avec la méthode `slice()` du tableau renvoyé par `_.orderBy()`. La découpe se lit directement sur le tableau déjà trié. Le tri stable et les prédicats de recherche Lodash sont conservés.

Sous Node 24.19.0, le lint et les 29 tests serveur passent. Les contrôles ont été exécutés en séquence, avec des fixtures et des données temporaires sur 4173 pour les essais HTTP.

- Les trois stores `infosStore`, `moviesStore` et `usersStore` sont découverts. Lors d’un échec injecté, `infosStore` peut accéder à `moviesStore` pendant son initialisation et LMDB se ferme après la fin de l’initialisation retardée.
- À liste de découverte identique, le montage correspond à la version validée au point 5.1, y compris pour deux modules sous un même préfixe. La comparaison couvre les préfixes, la priorité du contrôle des droits et l’ordre des routes. Sur 4173, le visiteur anonyme accède à la déconnexion publique et reçoit 401 sur les listes de l’API. Le lecteur accède au catalogue et à son profil, et reçoit 401 sur la liste et l’export des comptes. L’administrateur accède à ces deux opérations.
- Pour les films et les comptes, les réponses ont les éléments triés et les compteurs attendus sur la première page par défaut (20 éléments au maximum), la dernière page partielle et une page hors plage. Le catalogue vide renvoie une liste vide et des totaux à zéro. Les filtres textuels, les prédicats Lodash et l’ordre en cas d’égalité de tri des films ont été contrôlés. Le port 4173 est libéré après la fermeture des fixtures.

## 6 · Ajouter progressivement du JSDoc vérifié par TypeScript

Les trois étapes sont terminées et regroupées dans le commit `8490f90` sur `dev`.

### 6.1 · Mettre en place le contrôle serveur

- [x] Ajouter `npm run typecheck:server` pour vérifier le JSDoc avec TypeScript sans générer de fichiers. Configurer l’activation fichier par fichier avec `// @ts-check` et garder le contrôle ciblé du client dans sa commande dédiée `npm run typecheck:search`.

La commande utilise [la configuration serveur](../../tsconfig.server.json) et TypeScript 6.0.3, verrouillé comme dépendance de développement à la racine. Elle charge les fichiers JavaScript de `server/` hors `server/tests/`, avec le mode strict et la résolution `NodeNext`. La vérification du JSDoc s’active fichier par fichier. L’activation sur les sources de recherche est prévue au point 6.2.

Sous Node 24.19.0, les commandes `npm run typecheck:server` et `npm run typecheck:search` passent. Une sonde temporaire a confirmé qu’une erreur de type est signalée dès l’ajout de `// @ts-check` et que la commande passe après correction. Aucun fichier n’a été généré par le compilateur.

### 6.2 · Typer la recherche et ses appels

- [x] Commencer par le [service de recherche](../../server/services/search.js), puis annoter les méthodes `search` des stores [films](../../server/stores/movies.store.js) et [comptes](../../server/stores/users.store.js). Préciser en JSDoc les formes de prédicats Lodash acceptées, les champs parcourus et la forme des résultats de chaque store. Préserver le comportement de recherche existant.
- [x] Indiquer quels fichiers portent effectivement `// @ts-check`. Dans un store, cette directive active le contrôle du fichier entier. Étendre le contrôle progressivement lors des interventions suivantes.

Sous Node 24.19.0, `npm run typecheck:server` passe avec TypeScript 6.0.3 et les déclarations Lodash 4.17.27. Le contrôle strict est activé uniquement dans `server/services/search.js`. Les deux stores déclarent les contrats de leurs méthodes `search` en JSDoc. Le contrôle de leurs corps reste à activer lors d’interventions ultérieures.

### 6.3 · Valider et consigner

- [x] Lancer les deux contrôles de types, le lint et les tests de recherche existants. Exécuter en séquence les vérifications qui utilisent le port 4173, avec les fixtures et leurs données temporaires.
- [x] Consigner le périmètre effectivement vérifié et les résultats dans ce suivi.

Contrôles exécutés sur `dev` à partir de `c1e1bd8`, sous Node 24.19.0 et npm 11.17.0.

| Commande | Résultat et périmètre |
| --- | --- |
| `npm run typecheck:server` | Réussite avec TypeScript 6.0.3. Le contrôle strict porte sur `server/services/search.js`. Les méthodes `search` des deux stores déclarent leurs contrats en JSDoc et le contrôle de leurs corps reste désactivé. |
| `npm run typecheck:search` | Réussite avec TypeScript 6.0.3 et `vue-tsc` 3.3.14. Le contrôle porte sur le store films, le script et le template de `search.vue` et la conformité du vrai store au contrat de recherche. |
| `npm run lint` | Code de sortie 0, sans erreur ni avertissement côté serveur et client. |
| `npm run build` | Réussite. Le client compilé dans `www/dist` a servi aux essais Playwright. |
| `npm run test:server` | 29 tests réussis. Les cas de recherche couvrent la recherche sans accents parmi les comptes actifs, l’ordre des fragments dans les films, les sous-chaînes et les caractères échappés, les prédicats Lodash et la pagination de films filtrés en HTTP. |

Le lint et les deux contrôles de types ont été relancés sous Node 24.19.0 après correction des quatre avertissements. La règle `no-extra-parens` reconnaît les parenthèses requises par les assertions JSDoc `@type`, et l’appel à Lodash a été réparti sur plusieurs lignes. La comparaison de l’arbre syntaxique du service et des deux stores confirme que leur code exécutable est identique à celui de `c1e1bd8`. Le build et les suites de tests ci-dessous correspondent à la validation initiale.

Les suites ont été lancées en séquence à partir de `npm run test:server`. Les commandes Playwright utilisent Chromium 158.0.8127.88 avec les profils desktop et mobile émulé.

```sh
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
npm run test:client -- client.spec.js stores.spec.js http.spec.js \
  --grep 'recherche|caractères spéciaux|filtre et deux pages|CRUD et identité exacte|corps JSON, réponses vides'
npm run test:client:empty
```

La sélection ordinaire réussit ses 28 exécutions, soit 22 en navigateur et 6 dans Node avec `fetch` simulé. Les parcours navigateur couvrent la recherche de films et de comptes, le délai de saisie, les caractères spéciaux, l’effacement, l’absence de résultat, la pagination et la reprise après une erreur. Les essais dans Node couvrent l’encodage du paramètre `search`, son maintien lors de la pagination, son omission après effacement et le traitement d’une erreur par les stores.

La suite du catalogue vide réussit ses deux exécutions, une par profil. Elle couvre l’accueil, la recherche et le chargement complet sur un catalogue vide.

Les essais HTTP ont utilisé exclusivement les fixtures et leurs données temporaires sur 4173. Le port était libre avant la première suite et après chacune. Les répertoires de données des fixtures ont été supprimés.

## Checklist de clôture

Pour toutes les validations, utiliser uniquement les fixtures et bases temporaires de **4173**, jamais l’instance habituelle de **8080**. Le client `www` est déjà en ESM : seuls les ajustements nécessaires au serveur de fixtures sont concernés ici. La [mise à jour des dépendances client](dependances-www.md) reste distincte.

- [x] Rejouer les tests ciblés après chaque sous-tâche. Les validations intermédiaires figurent aux points 2 à 6 et le commit `519786b` consigne la comparaison OpenAPI et les essais HTTP du point 1.
- [x] Pour la clôture, vérifier l’installation depuis les fichiers de verrouillage, `npm ls`, le lint, les contrôles de types ciblés du serveur et du client, et `npm test`. La relance complète sous Node 24.11.0 réussit après correction du transfert.
- [x] Si le minimum Node a changé, tester le démarrage et le serveur avec le client précompilé à la nouvelle borne, ainsi que le build, le lint et les tests à la borne d’outillage retenue. Le serveur précompilé est validé sous Node 24.2.0. Le build, le lint et toutes les suites réussissent sous Node 24.11.0.

### Validation initiale du 29 novembre 2026

Les vérifications de clôture portent sur `dev` au commit `8490f90`. Les bornes retenues sont Node 24.11.0 pour l’outillage et Node 24.2.0 pour le serveur avec client précompilé et les scripts de comptes.

#### Installation et contrôles sous Node 24.11.0

L’installation utilise npm 11.17.0 en mode hors ligne, avec les archives déjà en cache.

```sh
npm ci --no-audit
npm run client:install -- --no-audit
npm ls --all
npm ls --all --omit=dev
npm --prefix www ls --all
npm run lint
npm run typecheck:server
npm run typecheck:search
```

- Les deux installations réussissent et les deux verrous sont identiques à ceux du commit. Le `postinstall` racine lance `npm --prefix www install`, puis `client:install` réinstalle le client strictement depuis son verrou. npm signale des dépréciations transitives et des scripts d’installation en attente d’autorisation pour `@scarf/scarf`, `lmdb`, `msgpackr-extract` et `vue-demi`.
- Les trois commandes `npm ls` réussissent pour l’arbre racine complet, l’arbre racine de production et l’arbre client complet.
- ESLint 10.15.0 vérifie le serveur, les scripts et le client sans erreur ni avertissement.
- TypeScript 6.0.3 vérifie strictement `server/services/search.js`. Les deux stores serveur déclarent leurs contrats de recherche en JSDoc et le contrôle de leurs corps reste à activer. Côté client, `vue-tsc` 3.3.14 et TypeScript 6.0.3 vérifient le store films, le script et le template de `search.vue` et la conformité du store au contrat de recherche. Les quatre autres sources du graphe client apportent leurs signatures.

#### Suites de tests à la borne d’outillage

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm test
```

La commande se termine avec le code 1 sous Node 24.11.0. Playwright 1.65.1 utilise Chromium 158.0.8127.88 pour les profils desktop et mobile émulé.

| Étape de `npm test` | Résultat |
| --- | --- |
| `npm run build` | Vite 8.3.8 compile le client dans `www/dist`. |
| `npm run test:server` | 29 réussites. Les essais couvrent LMDB, les scripts de comptes, la recherche, les contrats HTTP et le cycle de vie du serveur. |
| `npm run test:client` | 106 réussites, dont 82 parcours Chromium et 24 exécutions des tests HTTP simulé, stores et configuration dans Node, réparties entre les deux profils. |
| `npm run test:client:empty` | 2 réussites, une par profil, sur l’accueil, la recherche et le chargement complet du catalogue vide. |
| `npm run test:client:transfer` | 8 échecs lors de l’initialisation de la fixture, avant l’écoute HTTP et les parcours de transfert. |

Dans le processus Playwright de transfert, `@sbesson/configuration-loader` 2.0.0 initialise ses couches via `consign` 0.2.0. L’erreur est levée dans `Consign.into` sur `delete require.cache[script]`. Les deux autres suites démarrent leurs fixtures dans un processus Node séparé. Hors Playwright, un lancement Node direct initialise `ConfigLoader` aux deux versions. Cette sonde hors HTTP reproduit la même erreur sous 24.11.0 lorsqu’un hook de chargement synchrone est enregistré et réussit sous 24.19.0.

```sh
node --input-type=module - <<'JS'
import { registerHooks } from "node:module";
registerHooks({ load: (url, context, nextLoad) => nextLoad(url, context) });
const { ConfigLoader } = await import("@sbesson/configuration-loader");
new ConfigLoader();
JS
```

#### Serveur précompilé et scripts sous Node 24.2.0

Avec npm 11.3.0, le démarrage consigné au point 2.5 est rejoué sur `8490f90` avec le client compilé sous Node 24.11.0. Depuis un répertoire temporaire, `node /chemin/du/checkout/index.js direct.json` utilise la configuration relative de la fixture. `/logout` répond 200 anonymement et `/` répond 401 anonymement. Une requête authentifiée à `/` reçoit le contenu exact de `www/dist/index.html`. `/api/infos` annonce le catalogue vide et `/api/users/me` renvoie le compte de fixture. `SIGTERM` arrête le serveur avec le code 0.

Les deux scripts de comptes sont vérifiés à l’import et en exécution directe, avec `--help`, `--version`, les codes 0 et 1, la migration et la reconstruction de l’index. Le lien `migration_users` créé par `npm link --offline --ignore-scripts --no-audit` dans un préfixe temporaire affiche l’aide, effectue la migration et refuse une relance. Le JSON source est identique après les essais. Lancé ensuite, `npm run test:server` réussit avec 29 tests. Le client précompilé est réutilisé tel quel pour ces vérifications.

#### Relance ciblée du transfert sous Node 24.19.0

Avec npm 11.17.0 et le même client compilé, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:client:transfer` réussit avec 8 scénarios. La relance couvre le téléchargement, l’import sans écrasement, la confirmation de remplacement ainsi que les refus et la reprise après erreur, sur desktop et mobile émulé.

Toutes les vérifications HTTP ont été exécutées en séquence et exclusivement sur les fixtures de 4173. Le port a été contrôlé libre avant et après les passages et les répertoires de données temporaires des fixtures ont été supprimés.

### Validation après correction du transfert

La [fixture de transfert](../../www/tests/transfer-fixture.js) démarre le serveur dans un processus Node distinct de Playwright. Elle réutilise le lanceur des autres suites et attend la fermeture du serveur et de LMDB avant de changer de fixture. Les scénarios conservent les injections d’un export invalide, d’une erreur d’écriture dans l’index et d’un échec de synchronisation après commit. Ces injections sont commandées par le canal privé entre les deux processus.

Sous Node 24.11.0 et npm 11.17.0, les trois commandes `npm ls`, `npm run lint`, `npm run typecheck:server` et `npm run typecheck:search` réussissent après la correction. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:client:transfer` valide les 8 scénarios avec Playwright 1.65.1 et Chromium 158.0.8127.88 sur desktop et mobile émulé.

La relance complète avec `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm test` se termine avec le code 0. Elle compile le client, puis exécute successivement les 29 tests serveur, les 106 tests de la suite client ordinaire, les 2 tests sur le catalogue vide et les 8 tests de transfert. Les vérifications HTTP ont toutes utilisé les fixtures temporaires de 4173. Le port était libre et les répertoires de données avaient été supprimés après chaque passage.

La correction concerne l’outillage de test. Les fichiers de verrouillage et le serveur sont identiques à ceux qualifiés lors de la validation initiale. Après la recompilation, l’empreinte de `www/dist/index.html` correspond à celle de la vérification sous Node 24.2.0.
