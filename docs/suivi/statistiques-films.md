# Statistiques de téléchargement et de visionnage des films

**Statut** — Terminé.

## Objectif

Compter les téléchargements et les visionnages en streaming par film et par compte.
L’administrateur consulte les deux séries de totaux dans **Statistiques** et les
totaux d’un compte dans sa fiche, sous **Gestion des utilisateurs**.

## Confidentialité

- Persister uniquement les deux totaux par film et les deux totaux par compte. Le serveur conserve la clé de déduplication film-compte et son échéance uniquement en mémoire, jusqu’à expiration ou arrêt du processus.
- Garder les journaux de Filmothèque exempts de tout lien entre le compte et le film et de toute clé de déduplication.

## Règles de comptage

- **Par film et par utilisateur** — Chaque téléchargement ou visionnage admissible ajoute une unité au compteur du film et à celui du compte.
- **Téléchargement** — Compter un téléchargement complet lorsque le serveur a terminé d’envoyer le fichier. Cette mesure reflète le transfert côté serveur. Un transfert interrompu ou en échec ne compte pas.
- **Streaming** — Le premier démarrage effectif dans chaque ouverture du lecteur envoie un seul signal. L’ouverture sans lecture, le chargement préalable, une erreur avant lecture, les requêtes `Range`, une reprise après pause et un déplacement dans la vidéo n’ajoutent aucun visionnage.
- **Visionnages répétés** — Le premier signal pour une paire film-compte compte. Les suivants sont ignorés jusqu’à l’expiration de la fenêtre, fixée par défaut à 30 jours depuis le dernier visionnage compté. Une lecture ignorée ne repousse pas l’échéance. À l’échéance, le prochain signal peut compter. Le réglage `statistics.viewingWindowDays` accepte un nombre entier positif de jours.
- **Démarrage et redémarrage** — Les totaux démarrent à zéro à la mise en service et sont conservés après redémarrage. Un redémarrage complet vide les clés en mémoire. La lecture suivante peut donc compter avant la fin de la fenêtre précédente.

## Sous-tâches

- [x] **1. Stocker les compteurs.** Mettre à jour dans une même transaction le compteur du film et celui du compte authentifié. Utiliser l’identifiant TMDB du film pour retrouver ses totaux après réimport du catalogue et l’UUID du compte pour distinguer deux comptes successifs qui ont le même login. [Architecture et décisions techniques](../architecture.md)

  Vérifier les valeurs à zéro, la persistance après redémarrage et réimport, les compteurs d’un compte recréé et l’absence de perte d’incréments lors d’actions simultanées.

- [x] **2. Compter les téléchargements terminés.** Incrémenter les compteurs quand le serveur a fini d’envoyer le fichier complet. Retirer l’association entre le login et le nom du fichier du message de fin de téléchargement. [Envoi du fichier et journal](../../server/api/modules/movies/movies.middleware.js#L41-L62)

  Vérifier qu’un transfert complet ajoute une unité aux deux compteurs, et qu’un transfert interrompu ou un fichier indisponible les laisse à leur valeur précédente.

- [x] **3. Compter les démarrages de lecture.** Envoyer un seul `POST` par ouverture avec lecture effective. Dédupliquer côté serveur par ID TMDB et UUID du compte authentifié, en mémoire, pendant la fenêtre calculée depuis le dernier visionnage compté. Nettoyer les clés expirées. [Lecteur vidéo](../../www/modules/movie-list/components/movie-player.vue) · [Routes de streaming et de visionnage](../../server/api/modules/movies/openapi/openapi.yml)

  Vérifier qu’une ouverture sans lecture ou une erreur avant lecture ajoute zéro. Une première lecture compte une fois, y compris avec déplacements, reprises après pause, requêtes `Range` ou signaux répétés. Une nouvelle ouverture dans la fenêtre laisse les totaux identiques, et une lecture à l’échéance ajoute un visionnage. Vérifier la durée configurée, l’indépendance des films et des comptes, et le comportement après redémarrage.

  À l’arrêt complet, le serveur arrête HTTP, attend les méthodes `close()` facultatives des stores, puis ferme LMDB. Le store de statistiques annule son minuteur et libère les clés en mémoire. Un redémarrage HTTP par `SIGUSR1` préserve les stores et la fenêtre de visionnage. [Cycle de vie des stores](../../README.md#les-stores)

  Validation sur les fixtures du port 4173. Les 36 tests serveur et les 12 essais ciblés du lecteur et du streaming sont passés. Les tests d’arrêt couvrent la fermeture asynchrone, l’échec d’un nettoyage et la préservation des clés lors d’un `SIGUSR1`.

- [x] **4. Exposer les totaux à l’administration.** Fournir à l’interface les téléchargements, les visionnages et leur somme par film et par compte, y compris les zéros. Réserver ces données aux administrateurs.

  `GET /api/statistics/movies` renvoie les films du catalogue avec leur titre et leur identifiant TMDB. `GET /api/statistics/users` renvoie les comptes existants avec leur pseudo et leur login. Le login sert aussi à charger l’avatar existant et distingue les comptes qui partagent un pseudo. [Contrat OpenAPI](../../server/api/modules/statistics/openapi/openapi.yml)

  Les deux routes utilisent `page` et `page_size` avec les mêmes conventions que les listes existantes et répondent avec `Cache-Control: no-store`. Le serveur trie toute la liste avant de la paginer, par total décroissant, puis par titre et identifiant TMDB pour les films, ou par pseudo et login pour les comptes. Les totaux sont relus à chaque requête. Si un total change entre deux pages, une ligne peut changer de position dans le classement.

  Le tri reste en JavaScript pour l’instant. LMDB conserve les compteurs par identifiant. La lecture directe du classement par page nécessiterait un index dédié à maintenir à chaque changement de compteur, de film ou de compte. Réexaminer ce choix si une mesure sur un catalogue représentatif montre que le tri ralentit le chargement des pages.

  Validation sur les fixtures du port 4173. Le test HTTP vérifie l’ordre des lignes, le départage des égalités, les limites de page, les valeurs à zéro, les comptes recréés et le refus d’accès à un utilisateur authentifié non administrateur.

- [x] **5. Ajouter la page Statistiques.** Ajouter son entrée au menu administrateur et afficher les totaux par film et par compte sur la page.

  Le libellé **Statistiques** sert dans le menu et en titre. La page affiche le sous-titre **Totaux cumulés des téléchargements et des visionnages** et comporte deux onglets. **Films** s’ouvre par défaut et **Utilisateurs** se charge à sa première ouverture. Chaque onglet utilise sa propre route paginée et conserve sa position de défilement au changement d’onglet. Réutiliser le défilement infini des listes existantes pour charger les pages suivantes. [Maquette validée](../../maquette/statistiques.html)

  Dans les deux listes, afficher les colonnes de téléchargements et de visionnages avec les pictogrammes de téléchargement et de lecture. Garder les libellés complets dans les infobulles et pour les lecteurs d’écran. Afficher **Total** en toutes lettres avec une flèche indiquant le tri décroissant. Les pictogrammes, l’en-tête **Total** et les chiffres s’alignent à droite.

  La liste **Films** affiche le titre. Dans la liste **Utilisateurs**, afficher l’avatar, le pseudo et le login sur la même ligne, avec le pseudo au premier plan et le login en retrait visuel. Afficher le login pour chaque compte et garder une hauteur de ligne uniforme, y compris sur petit écran.

  Vérifier l’accès depuis le menu administrateur, le refus d’accès direct pour un utilisateur ordinaire, le chargement progressif et le retour à la même position dans chaque onglet. Vérifier le total et l’ordre décroissant, les comptes qui partagent un pseudo et la lisibilité à largeur mobile.

  Validation sur les fixtures du port 4173 dans Chromium, à 1 280 et 390 px. Les essais couvrent aussi les infobulles au clavier et au toucher et l’absence de requête de statistiques lors du refus d’accès. [Essais Chromium](../../www/tests/client.spec.js)

- [x] **6. Afficher les compteurs dans la fiche utilisateur.** Ajouter **Téléchargements** et **Visionnages** à la fiche du compte sélectionné dans **Gestion des utilisateurs**.

  Vérifier que les compteurs suivent le compte sélectionné et correspondent à ses valeurs dans **Statistiques**.

- [x] **7. Vérifier le parcours complet et la confidentialité.** Avec un film neuf, le compte A le télécharge deux fois et le visionne deux fois dans la même fenêtre. Le compte B le visionne une fois. Vérifier que le film affiche 2 téléchargements et 2 visionnages, A affiche 2 téléchargements et 1 visionnage, et B affiche 0 téléchargement et 1 visionnage. Après expiration de la fenêtre, une nouvelle lecture de A porte le total du film à 3 visionnages et celui de A à 2. Contrôler que les statistiques persistées se limitent aux totaux et que les journaux de Filmothèque ne contiennent aucune entrée qui associe ces comptes au film.

  Parcours validé dans Chromium à 1 280 et 390 px avec les données temporaires du port 4173. L’horloge du serveur de test a été avancée de 30 jours pour vérifier l’expiration. Dans les deux onglets de **Statistiques** et dans les fiches utilisateur, les compteurs correspondent aux valeurs attendues avant et après expiration.

  Après réouverture de la base LMDB, seuls les totaux attendus par film et par compte ont été ajoutés. Le journal de test au niveau `debug` contient les deux fins de téléchargement, sans lien entre un compte et le film ni trace de la clé de déduplication. [Test HTTP et contrôle de confidentialité](../../server/tests/statistics.test.js)

Utiliser le serveur de fixtures et ses données temporaires sur le port 4173. [Commandes de vérification](../../README.md#vérifications)
