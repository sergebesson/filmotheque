# Gérer les sous-titres et avancer ou reculer de 10 secondes dans le lecteur

**Statut** — À faire

## Contexte

Le [lecteur intégré](../../www/modules/movie-list/components/movie-player.vue) utilise les commandes natives de la vidéo HTML. L’utilisateur souhaite choisir ses sous-titres et se déplacer par pas de 10 secondes sans manipuler la barre de progression.

## Sous-titres intégrés au film

Seules les pistes de sous-titres intégrées au fichier vidéo sont concernées. Les fichiers de sous-titres externes sont hors périmètre.

- Permettre d’activer et de désactiver les sous-titres pendant la lecture.
- Si plusieurs pistes sont disponibles, permettre de choisir la piste et indiquer sa langue lorsqu’elle est connue.
- En l’absence de sous-titres, laisser la lecture fonctionner normalement.

## Avance et retour rapides

Sur écran tactile, effectuer un double appui sur l’image. À la souris, effectuer un double-clic.

| Zone de la vidéo | Action |
| --- | --- |
| Bord gauche | Reculer de 10 secondes |
| Bord droit | Avancer de 10 secondes |

Chaque geste répété ajoute un saut de 10 secondes dans la direction choisie. Le déplacement s’arrête au début ou à la fin du film. Un appui ou un clic simple ne déclenche aucun saut.

## Critères de validation

- Tester sur ordinateur et sur téléphone des films contenant zéro, une ou plusieurs pistes de sous-titres intégrées. Vérifier que seules ces pistes sont proposées.
- Changer de piste ou désactiver les sous-titres sans interrompre le film ni perdre la position de lecture. Vérifier la synchronisation après un saut.
- À partir de 1 min 00 s en pause, deux doubles appuis à droite amènent à 1 min 20 s, puis un double appui à gauche ramène à 1 min 10 s. Vérifier aussi à la souris, en lecture et près des deux extrémités du film.
- Préserver les commandes natives, notamment la lecture, la pause et le plein écran. Vérifier que le geste latéral ne déclenche pas simultanément une autre action.
- Vérifier que les passages sautés ne comptent pas dans le seuil de 20 % du visionnage et que les passages relus ne comptent qu’une fois.

Utiliser le serveur de fixtures sur le port 4173 avec des médias de test adaptés.
