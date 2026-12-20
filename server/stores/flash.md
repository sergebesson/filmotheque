# Filmotheque

## Nouvelle version 2.3.0

**Cliquez sur le titre d’un film pour ouvrir sa fiche.** Vous y retrouverez l’affiche, le synopsis, la durée et la note moyenne du film, selon les informations disponibles sur TMDB. Si une bande-annonce en français est proposée, cliquez sur l’affiche pour la regarder.

### Raccourcis clavier

Depuis la liste ou la fiche, vous pouvez agir directement sur le film sélectionné, même lorsque le curseur est dans la zone de recherche.

* **Ctrl + Entrée** pour télécharger le film sélectionné.
* **Alt + Entrée** pour le regarder en streaming.
* **↑** et **↓** pour sélectionner le film précédent ou suivant sans fermer la fiche.
* **Entrée** pour ouvrir la fiche du film sélectionné depuis la recherche. Si vous avez utilisé Tabulation pour atteindre un titre, Entrée ouvre la fiche de ce titre.
* **Échap** pour fermer la fiche.
* **Maj + Retour arrière** pour effacer la saisie dans la zone de recherche.
* **Alt + ↓** pour ouvrir le menu **⋯** du film sélectionné depuis la recherche en mode compact.

### Navigation sur mobile

Balayez la fiche vers la gauche pour voir le film suivant ou vers la droite pour revenir au précédent.

### Statistiques du film

La fiche affiche aussi le nombre de téléchargements et de visionnages du film. Pour qu’un visionnage soit compté, il faut désormais avoir regardé **au moins 20 % du film**.

Voir le [Changelog](#Changelog) pour le détail des changements.

## Informations

Suite à un problème de disque dur, j'ai perdu le site.

Le site est en cours de réécriture avec l'aide de mon fils :-)

Le site est écrit en [nodejs](https://nodejs.org/fr/) pour la partie serveur et pour la partie IHM avec [vuejs](https://fr.vuejs.org/index.html) et [Vuetify](https://vuetifyjs.com/).

Vous trouverez une première version minimaliste qui vous permettra de télécharger le film et d'afficher la page du film sur [themoviedb](https://www.themoviedb.org/), [allocine](http://www.allocine.fr/) et [imdb](https://www.imdb.com/).  
La liste des films est triée par ordre d'ajout des films.

Fonctionnalités en place :

* Développement adaptatif du site web ([responsive web design](https://fr.wikipedia.org/wiki/Site_web_adaptatif))
* Recherche dans la liste des films
* Fiches des films avec les informations de [TMDB](https://www.themoviedb.org/) et les bandes-annonces en français disponibles
* Mise en place d'un certificat signé et gratuit
* Gestion de compte utilisateur (ajout / modification / suppression) (que pour moi)
* Mise en place d'une API documentée.

Les fonctionnalités qui seront développées sont :

* Liste des films affichable au format `vignettes`
* Trier la liste par le titre du film
* Trier la liste par la date de sortie du film
* Commenter un film
* Noter sur 10 un film
* Gestion du compte utilisateur :
  * déconnexion
  * Changement du mot de passe
  * Changement du pseudo
  * Statistique de téléchargement
  * Avatar

Si vous avez d'autres idées d'évolution, n'hésitez pas à m'en faire part.

## Sources

Pour ceux que ça intéresse les sources sont sur [github](https://github.com/sergebesson/filmotheque)

## Changelog <a id="Changelog"></a>

### 2.3.0

* Fiche détaillée avec les informations TMDB, la bande-annonce en français lorsqu’elle est disponible et les compteurs de téléchargements et de visionnages accessibles à tous.
* Navigation entre les films avec les flèches **↑** et **↓** ou par balayage sur mobile. Depuis la recherche, **Entrée** ouvre la fiche du film sélectionné. **Échap** ferme la fiche.
* **Ctrl + Entrée** télécharge le film sélectionné et **Alt + Entrée** lance sa lecture en streaming.
* Dans la recherche, **Maj + Retour arrière** efface la saisie et **Alt + ↓** ouvre le menu **⋯** du film sélectionné en mode compact.
* Le lecteur signale un visionnage après avoir lu au moins 20 % du film et affiché au moins une image. Les passages sautés sont exclus et les passages relus ne comptent qu’une fois.
* Les boutons AlloCiné et IMDb sont désactivés lorsque le film n’a pas d’identifiant sur le site concerné.

### 2.2.0

* Comptage des téléchargements terminés et des démarrages effectifs en streaming. Pour un même compte et un même film, les visionnages répétés sont dédupliqués pendant 30 jours par défaut. Un redémarrage complet réinitialise cette fenêtre et conserve les compteurs.
* Page **Statistiques** réservée à l’administrateur, avec les totaux par film et par compte, classés du plus élevé au plus faible.
* Compteurs de téléchargements et de visionnages dans les fiches de gestion des utilisateurs.

### 2.1.0

* Actions **Télécharger** et **Regarder en streaming** dans la liste des films et dans le menu **⋯** sur mobile.
* Lecteur intégré avec déplacement dans les vidéos compatibles et téléchargement de secours sous le nom d’origine en cas d’échec de lecture.
* Diffusion authentifiée des vidéos par plages d’octets.
* Déploiement d’une révision de Filmothèque par SSH, documenté dans le README.

### 2.0.0

* Export des comptes actifs et inactifs en JSON depuis le menu administrateur. Le fichier exporté contient les mots de passe en clair. Conservez-le sur un support chiffré.
* Import des comptes manquants ou remplacement des comptes ordinaires après confirmation. Le remplacement supprime les comptes ordinaires absents du fichier et remplace ceux de même login.
* Validation renforcée des références d’avatar et réponses de l’API plus précises pour les comptes en double ou introuvables.
* Migration du serveur vers Express 5 et les modules JavaScript (ESM). Mise à jour des dépendances du serveur et de l’interface.
* Node.js 24.2.0 minimum pour le serveur avec client précompilé et les scripts de comptes. Node.js 24.11.0 minimum pour l’outillage de développement.

### 1.5.0

* Remplacement du stockage JSON des films et des comptes par LMDB
* Migration des comptes par un outil explicite, sans modification des fichiers JSON d'origine
* Au premier démarrage sur une nouvelle base, catalogue vide puis import manuel des films par l'administrateur ; aucun import automatique
* Import complet et atomique : identifiant TMDB obligatoire, doublons signalés et catalogue conservé si aucun film valide n'est trouvé
* Les liens de téléchargement utilisent l’identifiant TMDB du film. Les anciens liens enregistrés doivent être remplacés.
* Identité stable des comptes par UUID, index des logins et outils de reconstruction de cet index
* Correction de l'isolation de l'identité et des droits entre requêtes simultanées
* Documentation de la sauvegarde, de la restauration et du retour au stockage JSON ; tests de migration et de reprise renforcés
* Mise à jour des dépendances et installation automatique des dépendances du client depuis la racine du projet

### 1.4.15

* Migration de l'interface vers Vue 3 et Vuetify, sans ajout de fonctionnalité
* Simplification du code, mise à jour des dépendances et renforcement des tests
* Correction de la gestion des noms d'utilisateur contenant des caractères spéciaux
* Correction de la récupération de la liste après une opération utilisateur réussie mais une actualisation échouée
* Correction de la comparaison des versions du flash ; les versions patch ne déclenchent toujours pas son ouverture automatique

### 1.4.14

* Passage à node 18.14 LTS et mise à jour des librairies

### 1.4.13

* Ajout css d'un `overflow: hidden` sur body

### 1.4.12

* Ajout de `closeIdleConnections` à l'arrêt du server

### 1.4.11

* Ajout d'un timeout qui close toutes les connexions lors de l'arrêt du serveur

### 1.4.10

* Modification du signal SIGPIPE par SIGUSR1
* Protection des méthodes `start` et `stop`

### 1.4.9

* Modification de la gestion des handle signal et ajout de log

### 1.4.8

* Ajout du signal SIGPIPE pour relancer le serveur

### 1.4.7

* Ajout d'un bouton pour charger tous les films d'un coup

### 1.4.6

* Correction d'un bug sur la gestion des erreurs openapi

### 1.4.5

* Passage à node 16.13 TLS

### 1.4.4

* suppression du préfixe `sb-` dans les variables css

### 1.4.3

* renommage du projet de `sb-filmotheque` à `@sbesson/filmotheque`
* utilisation de `@sbesson/configuration-loader` au lieu de `sb-configuration-loader`
* utilisation de `@sbesson/json-db` au lieu de `sb-collection-file`

### 1.4.2

* correction sur l'affichage du spinner

### 1.4.1

* Correction d'un bug lors du chargement de vue-router avec debug à false

### 1.4.0

* La recherche des films recherche maintenant aussi dans les catégories du film. Les catégories sont récupérées dans le nom du fichier (SciActAve par exemple).
* Réécriture du code, avec un développement plus en module fonctionnelle (back and front)
* Mise en place de la déconnexion de l'utilisateur
* Mise en place d'openapi avec contrôle des requêtes api
* Ajout de la documentation api (openapi)
* Ajout du profile utilisateur permettant de se déconnecter, d'acceder à la documentation api et de revoir la page flash (a propos)
* Ajout de la navigation (menu sur plusieurs rubriques) actuellement que pour l'admin
* Ajout de la gestion des utilisateurs (accessible que par l'admin)
* Revu de la page chargement en cours
* Ajout d'une favicon

### 1.3.7

* Changement du logo de TMDB et ajout de tooltip
* Mise en place d'un certificat signé et gratuit

### 1.3.6

* Correction du trie de la liste.

### 1.3.5

* Refactoring du scroll de la liste avec une pagination au nivea de l'api

### 1.3.4

* Ajout d'une animation lors de la mise à jour de la liste suite au scroll

### 1.3.3

* Amélioration du download
* Ajout d'une log au téléchargement
* Correction animation chargement de la liste

### 1.3.2

* Ajustement de la recherche pour une meilleure expérience utilisateur

### 1.3.1

* Ajout d'une animation pendant le chargement de la liste

### 1.3.0

* Optimisation de la lecture de la liste des films
* Ajout de la recherche

### 1.2.8

* Ajout d'un titre sur la page avec le n° de version et le nombre de films

### 1.2.7

* Bug lors du lancement de l'application sans fichier de configuration
* Petite correction pour le scroll de la liste

### 1.2.6

* Correction du index.html

### 1.2.5

* Mise à jour du flash

### 1.2.4

* Correction path du flash

### 1.2.3

* Correction path du fichier de configuration

### 1.2.2

* Correction gestion des répertoires des routes static

### 1.2.1

* Modification du format de user.json (ajout d'une description)

### 1.2.0

* mise en place d'une list `infinite scroll`
* Revu css, revu css error, ajout de transition

### 1.1.0

* 1ere version utilisable

### 1.0.0

* Initialisation
