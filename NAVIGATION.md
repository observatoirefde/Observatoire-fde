# Navigation du site : mode d'emploi et retour en arrière

## Ce qui a changé (janvier 2027)

La première version comptait cinq onglets et jusqu'à trois barres horizontales. Le bandeau contient maintenant cinq rubriques : Élections, Représentants, Veille, Politiques publiques et Ressources. Le logo ramène à l'accueil.

| Ancienne page | Nouvelle place |
|---|---|
| Activité législative | Veille, « Textes de loi » et « Amendements » |
| Agenda législatif | Veille, « Agenda et délais » |
| Questions parlementaires | Veille, « Questions et réponses » |
| Veille institutionnelle | Veille, « Journal officiel », « Réformes et chantiers » et « Application des lois » ; Ressources, « Rapports et publications » |
| Réseaux sociaux | Veille, « Publications » et « Comptes des parlementaires » |
| Recherche par politique publique | Ressources, « Recherche documentaire » |
| Bloc « Méthode et limites » | Ressources, avec un lien au bas des cinq pages concernées |

Pages nouvelles : tableau de bord de la Veille, une page par thématique des politiques publiques, données ouvertes. Elles n'ajoutent aucune donnée et lisent les fichiers existants.

Les anciennes adresses restent valables, y compris avec leurs paramètres. Le test `tests/navigation.test.mjs` le vérifie.

## Ajouter une page ou une rubrique

Tout se décrit dans la constante `RUBRIQUES` de `navigation.js`. Une page est une ligne :

```js
{k:'senatoriales', l:'Sénatoriales', d:'Résultats de septembre 2026', mots:'senat grands electeurs'}
```

- `k` : adresse de la page (`#senatoriales`), à ne plus modifier après publication ;
- `l` et `d` : intitulé et description du menu ;
- `mots` : autres mots reconnus par la recherche, sans accents ;
- `vue` : bloc HTML affiché, si plusieurs pages partagent le même ;
- `params` : paramètres d'adresse propres à la page ;
- `aVenir:true` : page prévue, affichée nulle part. Retirer ce champ à la publication.

La vue `v-senatoriales` se crée ensuite dans `app.js` : une ligne dans `MODULES` suffit pour un nouveau script.

Une rubrique accepte `laterale:true` pour afficher la colonne de gauche. Lancer ensuite `node tests/navigation.test.mjs`.

## Tester en local

1. Sur GitHub, choisir la branche `refonte-navigation`, puis « Code » et « Download ZIP ».
2. Décompresser le fichier et ouvrir le dossier `local`.
3. Sur Mac, ouvrir `Tester-sur-Mac.command`. Si macOS le bloque, aller dans Réglages Système, « Confidentialité et sécurité », puis « Ouvrir quand même ». Sur Windows, ouvrir `Tester-sur-Windows.bat`.
4. Le site s'ouvre à l'adresse `http://localhost:8000/`, visible sur cet ordinateur seulement. Fermer la fenêtre l'arrête.

## Revenir à la version précédente

- Avant fusion : rien à faire. Le site public est produit par la branche `main`, que la refonte ne modifie pas.
- Après fusion : ouvrir la demande de fusion sur GitHub et cliquer sur « Revert », puis fusionner la demande créée. Les données collectées entre-temps sont conservées.
- Point de sauvegarde : étiquette `sauvegarde-avant-refonte-navigation-2027-01-01` (page « Tags » du dépôt), posée sur la version de `main` du 1er janvier 2027.
