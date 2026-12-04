# Enrichir la fiche film avec les données TMDB

**Statut** — À faire

## Tâches

- [x] **Afficher la date et le mode de sortie en France.** Afficher la date complète avec son mode, par exemple « 16 décembre 2026 · En salle ». [Sorties par pays](https://developer.themoviedb.org/reference/movie-release-dates)

  - Retenir la date la plus ancienne parmi les sorties nationales en salle en France.
  - Si aucune sortie nationale en salle n’est renseignée, retenir la date la plus ancienne parmi les sorties françaises en salle limitée, en numérique, sur support physique ou à la télévision. Afficher « En salle (sortie limitée) », « VOD », « DVD / Blu-ray » ou « À la télévision » selon le mode retenu.
  - Si seules des avant-premières sont renseignées en France, afficher la plus ancienne avec le libellé « Avant-première ».
  - Si TMDB ne fournit aucune date française, afficher l’année déjà utilisée dans la fiche. Si l’année est également indisponible, masquer l’information de sortie.

- [x] **Afficher la classification par âge.** Afficher la classification française sous la date lorsqu’elle est renseignée pour la sortie, par exemple « Interdit aux −12 ans ». [Classifications par sortie](https://developer.themoviedb.org/reference/movie-release-dates) · [Référentiel des classifications](https://developer.themoviedb.org/reference/certification-movie-list)

  Si la classification française manque, afficher le code américain disponible, par exemple « PG-13 (US) », avec une explication en français au survol, au clic et au toucher. Masquer la classification si les deux pays n’en fournissent aucune. [Guide des classifications de la MPA](https://www.filmratings.com/ratings-guide/)

- [ ] **Afficher les plateformes disponibles en France.** Indiquer les plateformes où le film est disponible au moment de la consultation, par exemple Netflix, et le type d’offre (abonnement, location, achat, gratuit ou avec publicité). Créditer JustWatch pour les données de disponibilité. [Plateformes par pays](https://developer.themoviedb.org/reference/movie-watch-providers)

- [ ] **Afficher le titre original et les pays d’origine.** Afficher le titre original (`original_title`) en complément du titre français, ainsi que le ou les pays d’origine (`origin_country`) avec leurs noms en français. [Détail d’un film](https://developer.themoviedb.org/reference/movie-details) · [Schéma de l’API TMDB](https://developer.themoviedb.org/openapi/tmdb-api.json)

- [ ] **Afficher la note et la popularité.** Afficher la note moyenne TMDB sur 10 avec le nombre de votes (`vote_average`, `vote_count`), ainsi que l’indice de popularité TMDB (`popularity`). [Détail d’un film](https://developer.themoviedb.org/reference/movie-details) · [Popularité TMDB](https://developer.themoviedb.org/docs/popularity-and-trending)

- [ ] **Afficher la bande-annonce française.** Afficher une bande-annonce de langue française lorsqu’elle est référencée, en privilégiant une vidéo officielle si plusieurs sont disponibles. [Vidéos du film](https://developer.themoviedb.org/reference/movie-videos)
