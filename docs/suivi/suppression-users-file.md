# Retirer les paramètres obsolètes `storage.usersFile` et `USER_FILE`

**Statut** — À faire

## Contexte

Depuis la migration vers LMDB, le serveur lit les comptes dans la base située sous `storage.databaseDirectory`. Le script de migration reçoit le chemin du fichier JSON source via `--file`. La présence de `storage.usersFile` laisse croire que ce réglage détermine encore l’emplacement des comptes.

## Modifications attendues

- Retirer `usersFile` de la section `storage` de [la configuration par défaut](../../data/configuration.json).
- Retirer la correspondance entre `USER_FILE` et `storage.usersFile` dans [le chargeur de configuration](../../server/services/load-configuration.js).

## Critères de validation

- Le serveur de fixtures démarre sur le port 4173 et les comptes de test restent accessibles.
- Une ancienne configuration contenant `storage.usersFile` ou un environnement définissant `USER_FILE` ne perturbe pas le démarrage ni le choix du répertoire LMDB.
- Les tests de migration des comptes avec `--file` passent toujours.
