# filmotheque

Présentation de mes films

Les [choix d’architecture et limites connues](docs/architecture.md) complètent
les commandes et la documentation de développement ci-dessous.

La [procédure de sauvegarde et de reprise LMDB](docs/reprise-lmdb.md) décrit
la protection des données, la restauration et le retour au stockage JSON.

<!-- TOC -->

- [Documentation sur le développement](#documentation-sur-le-développement)
  - [L'arborescence de 1er niveau](#larborescence-de-1er-niveau)
  - [Le serveur](#le-serveur)
    - [L'arborescence des sources](#larborescence-des-sources)
    - [server.js](#serverjs)
    - [Les stores](#les-stores)
    - [l'API](#lapi)
      - [l'arborescence](#larborescence)
      - [api.js](#apijs)
      - [module API](#module-api)
    - [le context](#le-context)
  - [www le client Vue 3 compilé](#www-le-client-vue-3-compilé)
    - [L'arborescence des sources](#larborescence-des-sources-1)
    - [Structure de la page](#structure-de-la-page)
    - [Les stores](#les-stores-1)
    - [Installation et démarrage](#installation-et-démarrage)
    - [Clé API TMDB](#clé-api-tmdb)
    - [Déploiement d’une révision](#déploiement-dune-révision)
    - [Vérifications](#vérifications)

<!-- /TOC -->

## Documentation sur le développement

### L'arborescence de 1er niveau

* **data** : Contient les données de base (fichier de conf, certificat ssl de test, etc ...). n'est pas utilisé en production
* **scripts** : contient les scripts par exemple de migration.
* **server** : contient le code source du serveur (backend)
* **www** : contient le code source de l'interface utilisateur (frontend)

l'`index.js` ne fait que lancer le serveur.

### Le serveur

Les sources du serveurs se trouve donc dans le répertoire `server`.

#### L'arborescence des sources

* **api** : Contient les sources de l'api url `/api`
* **authentification** : router express gérant l'authentification
* **public** : router express gérant les pages publiques (ne réclamant pas d'authentification)
* **services** : Services générales
* **static** : router express délivrant les pages statiques du site (il faut être authentifié pour recevoir ces pages)
* **stores** : Gestion des différents store de donnée.

#### server.js

Démarre le serveur après l'avoir initialisé.

Pour cela voici les actions qu'il effectue :

1. Initialisation du context
    * Chargement de la configuration
    * Initialisation le logger
    * Ouverture de l’environnement LMDB partagé
    * Initialisation des stores
1. Initialisation de middleware ou router
    * compression des réponses
    * Validation de l'url d'appel
    * gestion du favicon
    * gestion des pages publiques
    * authentification
    * gestion des pages statiques
    * gestion de l'API
    * gestion des erreurs
1. Lancement du serveur
1. Gestion de l'arrêt HTTP puis de LMDB sur SIGINT et SIGTERM ; SIGUSR1 redémarre seulement HTTP

#### Chargement des statistiques

Si la fenêtre est trop basse pour afficher l’en-tête du tableau et l’espace réservé
à l’indicateur de chargement, le premier chargement de l’onglet actif peut être différé.
Il suffit d’agrandir la fenêtre jusqu’à ce que ces deux éléments tiennent dans la liste.
Le chargement démarre alors automatiquement, sans avoir à actualiser la page.

#### Les stores

On trouve les stores dans le répertoire `/stores`.

Le nom du fichier javascript doit d'être du style `<name>.store.js` et doit exporter une class du même nom (`<name>Store`) mais avec la 1ere lettre en majuscule.

Exemple, pour le store `movies` le fichier source est `movies.store.js` et export la class `MoviesStore`.

Cette class recevra, lors de son constructeur, le context (avec la configuration et le logger) et devra contenir une méthode `initialize()` permettant d'initialiser le store.

Le serveur instancie les stores, les ajoute au contexte, puis appelle leur méthode `initialize()`.
Un store peut aussi définir une méthode `close()`, synchrone ou asynchrone.
À l’arrêt complet, le serveur arrête HTTP, attend les méthodes `close()`, puis ferme LMDB.
Avec `SIGUSR1`, seul HTTP redémarre.

#### l'API

##### l'arborescence

* **modules** : contient le code d'un module
* **openapi** : Fichier yml d'openapi globale à l'API
* **services** : service général de l'API

##### api.js

Génère le router express de l'api.

Pour cela il met en place les routes suivantes pour le chemin `/api` :

* **\<all>** : contrôle api via openapi (utilisation de `express-openapi-validator`, `swagger-parser`)
* **/** : Accès à la documentation openapi (utilisation de `swagger-ui-express`)
* **/\<modules>** : Mise en place du router des modules avec le control des droits admin
* **Gestion d'erreur** : Mise en place des middleware d'erreur (erreur openapi et générale)

##### module API

Un module API correspond aux routes du chemin `/api/<module>`.

Les sources des modules se trouve dans le répertoire `server/api/modules/<module>`

On doit trouver à la racine du répertoire du module un fichier `<module>.module.js`

Ce dernier doit exporter deux propriétés :

* **authorizedRoutes** : doit être un object contenant deux propriétés :
  * **admin** : array de regExp des routes accessible que par l'admin
  * **all** : array de regExp des routes accessible par tous les utilisateurs
* **routerFactory** : function recevant le context et retournant un router express contenant les routes du module.

On doit trouver également à la racine du module un répertoire `openapi` qui devra contenir au moins le fichier `openapi.yml` qui devra contenir les `tags` et `paths` spécifique au module.

#### le context

Le context contient :

* **configLoader** : object de type ConfigLoader (`@sbesson/configuration-loader`) permettant de récupérer les options de configuration.
* **logger** : logger (`winston`)
* **database** : environnement LMDB partagé par les stores.
* **\<store>** : Accès à l'instance des stores.

### www le client Vue 3 compilé

Le serveur sert uniquement le client compilé dans `www/dist`.

Le client utilise Vue 3, Vue Router 5, Vuetify et Vuelidate 2, avec des composants
`.vue` compilés par Vite. Les templates ne sont plus compilés dans le navigateur.
L'Options API (`data`, `computed`, `watch`, `methods`) est conservée. Les styles
propres à chaque composant figurent dans son fichier `.vue`. Le bloc `<style>`
du composant racine [filmotheque.vue](www/modules/filmotheque/filmotheque.vue)
regroupe la palette et les styles communs.

#### L'arborescence des sources

* **common** : module vuejs commun à tous
* **modules** : module vuejs
* **stores** : les stores
* **app.js** : le module de lancement de l'application et lancement vuejs
* **eventBus.js** : Bus d'événement global à toute l'application, utilisant mitt
* **public** : page d'erreur et icône de l'application, copiées à la racine de `dist`
* **index.html** : Page principal de l'application
* **dist** : client compilé servi par Express, non versionné

#### Structure de la page

```text
----------------------------------------------------
| ------- ---------------------------- ----------- |
| | nav | |   tools bar route view   | | profile | |
| ------- ---------------------------- ----------- |
|                                                  |
| ------------------------------------------------ |
| |                                              | |
| |                                              | |
| |                                              | |
| |                                              | |
| |               main route view                | |
| |                                              | |
| |                                              | |
| |                                              | |
| ------------------------------------------------ |
----------------------------------------------------
```

Cette structure est géré par le module principal `filmotheque`.
Chaque route doit définir une tools bar de la rubrique et bien-sur l'affichage principal de la rubrique dans le main route view.

#### Les stores

Les stores restent des objets singletons de données récupérées via l'API REST,
avec un `state` rendu réactif par `reactive()`. Ils sont référencés dans le `data`
des composants pour mettre à jour l'affichage dès qu'une donnée change.

#### Installation et démarrage

Le développement (installation, lint, compilation et tests) utilise **Node 24 ≥24.11** ;
`.nvmrc` permet de sélectionner cette branche avec `nvm use` après `nvm install`.
Le manifeste client exige **22.x à partir de 22.22, ou ≥24.11**, conformément aux
dépendances d'outillage de Vue Router 5. Le manifeste racine exige
**Node ≥24.2.0** pour servir un client déjà compilé et exécuter les scripts de
comptes, qui utilisent `import.meta.main`. La commande `npm start` reconstruit
le client et nécessite donc le Node d'outillage.
Le client dispose de ses propres dépendances et de son propre `package-lock.json`,
dans `www`, séparément des dépendances du serveur à la racine.

```sh
npm install
npm start
```

`npm install` (ou `npm i`) à la racine installe aussi les dépendances de `www`
grâce au script `postinstall`. `npm ci` à la racine déclenche également ce script,
qui exécute `npm install` dans `www`. Pour réinstaller le client strictement à
partir de son verrou, utiliser `npm run client:install` (`npm --prefix www ci`).
L'option `--ignore-scripts` désactive l'installation automatique du client.

`npm start` compile le client avant de démarrer Express sur `http://localhost:8080`,
avec l'authentification existante. Pour utiliser une configuration spécifique,
exécuter `npm run build` puis `URL_SERVER=localhost node index.js chemin/configuration.json`.

Les fichiers YAML restent pris en charge. Depuis `@sbesson/configuration-loader` 2.0.0,
certaines valeurs YAML sont interprétées différemment : par exemple, `port: 04173`
vaut `2171` (octal). Écrire `port: 4173` pour un port décimal.

Le stockage est désormais dans le sous-répertoire `filmotheque-lmdb` du
`storage.databaseDirectory` configuré ; ce répertoire est exclu de Git.
**Aucune bascule des données habituelles n’est automatique.** Le démarrage ne
cherche ni ne lit les anciens fichiers JSON des comptes. Si la base de comptes
LMDB est vide, le compte initial existant est créé avec son index dans une
transaction, même si cette base a déjà été utilisée puis vidée. Un échec avant
commit laisse la base vide et permet une reprise au démarrage suivant ; une base
non vide est conservée sans modification.

Le catalogue démarre **vide**. Aucun catalogue JSON n’est lu et aucun
répertoire de vidéos n’est parcouru au démarrage. L’import se déclenche uniquement
par l’opération administrateur `POST /api/movies/initialize`, accessible dans la
documentation interactive `/api` ; le client Vue n’a pas de bouton d’import.
Cet import remplace le catalogue entier, atomiquement : TMDB est
obligatoire et devient aussi `_id`, le premier fichier valide dans l’ordre
lexicographique est retenu en cas de doublon et un inventaire sans film valide
est refusé sans vider la base. L’import différentiel n’est pas implémenté.
Les anciens liens de téléchargement JSON ne sont pas repris.
Les redémarrages conservent le catalogue LMDB existant.

**« Tout charger » — limite acceptée (REV-01).** Ce bouton réservé à l’administrateur
utilise le nombre de films obtenu à l’ouverture de l’application. Si ce nombre
est indisponible ou si un import a augmenté la taille du catalogue depuis,
la pagination peut omettre certains films ou afficher des doublons.
Comme seul l’administrateur peut lancer l’import, cette limite est acceptée
pour éviter une requête supplémentaire. Après un import, recharger la page
et attendre que le nombre de films apparaisse dans le titre de l’onglet
avant de cliquer sur « Tout charger ».

Dans un deuxième terminal, `npm run build:watch` reconstruit le client à chaque
modification. Recharger le navigateur pour voir le résultat ; aucun autre serveur
web n'est nécessaire. Les URL avec hash (`#/movies`, `#/users/list`, etc.) sont conservées.

#### Clé API TMDB

Pour les informations TMDB de la fiche film, renseigner la clé API v3 dans
`tmdb.apiKey` dans le fichier JSON ou YAML de l’instance, conservé hors du dépôt.
La valeur « à définir » dans la configuration par défaut sert de repère.
La variable d’environnement `TMDB_API_KEY` du processus serveur est prioritaire
sur le fichier. Redémarrer le processus après une modification.

Ce réglage est facultatif. Pour un film du catalogue, la route authentifiée
`GET /api/movies/{movie_id}/details` répond 503 si la clé est absente, vide
ou vaut « à définir ». Le serveur démarre et la liste Films, le téléchargement et le
streaming restent accessibles. Le réglage est réservé au serveur, à l’écart
de la configuration envoyée au navigateur et des journaux.

[Authentification de l’API TMDB](https://developer.themoviedb.org/docs/authentication-application)

#### Déploiement d’une révision

Lancer [`scripts/deploy.sh`](scripts/deploy.sh) depuis la racine du dépôt, avec
[`deploy-remote.sh`](scripts/deploy-remote.sh) à côté. La révision Git, la destination
SSH et le chemin absolu d’installation sont obligatoires.

```sh
scripts/deploy.sh v2.0.1 \
  --ssh hew@hew2 \
  --dest /home/www/sites/besson/famille-besson.com/serge/FTP/node/app/filmotheque
```

Le raccourci npm pour hew2 utilise cet hôte et ce chemin. La révision reste
obligatoire.

```sh
npm run deploy_hew2 -- v2.0.1
```

La machine de compilation doit disposer de Git, Bash, OpenSSH, `tar`, `sha256sum`,
de Node et npm compatibles avec la révision, et du SIMD WebAssembly requis par Vite.
Sur le serveur, le script utilise le `node` et le `npm` du profil Bash de connexion.
S’ils sont absents et que nvm est installé, il charge la version par défaut de nvm
pour la durée de la commande. Le compte SSH doit pouvoir écrire dans le
répertoire parent de la destination. La cible doit disposer de `tar`, `sha256sum`,
`flock`, GNU `mv` avec l’option `--no-copy` et d’un accès aux paquets npm de production.

Le script extrait le commit dans un dossier temporaire, compile le client depuis
son verrou et transfère l’archive complète. Sur la cible, il installe les dépendances
serveur à partir du verrou, puis publie le répertoire. Lors d’un remplacement,
l’ancienne installation est conservée au chemin de sauvegarde affiché. Le champ
`filmothequeCommit` du `package.json` installé indique le commit publié.

Si `mv` propose `--exchange`, le script vérifie que le système de fichiers permet
l’échange atomique avant de l’utiliser. En l’absence de cette option, il renomme
l’ancienne installation vers la sauvegarde, puis met la nouvelle en place. Le
chemin d’installation est brièvement absent entre ces deux opérations. Si le
second renommage échoue, le script restaure l’ancienne installation. Si la
restauration échoue, la sauvegarde est conservée au chemin affiché.

La configuration d’instance, les données LMDB et les films sont à placer hors du
répertoire d’installation. Celui-ci contient le fichier de valeurs par défaut que le
serveur charge au démarrage. Si Filmothèque tourne déjà, l’arrêter manuellement
avant de remplacer son répertoire. Serge lance ensuite l’application sur hew2 depuis
le répertoire de travail suivant, avec le Node configuré dans Screen.

```sh
cd /home/www/sites/besson/famille-besson.com/serge/FTP/node
node app/filmotheque/ data/filmotheque/configuration.json
```

Cette commande utilise le client précompilé. `npm start` déclenche une compilation
via `prestart` dans le dépôt de développement.

#### Migration ponctuelle des comptes JSON

Exécuter le script **application arrêtée** sur la destination choisie.
`--config` désigne la configuration de cette destination,
avec les mêmes surcharges d’environnement que l’application, notamment `DB_DIR`.
`--file` désigne le fichier `users.documents.json` au format `json-db` : un objet
indexé par login dont chaque document contient le même `name` et son `password`.
L’ancien format historique avec `passwd` n’est plus pris en charge.

```sh copy Copy User Migration
node scripts/migration_users.js --config /chemin/configuration.json --file /chemin/source/users.documents.json
```

La migration suppose une destination cohérente entre comptes et index, comme le
garantissent les transactions du store ; elle ne réalise pas d’audit préalable de
l’index. Le contrôle préalable compte uniquement les comptes : la base doit être
vide, avec une seule exception pour le compte initial `serge`, strictement inchangé,
qui peut être remplacé après un premier démarrage. Tous ses champs doivent
correspondre aux valeurs initiales, mot de passe compris. Le script
supprime ce compte et son index puis importe les comptes JSON dans la même
transaction ; un échec avant commit restaure l’état initial. Le compte importé
reçoit un nouvel UUID, comme les autres comptes migrés.

Tout compte modifié ou autre compte entraîne un refus, sans fusion ni écrasement.
Dans ce cas, choisir une nouvelle destination vide ; ne pas
vider une base existante pour contourner le refus. Les films LMDB présents ne sont
pas modifiés. Aucun marqueur ne prouve l’historique du compte initial : si une
migration produit uniquement un compte identique aux valeurs initiales, une relance
reste autorisée et lui attribue un nouvel UUID. Cette exception ne doit donc pas
être utilisée comme mécanisme de mise à jour récurrente.

Le script valide toute la source, conserve exactement noms, mots de passe,
profils, avatars et état actif, sans reprendre `__private__`. Il attribue les UUID
et construit l’index SHA-256 dans une transaction globale, attend la
synchronisation disque puis vérifie les comptes et les comptages des comptes et de
l’index avant de confirmer la réussite. Une source vide, invalide ou incohérente est refusée ;
un échec d’exécution renvoie un code de sortie non nul. Une erreur de confirmation
disque après commit ne signifie pas que les écritures ont été annulées : vérifier
la destination avant toute nouvelle tentative.

**Les fichiers JSON restent inchangés.** Le script ne lit pas le fichier de
structure, ne supprime aucun fichier et n’a aucune option de suppression. Un
éventuel nettoyage est manuel et distinct, après validation de la bascule et
conservation des sauvegardes nécessaires au retour arrière.

Avant le premier import, vérifier que le compte administrateur migré peut se
connecter et que `/api/infos` annonce zéro film sur une destination neuve.
Lancer ensuite l’import manuellement dans `/api`. Comparer le catalogue à
l’inventaire retenu, pas à l’ancien JSON : `date_added` est le jour UTC du `mtime`
courant. Un rapport `success: false` peut accompagner un remplacement effectivement
commité si des films ont été retenus. Vérifier les téléchargements par TMDB.
Voir la [procédure de sauvegarde et de reprise](docs/reprise-lmdb.md) avant toute
intervention sur les données habituelles.

#### Import et export des utilisateurs

Dans le menu administrateur, ouvrir **import / export**. L’onglet **Exporter**
télécharge tous les comptes actifs et inactifs dans un JSON, sans les films.
Le fichier n’est pas chiffré et contient les mots de passe en clair. Utiliser
HTTPS hors développement local et conserver le fichier sur un support privé chiffré.

Dans **Importer**, choisir un JSON exporté par Filmothèque et vérifier le nombre
de comptes. **Importer les comptes** ajoute seulement les logins manquants, sans
changer la casse ni les accents, et affiche le nombre de comptes ajoutés et ignorés.

Par protection, l’import est limité à **100 Kio (102 400 octets)**. Au-delà,
l’interface refuse le fichier avant l’envoi ; si l’API est appelée directement,
elle répond `413` sans modifier les comptes. Ce plafond ne s’applique pas à
l’export : un fichier plus volumineux reste téléchargeable, mais ne peut pas être
réimporté tel quel avec la limite actuelle. Ce JSON ne remplace pas un
[cliché LMDB](docs/reprise-lmdb.md).

Pour **Remplacer les comptes**, exporter d’abord les comptes de destination, puis
utiliser l’action et la confirmation distinctes. Les comptes ordinaires absents
du fichier sont supprimés et ceux de même login sont remplacés. L’administrateur
de destination, ses identifiants et les films restent inchangés. Le fichier doit
contenir au moins un compte ordinaire. L’API active ce mode uniquement avec
`POST /api/users/admin/import?mode=replace` et renvoie le nombre de comptes retirés
et importés (`number_removed` et `number_imported`).

La liste se rafraîchit à sa prochaine ouverture. Une durabilité non confirmée ne
signifie pas que l’import a été annulé. Vérifier la liste avant toute nouvelle
tentative si le résultat est incertain : le fichier n’est jamais renvoyé automatiquement.

#### Reconstruction de l’index des comptes

`users` reste la source de vérité. En cas d’index `usersByLogin` incomplet ou
incorrect, l’administrateur peut appeler **`POST /api/users/admin/index/rebuild`**,
sans corps de requête, depuis la documentation interactive `/api`. La réponse
contient `number_indexed_users`. Les accès anonymes ou non administrateurs sont refusés.
Le contrôle d’accès utilise le compte identifié par l’authentification de chaque
requête, indépendamment des autres requêtes reçues pendant la lecture du corps JSON.
`GET /api/users/me` utilise aussi cette identité propre à la requête, sans utilisateur
connecté partagé dans le store. Si le compte est supprimé avant la lecture de ses
informations, la réponse est 401, sans divulgation d’un autre compte.

Si l’entrée de l’administrateur est elle-même défectueuse, l’authentification HTTP
ne permet plus cette opération. Utiliser alors le script **application arrêtée** :

```sh copy Copy Login Index Rebuild
node scripts/rebuild_users_login_index.js --config /chemin/configuration.json
```

Vérifier la destination choisie et les surcharges d’environnement, notamment
`DB_DIR`, comme pour la migration. L’arrêt de l’application est un prérequis
opérateur, pas un arrêt effectué par le script. Aucune authentification HTTP n’est
requise par le script ; son exécution exige l’accès local aux fichiers LMDB.

L’API et le script appellent `UsersStore.rebuildLoginIndex()` : vidage de l’index puis
reconstruction depuis les noms exacts et UUID existants, dans une transaction
unique. Une entrée absente, incorrecte ou orpheline est réparée ; aucun compte,
film ou JSON n’est modifié. Une base de comptes vide donne un index vide, sans
création du compte initial. Aucun traitement automatique n’est ajouté au démarrage.

Un compte invalide, deux comptes au même login, une collision d’empreinte ou une
erreur d’écriture avant commit annulent toute la reconstruction et conservent
l’ancien index. Le succès attend la synchronisation disque ; le script confirme
ensuite la fermeture et renvoie un code non nul en cas d’échec. Une erreur de
confirmation après commit ne signifie pas que l’ancien index a été restauré :
vérifier la destination avant de conclure à un échec de la réparation. Cette
opération ne répare pas les documents des comptes eux-mêmes.

#### Vérifications

```sh
npm run lint
# Si aucun Chromium système ou personnalisé n’est disponible
npx --prefix www playwright install chromium
npm test
```

Le lint utilise ESLint 10 et deux configurations flat indépendantes :
`eslint.config.js` (serveur et scripts ESM) et `www/eslint.config.js` (JS/Vue).
Le lint vérifie aussi les deux configurations. Il exclut `data`, les fichiers
cachés ordinaires et les sorties générées. Les globals Node des tests
et de Playwright restent limités aux fichiers concernés, pas aux composants Vue.
Les presets récents sont ajustés pour conserver les anciennes règles et leurs
sévérités, dont `vue/no-mutating-props` avec `shallowOnly: true`. Le durcissement
accepté de `no-shadow-restricted-names` contrôle aussi les noms de classes/imports ;
une classe nommée `Infinity` est désormais refusée. Il ne s'agit pas d'un typage.

Pour VS Code, utiliser une extension ESLint compatible avec ESLint 10.
Réglages locaux utilisés dans ce checkout (`.vscode` est ignoré par Git) :

```json copy Copy ESLint Settings
{
  "eslint.runtime": "node",
  "eslint.workingDirectories": [".", "./www"],
  "eslint.validate": ["javascript", "vue"]
}
```

Le binaire `node` vient du `PATH`. Ouvrir l'éditeur depuis un environnement Node 24
(après `nvm use`), puis redémarrer son serveur ESLint si l'éditeur était déjà lancé
avec un autre Node. Aucune CI ni correction automatique à l'enregistrement n'est activée.

Depuis la racine du dépôt, sous Node 24, lancer les contrôles TypeScript du serveur et du client avec la commande suivante.

```sh
npm run typecheck
```

Pour vérifier un seul périmètre, utiliser `npm run typecheck:server` ou
`npm run typecheck:client`. Depuis `www/`, `npm run typecheck` vérifie uniquement le client.

Le contrôle client couvre `www/common`, `www/services`, `www/stores` et la recherche.
Il utilise TypeScript **6.0.3** et les versions verrouillées de `vue-tsc` et
`@types/lodash` installées par `npm run client:install`. TypeScript 7 n'est pas
utilisé : son compilateur natif ne fournit pas l'API attendue par `vue-tsc` 3.3.14.
Ce contrôle n'est appelé ni par `npm test`, ni par le build ou le lint, et n'active
aucune CI. Il n'émet aucun fichier JavaScript.

`www/tsconfig.json` inclut les fichiers JavaScript de ces trois répertoires,
`search.vue` (script et expressions du template) et `tests/search-contract.check.js`.
Ce dernier vérifie que le store des films respecte le contrat de recherche et que
son action renvoie `Promise<void>`. Il ne s’exécute ni dans Playwright ni dans
l’application. Pour consulter la liste des fichiers chargés, y compris les
déclarations des dépendances, utiliser la commande suivante.

```sh copy Copy Client Typecheck Graph
npm --prefix www run typecheck -- --listFilesOnly
```

Les fichiers JavaScript contrôlés commencent par `// @ts-check` et utilisent
JSDoc. Ajouter cette directive aux nouveaux fichiers des trois répertoires.
Avec `checkJs: false`, les autres fichiers JavaScript importés sans directive
fournissent leurs signatures sans contrôle de leur corps. Le mode strict et
`noImplicitAny` sont activés. `skipLibCheck` exclut la vérification des déclarations
des dépendances.

Le transport expose le corps des réponses sous le type `unknown`. Les services
décrivent les données attendues d’après les schémas OpenAPI du serveur.
Ces annotations ne valident pas le JSON reçu à l’exécution. Le contrôle ne couvre
pas les autres composants Vue, les clés textuelles des watchers ni la concurrence.

`npm test` compile le client, lance les tests serveur LMDB, puis les suites
Playwright ordinaires, catalogue vide et transfert des utilisateurs, successivement.
`npm run test:server` utilise de vraies bases LMDB temporaires et le serveur HTTP
sur 4173. `npm run test:client`, `npm run test:client:empty` et
`npm run test:client:transfer` réutilisent la dernière compilation. Ne pas lancer
ces suites en parallèle : elles partagent le port 4173. Les tests serveur, comme
les autres outils de développement, s’exécutent sous Node 24 ≥24.11.

Les tests Playwright démarrent le vrai serveur Express sur le port **4173**, avec
des bases et des fichiers de films temporaires supprimés à l'arrêt. Ils couvrent
les parcours films et utilisateurs sans utiliser les données de `data`. Le port
4173 doit être libre ; un serveur déjà lancé n'est pas réutilisé. Ne pas lancer
ces tests contre l'application normale de `npm start` sur 8080. Les deux serveurs
servent toutefois le même `www/dist`, reconstruit par `npm test`.

Sous Linux, la suite principale et la suite de transfert exécutent chacune
les profils `desktop` et `mobile` en parallèle avec un worker par profil. Chaque profil démarre son propre
serveur sur le port 4173 (`localhost` et `127.0.0.2`, respectivement), avec
sa propre base LMDB, ses films et ses compteurs. Si la seconde adresse locale
est indisponible, lancer `PLAYWRIGHT_SERIAL=true npm test` pour retrouver
l’exécution séquentielle sur `localhost`. Ce mode est utilisé par défaut hors
Linux. La suite du catalogue vide reste séquentielle.

La suite du transfert démarre successivement une source et une destination LMDB
distinctes pour chaque profil Playwright. Le JSON de test est supprimé après
lecture et les traces réseau de cette suite sont désactivées.

Les trois suites Playwright utilisent automatiquement `/usr/bin/chromium` si ce
fichier est exécutable, y compris lorsqu’elles sont lancées séparément avec
`npm run test:client`, `npm run test:client:empty` ou `npm run test:client:transfer`.
Sinon, Playwright utilise son propre navigateur. Un chemin fourni
dans `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` reste prioritaire pour les trois suites.

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/chromium/chrome npm test
```

Les projets `desktop` (1280 × 800) et `mobile` (390 × 844, `isMobile` et tactile)
utilisent tous les deux **Chromium**. Ce n'est ni Safari/iOS, ni Firefox, ni un
appareil physique. Les parcours navigateur, y compris le lecteur non administrateur,
utilisent la page du projet ; le lecteur surcharge seulement l'authentification.
Le projet `desktop` exécute une seule fois les tests sans navigateur. Les tests
HTTP, stores et configuration simulent `fetch` dans Node. Les tests de diffusion
vidéo interrogent le serveur de fixtures.
Les variantes de versions du flash, de fuseaux horaires et de noms d'utilisateurs
COR-02 sont toutes couvertes sur ordinateur. Sur mobile, Playwright conserve
une ouverture du flash, une mise à jour sans ouverture, le fuseau Europe/Paris
et un nom contenant `%23`. Le projet mobile exclut les cas marqués `@desktopOnly`.
COR-02 vérifie la recherche, l’avatar, le lien et le rechargement pour chaque nom.
Les noms contenant `#` et `%23` suivent aussi le parcours complet de création,
de modification et de suppression. Pour les erreurs de contrôle du nom et de
chargement du détail, la reprise est vérifiée avec une erreur JSON sur les deux
profils et avec les erreurs HTML et réseau sur ordinateur.

Pour enregistrer les captures d’écran prévues à chaque étape des scénarios,
lancer `SCREENSHOTS=true npm test`. Par défaut, Playwright conserve les captures
automatiques en cas d’échec uniquement. La suite de transfert garde les captures
automatiques et les traces désactivées pour protéger les mots de passe, même
avec `SCREENSHOTS=true`. Seules les captures explicitement prévues par cette
suite sont alors enregistrées. Les captures peuvent contenir des données de test.

Le rapport Playwright affiche la durée de chaque scénario. Pour mesurer la durée
totale, compilation et tests serveur compris, lancer `time npm test` sous Bash.
Les traces Playwright sont désactivées par défaut. Avec `TRACE=true npm test`,
Playwright enregistre les traces et conserve celles des tests en échec pour la
suite principale et le catalogue vide. La suite de transfert les désactive
même avec `TRACE=true` pour protéger les mots de passe.

Dans `client.spec.js`, une fixture automatique surveille les exceptions JavaScript
non interceptées de toutes les pages du contexte, avant navigation et jusqu'à la
fin du scénario. Aucun message n'est exempté, même dans les scénarios d'erreurs API
volontaires : ceux-ci vérifient leurs dialogues et leur récupération, sans autoriser
de rejet non géré. Les diagnostics `console.error` ne sont pas assimilés à des
exceptions ; une réponse HTTP refusée peut en produire sans erreur JavaScript.
Le contrôle d'absence du dialogue ERREUR en fin de scénario reste en place.

Cette surveillance ne voit pas une erreur consommée par le gestionnaire Vue : elle
passe alors par le dialogue commun, qui ignore les erreurs suivantes tant qu'il est
ouvert. Elle ne promet pas de détecter toutes les erreurs internes. Le flash automatique
est neutralisé dans les parcours ordinaires par `last_version = '999.0.0'` ; des
scénarios dédiés vérifient sa politique de versions major/minor, l’exclusion des
patchs, sa persistance et son ouverture manuelle. La priorité de requêtes réordonnées
n'est pas garantie par cette suite. Hors du contrat de recherche contrôlé séparément par
`typecheck:client`, les commentaires de contrats ne sont pas vérifiés par un outil
de typage.

La compilation et les résultats des tests ne sont pas versionnés. Après une
modification des dépendances du client, utiliser `npm --prefix www install` pour
mettre à jour son verrou, puis reconstruire le client.
