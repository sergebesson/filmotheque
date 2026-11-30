# Créer un script de déploiement de Filmothèque sur hew2

**Statut** — Terminé et validé le 30 novembre 2026.

## Contexte

Sur `hew2`, `npm run build` échoue avec Node 26.13.1 et Vite 8.4.0. L’analyseur
d’imports de Vite exige WebAssembly SIMD et Node renvoie `Wasm SIMD unsupported`.
Filmothèque conserve Vite 8.4.0. Express peut servir le client compilé sur une
autre machine depuis `www/dist`. Voir la [mise à jour de l’analyseur](https://github.com/vitejs/vite/pull/23603).

## 1. Relevé sur `hew2` le 30 novembre 2026

- [x] Relever le lancement, la configuration et les chemins de données en lecture seule.

La session GNU Screen `2885.filmotheque` était présente. Le fichier
`/home/hew/.screenrc-filmotheque` déclare pour la fenêtre `run` le répertoire de
travail `/home/www/sites/besson/famille-besson.com/serge/FTP/node`, via `ROOT_DIR`,
et la commande suivante :

```sh
node app/filmotheque/ data/filmotheque/configuration.json
```

| Élément | Relevé |
| --- | --- |
| Configuration d’instance désignée par Screen | `/home/www/sites/besson/famille-besson.com/serge/FTP/node/data/filmotheque/configuration.json`, présent sur le serveur. Il configure HTTPS sur `0.0.0.0:8081`, avec `paul3539.famille-besson.com` comme nom d’hôte. |
| Base LMDB | `/home/www/sites/besson/famille-besson.com/serge/FTP/node/data/filmotheque/filmotheque-lmdb`. Les fichiers `data.mdb` et `lock.mdb` sont présents. |
| Films | `/DISK/sdb1/films`, répertoire présent. |
| Environnement Screen | `NVM_BIN` pointe vers Node `v22.21.0`. Aucune des variables de surcharge recherchées, dont `PORT`, `DB_DIR` et `MOVIES_DIR`, n’est présente dans l’environnement des processus Screen examinés. |

Au moment du relevé, `app/filmotheque` était absent et le répertoire voisin
`app/filmotheque.sav` était présent. Aucun processus Filmothèque ni écoute sur
8081 n’ont été observés. La session Screen hébergeait toujours un serveur statique
sur 8082 qui sert `/DISK/sdb1/statics/`. Le journal `filmotheque1.log` contient
une trace d’écoute HTTPS sur 8081 le même jour à 11 h 43, heure de Paris. La
configuration effectivement chargée, la version de Node et les éventuelles
surcharges lors de ce démarrage restent à confirmer. La cause de l’arrêt est
inconnue.

## 2. Déployer les fichiers nécessaires

Le script générique exige une révision Git, `--ssh` et `--dest`. Le raccourci
`npm run deploy_hew2 -- <révision>` cible `hew@hew2` dans
`/home/www/sites/besson/famille-besson.com/serge/FTP/node/app/filmotheque`.
Ce répertoire est remplaçable en entier. Il contient uniquement les fichiers
nécessaires à l’exécution du serveur, dont son fichier de valeurs par défaut
`data/configuration.json`, ses dépendances de production et le client compilé
dans `www/dist`. La configuration d’instance, la base LMDB et les films sont hors
de ce répertoire. Le script se termine une fois les fichiers installés.
Le lancement ou le redémarrage sur `hew2` est effectué manuellement par Serge.

- [x] Écrire un script qui accepte une révision Git et prépare le serveur et le client à partir de cette même révision. Sur une machine compatible, installer les dépendances client depuis le verrou (`npm run client:install`), exécuter `npm run build` et vérifier la présence de `www/dist/index.html` avant tout transfert.
- [x] Préparer l’installation dans un répertoire temporaire sur la cible, puis remplacer `app/filmotheque` une fois les fichiers prêts. Inclure le `www/dist` complet, ressources statiques et fichiers à chargement différé compris. Installer les dépendances serveur de production sur la cible à partir du verrou, en tenant compte des modules natifs et du `postinstall` racine qui installe les dépendances client. Rendre configurables la destination SSH et le chemin d’installation.
- [x] Vérifier dans une destination de test qu’un échec de compilation ou une interruption du transfert laisse le répertoire installé intact. Rejouer le déploiement avec une autre révision et vérifier que le serveur et le client correspondent tous deux à la révision demandée.
- [x] Vérifier sur les fixtures temporaires du port 4173 que la version déployée peut démarrer avec le client précompilé et que le catalogue authentifié et l’administration chargent leurs scripts et styles.
- [x] Documenter les prérequis, le déploiement d’une révision et la commande de lancement manuel depuis le répertoire de travail relevé, avec le client précompilé et sans passer par `npm start`, dont le `prestart` relance Vite. [Procédure de déploiement](../../README.md#déploiement-dune-révision)

## 3. Qualification et première installation

- Sur une destination locale temporaire avec un transport SSH simulé, les échecs de compilation, de transfert et d’installation npm ont laissé la version en place intacte. Le remplacement de `27bf61c` par `5685de0` a été vérifié à partir des sources serveur et des empreintes des clients compilés.
- Sur les fixtures temporaires du port 4173, quatre scénarios Playwright ont réussi contre le paquet installé. Ils couvrent le catalogue authentifié et les scripts et styles différés de l’administration sur Chromium, en vue ordinateur et mobile.
- Sur hew2, GNU coreutils 9.4 propose `mv --no-copy`. Le script utilise deux renommages sur cette version. Un essai avec des répertoires jetables a confirmé le remplacement, puis la restauration de l’ancienne version après un échec provoqué au second renommage. Le script a signalé cet échec et les répertoires de test ont été supprimés.
- `npm run deploy_hew2 -- v2.0.1` a publié le commit `5685de0db7a79ca6367d67a0d8d560f10f358fec` sur hew2. Le profil SSH non interactif ne fournissait ni `node` ni `npm`. Le script a chargé la version par défaut de nvm, Node `v26.13.1`, pour préparer les dépendances. Le commit, le client précompilé et les fichiers serveur ont été vérifiés après publication. Serge garde la main sur le lancement dans Screen. L’application n’a pas été démarrée pendant le déploiement.
