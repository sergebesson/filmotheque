# Garder le spinner de recherche visible quand le clavier mobile est ouvert

**Statut** — À faire

## Problème signalé

Sur mobile, le clavier virtuel recouvre le bas de la liste des films. Quand la recherche démarre, le clavier masque le spinner. L’utilisateur ne sait donc pas si la recherche est en cours.

## Reproduction

1. Sur un téléphone, ouvrir la liste des films et toucher le champ de recherche.
2. Saisir un titre et laisser le clavier ouvert.
3. Attendre une seconde après la dernière frappe pour que la recherche démarre.
4. Pendant le chargement, vérifier si le spinner est visible au-dessus du clavier.

Pour faciliter l’observation, retarder la réponse de la liste des films sur le serveur de fixtures du port 4173.

## Critères de validation

- Dès le lancement de la requête et jusqu’à sa fin, l’indicateur de chargement reste visible sans défilement ni fermeture du clavier.
- Le champ conserve le focus et la saisie reste possible pendant le chargement.
- L’animation s’arrête à la réception des résultats, y compris si la liste est vide, ou en cas d’erreur.
- Vérifier sur un téléphone avec le clavier virtuel ouvert, puis fermé. Contrôler aussi le chargement des pages suivantes et l’affichage sur ordinateur.

## Repères techniques

Le composant [de recherche](../../www/modules/common/search/search.vue) temporise la saisie pendant 1 000 ms. Le [composant de liste](../../www/modules/common/infinite-list/infinite-list.vue) positionne le spinner animé en bas de la zone de défilement avec `position: sticky` et `bottom: 0`.
