# Annuler les requêtes en cours à la fermeture ou au changement de fiche film

**Statut** — À faire

## Contexte

Chaque fiche charge en parallèle les informations TMDB et les statistiques du film. Si l’utilisateur ferme la fiche ou passe à un autre film, Vue démonte le composant, mais les requêtes continuent. Le booléen `closed` empêche seulement une erreur tardive de déclencher le dialogue global.

## Évolution proposée

- Créer un `AbortController` par instance de `movie-detail.vue` et appeler `abort()` dans `beforeUnmount()`.
- Transmettre son signal à `movieService.getDetails()` et à `statisticsService.getMovieStatistics()`, y compris lors d’une nouvelle tentative de chargement des détails.
- Ajouter `signal?: AbortSignal` à `ApiRequest` dans `www/common/call-api-backend.js` et transmettre le signal à `fetch()`. Les appels sans signal conservent leur comportement.
- Remplacer `closed` par la vérification du signal dans la fiche. Une annulation volontaire ne doit déclencher ni message local ni événement `ERROR`.

## Critères de validation

- Fermer une fiche pendant les deux chargements annule les requêtes encore en cours côté navigateur.
- Passer rapidement du film A au film B annule les requêtes de A. La fiche de B charge ses propres données et aucune erreur de A ne s’affiche.
- Sur la fiche active, les erreurs spécifiques à TMDB restent locales. Les autres erreurs, y compris celles des statistiques, passent toujours par le bus `ERROR`.
- Le bouton Réessayer fonctionne après une erreur TMDB temporaire. Fermer la fiche pendant cette nouvelle tentative annule aussi la requête.

Prévoir un test du passage du signal à `fetch()` et des scénarios Playwright avec des réponses retardées sur le serveur de fixtures.
