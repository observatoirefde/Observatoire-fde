# Observatoire FDE : consignes pour Claude

Site public de veille électorale et parlementaire sur les Français établis hors de France.
En ligne : https://observatoirefde.github.io/Observatoire-fde/ (GitHub Pages, branche `main`, racine du dépôt).

## Règles impératives

- **Ne rien inventer** : ni chiffre, ni élu, ni affiliation politique, ni compte de réseau social, ni publication, ni photo. Une information non vérifiable reste vide et est signalée « à vérifier ».
- **Exactitude juridique et institutionnelle** : ton institutionnel, pédagogique et concis. Citer les sources (Constitution, code électoral, loi n° 2013-659 modifiée, MEAE, Assemblée nationale, Sénat, AFE).
- **Ne pas casser l'existant** : modifier uniquement ce qui est demandé, conserver données, cartes, tableaux et fonctionnalités des autres rubriques.
- **Coût nul** : aucun service payant, aucune clé dans le code public, aucune aspiration de pages (scraping). API officielles uniquement.
- **Charte graphique** : thème « verre dépoli » (`.glass`), polices Manrope (titres) et Inter (texte), couleurs de blocs politiques en variables CSS (`--LFI`, `--GAU`, `--ECO`, `--ENS`, `--ASFE`, `--LR`, `--ED`, `--IND`), points de rupture 1180 px et 640 px, `prefers-reduced-motion` respecté.
- **Langue** : interface, commentaires et messages en français.
- **Rédaction** (demande de l'éditeur du 05/12/2026) : appliquer systématiquement `CONSIGNES-REDACTION.md` à tout texte du site (pages, fichiers JSON éditoriaux, boutons, `title`, `meta description`, textes alternatifs) et aux demandes de fusion : faits précis et sources nommées, aucune formule du tableau des expressions à proscrire, pas de liste « Titre : explication », typographie française (espace insécable avant « : ; ! ? % », guillemets « », une seule forme d'apostrophe, `'` sur ce site). Mentions légales et textes juridiques : signaler à chaque livraison qu'ils restent à faire valider par un professionnel. S'il manque une information, poser la question plutôt que d'écrire une généralité.

## Mise à jour du site par l'éditeur (important)

L'éditeur n'utilise pas Git en ligne de commande. **Depuis le 22/11/2026, il souhaite seulement accepter les changements, sans rien déposer ni glisser lui-même** : livrer par **demande de fusion (pull request)**, et non plus par archive .zip.

Pour livrer une modification :
1. Partir de la version en ligne (`git fetch origin main`, puis créer ou recréer la branche de travail sur `FETCH_HEAD`), jamais d'une copie ancienne.
2. Modifier le **moins de fichiers possible** ; préférer un fichier de données (JSON) au code quand un contenu doit rester éditable.
3. Lancer les tests et vérifier dans un navigateur (Playwright, sur ordinateur et mobile).
4. Valider (commit) sur la branche de travail `claude/…` de la session, la pousser, puis **ouvrir une demande de fusion vers `main`** avec un résumé clair en français : ce qui change, pourquoi, fichiers modifiés et vérifications faites. Ne jamais pousser directement sur `main` ni fusionner soi-même : l'éditeur relit et clique sur « Merge pull request ».
5. Donner le lien de la demande de fusion à l'éditeur ; après fusion, revérifier le dépôt en ligne (`git fetch`, comparaison des fichiers, validation YAML des workflows).

Ne jamais inclure dans une demande de fusion les fichiers réécrits par les workflows (`data/veille/bluesky/`, `data/veille/instagram/`).

Ne pas modifier `index.html` à la main sans nécessité : il pèse 1,5 Mo (données intégrées). Préférer une insertion dynamique depuis `app.js`.

## Architecture

Site statique sans compilation : HTML, CSS et JavaScript, bibliothèques par CDN (ECharts 4.9, D3 7).

| Fichier | Rôle |
|---|---|
| `index.html` | Structure des vues (`<div id="v-…" class="view">`) |
| `navigation.js`, `navigation.css` | **Description unique des rubriques et des pages** ; produit le bandeau, les menus, la colonne latérale, le fil d'Ariane, le menu mobile et les titres de page (voir `NAVIGATION.md`) |
| `tableau.js` | Tableau de bord de la Veille (`#tableau`), blocs d'accueil, page « Données ouvertes » (`#donnees`) ; lit les fichiers des autres pages, sans donnée propre |
| `local/` | Lancement du site en local sur Mac et Windows |
| `app.js` | Application principale : affichage des vues, cartes, tableaux, annuaires, simulateur, fiches, hémicycle AFE |
| `style.css` | Présentation (sections commentées, ajouts en fin de fichier) |
| `veille-bluesky.js` | Lecture des publications Bluesky, partagée entre le site et le collecteur |
| `veille.js` | Rubrique « Veille » (anciennement « Activité des parlementaires des Français de l'étranger ») : sous-rubrique « Réseaux sociaux » (fil, filtres, fiches) |
| `institutionnel.js`, `collecteur/institutionnel.mjs`, `data/institutionnel/` | Pages `#jo`, `#chantiers`, `#lois` (Veille) et `#biblio` (Ressources), ensemble appelé « Veille institutionnelle » dans ce document : vue `v-institutionnel`, chargée à la demande par `app.js` |
| `questions.js`, `collecteur/questions.mjs`, `data/questions/` | Sous-rubrique « Questions parlementaires » (Veille, route `#questions`) : chargée à la demande par `app.js`, qui crée la vue `v-questions` (voir section dédiée) |
| `chantiers.js`, `collecteur/chantiers.mjs`, `data/institutionnel/chantiers.json` | Module « Chantiers institutionnels » de la Veille institutionnelle : chargé par `institutionnel.js` (voir section dédiée) |
| `suivi-legislatif-fde.html`, `legislatif-data.json`, `scripts/refresh_legislatif.py` | Sous-rubrique « Activité législative » (voir `LISEZMOI-suivi-legislatif.md`) ; onglet « Amendements des élus FDE » alimenté par `scripts/refresh_amendements.py` → `data/legislatif/amendements.json` |
| `agenda.js`, `legislatif-textes.js`, `recherche-politiques.js`, `scripts/refresh_parlement.py`, `data/legislatif/` | « Agenda législatif » (Veille, `#agenda`), onglets « Textes, tous auteurs » et « Amendements similaires » d'« Activité législative », « Recherche par politique publique » (`#pol-recherche`) : voir « Travaux du Parlement, tous auteurs » |
| `decrets.js`, `collecteur/decrets.mjs`, `data/institutionnel/decrets.json` | Module « Application des lois » de la Veille institutionnelle |
| `collecteur/bluesky-liste.mjs`, `collecteur/instagram.mjs` | Collecteurs automatiques (Node 20, sans dépendance) |
| `politiques.js`, `collecteur/politiques.mjs`, `data/politiques/` | Rubrique « Politiques publiques » (routes `#politiques`, `#pol-budget`, `#pol-positions`) : `politiques.js` et `politiques.css` sont chargés à la demande par `app.js`, qui crée l'onglet et la vue unique `v-politiques` (voir section dédiée) ; `politiques-publiques.html` ne fait plus que rediriger |
| `contentieux.js`, `collecteur/contentieux.mjs`, `data/contentieux/` | Sous-rubrique « Contentieux électoral » (Élections, route `#contentieux`) : `contentieux.js` est chargé à la demande par `app.js`, qui crée la vue `v-contentieux` ; `contentieux.html` ne fait plus que rediriger vers `./#contentieux` |
| `tests/*.test.mjs`, `tests/amendements_test.py` | Tests : `node tests/veille.test.mjs && node tests/collecteur.test.mjs && node tests/instagram.test.mjs && node tests/contentieux.test.mjs && node tests/institutionnel.test.mjs && node tests/chantiers.test.mjs && node tests/questions.test.mjs && node tests/politiques.test.mjs && node tests/decrets.test.mjs && node tests/ecrans.test.mjs && node tests/navigation.test.mjs && python3 tests/amendements_test.py && python3 tests/parlement_test.py` |
| `netlify.toml`, `README.txt`, `Dossier` | Héritages d'un ancien déploiement Netlify ; `Dossier` est un fichier JavaScript isolé, non chargé par le site |

Navigation (refonte de janvier 2027, mode d'emploi dans `NAVIGATION.md`) :
- Cinq rubriques (`elections`, `representants`, `veille`, `politiques`, `ressources`) décrites dans `RUBRIQUES` (`navigation.js`). Ajouter une page = ajouter une ligne ; ne jamais écrire un lien de menu ailleurs. Une page sans contenu porte `aVenir:true` et n'apparaît nulle part.
- Plusieurs pages peuvent partager une vue (`vue`) : `jo`, `chantiers`, `lois`, `biblio` → `v-institutionnel` ; `textes`, `amendements` → `v-legislatif` (cadre `suivi-legislatif-fde.html`, écran choisi par `?vue=` et par message) ; `politiques`, `th-…`, `pol-budget`, `pol-positions` → `v-politiques`.
- `showTab(v)` affiche une page et ajoute une entrée à l'historique (bouton Retour) ; `resoudre()` traduit les anciennes adresses (`#legislatif`, `#institutionnel`, `#scen`), qui doivent toujours fonctionner. `HERO` (`app.js`) définit le bandeau de page ; à défaut, l'intitulé et la description de `navigation.js`.
- Un paramètre d'adresse doit être déclaré dans `params` de sa page, sinon il est retiré.
- Recherche du bandeau : pages, élus et lieux, puis documents (`RECHERCHE_PO.pourBandeau()`, chargés au premier usage) ; les amendements restent dans la recherche documentaire (`?q=…#pol-recherche`).
- `openFiche(type, id)` ouvre la fenêtre de fiche.

Page « Méthode et limites » (`#methode`, rubrique Ressources) : texte dans `index.html`, déplacé au chargement ; un lien figure au bas des pages de la constante `AVEC_METHODE` (`app.js`), celles qui reposent sur les résultats ou le classement politique qu'elle explique.

Rubrique « Élections » : textes de présentation des scrutins dans `data/elections-presentations.json` (modifiables sans code).

Page « À propos et mentions légales » (route `#apropos`, rubrique Ressources, lien ajouté au pied de page par `app.js`) : texte dans `data/a-propos.json` (modifiable sans code). Éditeur : particulier, anonyme (LCEN) ; contact `observatoirefde@gmail.com` ; hébergeur GitHub, Inc. (adresse tirée de la déclaration de confidentialité de GitHub, qui ne fournit pas d'assistance téléphonique).

## Données (`data/`)

- `consulaires-2026.json` : résultats CFDE 2026 (130 circonscriptions, listes, voix, sièges ; bloc politique `b` attribué par l'Observatoire, avec indice de confiance).
- `cfde-2026.json` : 433 CFDE élus, liste d'élection, présidence, lien AFE (`afe`).
- `cafe-2026.json` : 90 conseillers à l'AFE, groupes, commissions (annuaire officiel de l'AFE ; pas de photos).
- `deputes-2026.json`, `senateurs-2026.json` : 11 députés et 12 sénateurs ; portraits dans `assets/deputes/` et `assets/senateurs/`.
- `legislatives-2022.json`, `legislatives-2024.json` : résultats officiels.
- Ordre gauche-droite des blocs : `LFI, GAU, ECO, ENS, ASFE, LR, ED, IND` (constante `ORDER` dans `app.js`). Les groupes de l'AFE n'ont pas d'étiquette partisane officielle : leur ordre est déduit des listes CFDE de leurs membres et présenté comme indicatif.

## Veille des réseaux sociaux

- Registre des comptes : `data/veille/comptes.json`, clé = identifiant AN (`PA…`) ou Sénat. Champs `verification` (`verifie` / `a_verifier`), `collecte`, `source`. Réglages : `data/veille/config.json`.
- **Bluesky** : la liste de référence de l'éditeur (`config.json → bluesky.liste`) est la source. Workflow `.github/workflows/veille-bluesky.yml` toutes les 30 minutes ; `getList`, `getListFeed` puis `getAuthorFeed` par membre ; historique mensuel dans `data/veille/bluesky/`.
- **Lecture directe Bluesky** : GitHub ne lance la collecte que 4 à 6 fois par jour. À l'ouverture de la page « Réseaux sociaux », `lireRecentes()` (`veille.js`) demande donc à `getListFeed` les publications parues depuis `derniere_synchro_reussie` (une requête, sans republications). Elles ne sont pas enregistrées ; en cas d'échec, l'historique reste affiché. Transmission de l'adresse IP à Bluesky : signalée dans `data/a-propos.json`.
- **Onglet resté ouvert** : `auRetour()` (`veille.js`) relit le fil quand le visiteur revient sur la page après plus de 10 minutes.
- **Contrôle Bluesky** : `etat.json → membres[].controle` compare le total affiché par Bluesky (`getProfiles`, une requête par passage, republications exclues) à l'historique. Un écart qui dure deux passages, ou un compte non lu deux fois de suite, est annoncé une fois en commentaire de l'issue « Veille Bluesky : alertes » (créée à la première alerte).
- **Instagram** : API officielle Business Discovery de Meta (comptes professionnels uniquement). Workflow `.github/workflows/veille-instagram.yml`, **deux passages par jour au maximum (à partir de 8 h et de 19 h, heure de Paris)** : un rythme horaire a déclenché un blocage de sécurité de Meta. Chaque créneau dure jusqu'au suivant (`collecteur/creneau-instagram.mjs`), car GitHub lance les tâches planifiées avec plusieurs heures de retard (4 à 7 h constatées depuis le 21/12/2026). La tâche se déclenche donc chaque heure et à la fin des autres collectes (`workflow_run`) ; seul le contrôle de créneau, lu sur `main`, garantit les deux collectes : ne pas le contourner. Secret GitHub `IG_TOKEN` (jeton de page, sans expiration) ; `instagram.ig_user_id` dans `config.json`. Historique dans `data/veille/instagram/` ; récapitulatif en commentaire de l'issue « Veille Instagram : récapitulatifs ». Comptes personnels non lisibles (`nathcog`, `fredericpetitan`, `sbg_senat` au 22/11/2026).
- **Contrôle Instagram** : `etat.json → comptes.<compte>.controle` compare le total annoncé par Meta aux publications enregistrées, sans requête supplémentaire. Un écart qui dure deux passages, ou une publication reçue sans lien ou sans date, est annoncé une fois dans le récapitulatif (« Publications manquantes »). Le contrôle part de l'écart constaté à sa mise en service ; une suppression ancienne peut masquer un manque.
- **LinkedIn** : aucune API ; sélection manuelle dans `data/veille/selection.json`. **X** : API payante, non activée (liens seulement). **Facebook** : liens seulement.
- Les fichiers `data/veille/bluesky/` et `data/veille/instagram/` sont réécrits par les workflows : ne jamais les livrer dans une archive.

## Contentieux électoral (CFDE et AFE 2026)

- Le Conseil d'État juge ces élections (une protestation déposée au tribunal administratif de Paris lui est transmise : CE, 4 novembre 2026, n° 516536).
- Source : archives open data `https://opendata.justice-administrative.fr/DCE/AAAA/MM/CE_AAAAMM.zip` (environ 2 Mo par mois). Des décisions sont ajoutées après coup aux archives anciennes : relire toutes les archives depuis mai 2026.
- Workflow `.github/workflows/veille-contentieux.yml`, **un passage par jour** : tests, collecte, réécriture de `data/contentieux/detections.json` seulement si une donnée change (au moins une fois par semaine), alerte en commentaire de l'issue « Veille contentieux : décisions à examiner ».
- Affichage : sous-rubrique « Contentieux électoral » de la rubrique « Élections » ; présentation dans `data/elections-presentations.json` (clé `contentieux`) ; indicateurs du bandeau calculés sur `recours.json` uniquement.
- Fichiers éditoriaux (modifiés par demande de fusion, après vérification sur le texte officiel) : `data/contentieux/recours.json` (seuls recours comptés et affichés comme confirmés) et `data/contentieux/ecartees.json` (décisions hors sujet). `detections.json` est réécrit par le workflow : ne pas le modifier.
- **Élection annulée** : un recours au statut « Annulation » ajoute une mention dans les résultats CFDE, les annuaires, les fiches et l'hémicycle (`annulation()` dans `app.js`), sans retirer les élus. `circonscription` doit être écrite comme dans `consulaires-2026.json` ou `cafe-2026.json`. Après un nouveau scrutin, intégrer les nouveaux résultats et adapter la mention.
- Détection testée sur les archives 2021-2022 (élections consulaires de 2021) : 17 décisions retrouvées, aucun faux positif.
- En local, le `fetch` de Node passe par le proxy du conteneur seulement avec `NODE_USE_ENV_PROXY=1` ; `node collecteur/contentieux.mjs --archives dossier` lit des archives déjà téléchargées.

## Veille institutionnelle

- Étape 1 en place : **Journal officiel** et **bibliothèque documentaire**, avec recherche commune. Étapes suivantes prévues : agenda institutionnel (open data de l'agenda de l'Assemblée, export ICS), travaux de l'AFE (rapprochement résolutions et réponses, lecture des PDF avec `pdftotext`, accord de l'éditeur du 23/11/2026).
- Workflow `.github/workflows/veille-institutionnelle.yml`, **un passage par jour** (5 h 53 UTC) ; chaque module est isolé (une source en panne garde ses données précédentes, l'erreur est notée dans `data/institutionnel/etat.json`) ; nouveautés et erreurs en commentaire de l'issue « Veille institutionnelle : nouveautés ».
- **JO** : fichiers quotidiens de la DILA (`echanges.dila.gouv.fr/OPENDATA/JORF/`), lus après `dernier_fichier`. Le répertoire ne garde que les fichiers postérieurs au dernier export complet : la reprise depuis le 1er septembre 2026 a lu une fois `Freemium_jorf_global_….tar.gz` (1,6 Go, lu en flux). Les fichiers du jour contiennent aussi d'anciens textes republiés : filtre sur `DATE_PUBLI`. Pertinence « forte » : titre visant les Français de l'étranger ou NOR `EAEF` (direction des Français à l'étranger) ; « moyenne » : autre texte du MEAE hors mesures individuelles, accords internationaux utiles. Les réglages (`data/institutionnel/config.json`) se réappliquent à chaque passage aux textes déjà collectés.
- **Bibliothèque** : rapports du Sénat (flux RSS, encodage ISO-8859-15 ; propositions de loi exclues, déjà dans « Activité législative »), documents PDF de l'AFE via l'API publique WordPress (`/wp-json/wp/v2/media`, délai de 10 s demandé par le site ; ne pas lire les pages HTML), entrées manuelles vérifiées dans `bibliotheque-editoriale.json`. Pour l'AFE, la date est celle de la mise en ligne (dossier `uploads/AAAA/MM`).
- Fichiers réécrits par le workflow (`jo.json`, `bibliotheque.json`, `etat.json`, `chantiers-liens.json`, `data/questions/questions.json`) : ne pas les modifier à la main.

### Chantiers institutionnels

- **`data/institutionnel/chantiers.json`** : fiches éditoriales, jamais réécrites par un programme. Champs : `id`, `titre`, `thematique`, `nature`, `statut` (11 états, constante `STATUTS` de `collecteur/chantiers.mjs`), `statut_justification` {`date`, `texte`, `source`}, `resume`, `contexte` et `contexte_sources`, `enjeux`, `institutions`, `acteurs`, `derniere_evolution`, `chronologie` (`type` : `annonce`, `recommandation`, `proposition`, `decision`, `mise_en_oeuvre`, `etape`), `decisions`, `en_attente`, `echeances`, `liens` (par famille), `recherche` {`motifs`, `exclure`, `ecartes`}, `verifie_le`, `a_verifier` (facultatif). Fiches budgétaires : `comparatif` (montants en euros par étape, total contrôlé par les tests), `mesures` (`issue` : `retenue`, `modifiee`, `ecartee` ; `debats` : vote en cours d'examen), `consequences` (`domaine`, `texte`, `source`).
- **Budget** : ne jamais présenter les crédits du projet initial ou un amendement adopté par une chambre comme acquis ; seul l'état B du texte définitif, puis de la loi promulguée, fait foi. Une baisse non répartie par le Gouvernement se signale comme telle.
- **Suivi de promulgation** : `recherche.actualiser_si` (motifs appliqués aux titres du JO) signale la fiche dès la publication de la loi ; le texte doit aussi être retenu par `jo.textes_suivis` dans `config.json`.
- **Sources par identifiant unique**, jamais par adresse recopiée : `afe:…`, `senat:…` (bibliothèque), `JORFTEXT…`, `SN-…`/`DLR…` (propositions de loi), `SN-…`/`AMAN…` (amendements), `QANR5L17…` (questions de l'Assemblée). Un document officiel absent du site s'ajoute d'abord dans `bibliotheque-editoriale.json`.
- **Statut** : décidé par l'éditeur sur un fait sourcé ; « État non confirmé » si aucune décision n'est trouvée. Une recommandation ou une proposition de loi déposée n'est pas une décision. Les dossiers suspendus ou abandonnés restent dans le fichier (archives).
- **`collecteur/chantiers.mjs`** (dans le workflow quotidien, étape isolée) : résout les identifiants, cherche des rapprochements par `motifs` (affichés comme non vérifiés), signale nouvelles étapes et échéances passées dans l'issue de la veille. Il n'écrit que `chantiers-liens.json`. Pour écarter un rapprochement hors sujet : `recherche.ecartes`.
- Après modification d'une fiche : mettre à jour `verifie_le`, lancer `node collecteur/chantiers.mjs` (option `--archives dossier` avec les fichiers `Questions_*.json.zip` déjà téléchargés) puis les tests, et livrer `chantiers-liens.json` avec la fiche.
- Lien direct vers une fiche : `?chantier=identifiant#chantiers` (l'ancienne forme `#institutionnel` reste acceptée).

## Questions parlementaires

- Étape 1 de la feuille de route validée par l'éditeur le 01/01/2027 (socle commun et questions des deux chambres). Les étapes suivantes attendent une nouvelle validation.
- **`collecteur/questions.mjs`** (workflow « Veille institutionnelle », étape isolée placée avant les chantiers) : trois archives de l'Assemblée, et base complète du Sénat (`data.senat.fr/data/questions/questions.zip`), lue en flux et interrompue à la fin de la table `tam_questions` (environ 130 Mo sur 285). Questions déposées depuis le 1er juillet 2024, tous auteurs.
- **Une seule collecte** : les archives de l'Assemblée sont rangées dans un dossier temporaire que `collecteur/chantiers.mjs` relit (`--archives`), sans second téléchargement.
- **Sélection** : `niveau` = `forte` (vise les Français de l'étranger, affiché par défaut), `moyenne` (consulats, nationalité, non-résidents) ou `elu` (autre sujet, auteur élu des Français de l'étranger). `motif` et `extrait` gardent le passage qui a fait retenir la question. Les intitulés de ministres et de circonscriptions sont ignorés.
- **`data/questions/reglages.json`** (éditorial) : motifs, `ecartees` et `ajoutees` (`"identifiant": "raison"`, identifiants `QANR5L17…` ou `SN-SEQ…`).
- **Classement unique** : les thèmes viennent de `data/institutionnel/config.json`, partagés avec le Journal officiel et la bibliothèque. Encadrer les motifs courts par `\b` (« traite » reconnaissait « retraite »).
- **Panne** : chaque chambre garde ses données précédentes ; `sources.<chambre>` porte `statut`, `derniere_verification` et `en_panne_depuis`, la page affiche la date des données, et l'issue de la veille signale une fois la panne puis le rétablissement. En maintenance, l'Assemblée renvoie une page HTML avec un code HTTP 200 : `ouvrirArchive()` la refuse. Une baisse de plus de 30 % des questions retenues bloque le remplacement.

## Travaux du Parlement, tous auteurs

- Demande de l'éditeur du 01/01/2027. `scripts/refresh_parlement.py` (workflow « Actualiser le suivi législatif FDE », après les amendements des élus, archives partagées par `--cache`) écrit `agenda.json`, `textes-fde.json`, `amendements-fde.json` et `rapports.json` dans `data/legislatif/` : ne pas les modifier à la main. Chaque chambre est isolée ; une chute de plus de 30 % bloque le remplacement.
- **Éditorial** : `data/legislatif/reglages-parlement.json` (motifs des titres et des rapports, `ecartes`, `ajoutes` ; le contenu des amendements utilise les `motifs_forts` de `data/questions/reglages.json`) et `data/legislatif/delais.json`.
- **Délais de dépôt** : `delais.json` est relevé à la main sur l'ordre du jour officiel du Sénat (jamais par programme), à refaire après chaque Conférence des présidents ; mettre à jour `releve_le`. Le délai de séance de la base Ameli (`txt_ameli.pubdellim`) prime dès qu'il est publié ; une date incohérente est signalée, jamais corrigée. L'Assemblée ne publie pas ses délais en données ouvertes : seule la règle générale est rappelée.
- **Ameli** : un amendement rectifié occupe une ligne par version sous le même numéro ; seule la dernière (`rev`) porte signataires et sort. Sans signataire, `nomentid` désigne un sénateur, un groupe, une commission ou le Gouvernement : ne jamais supposer « Gouvernement ».
- **Assemblée** : en maintenance le 01/01/2027. La lecture de son agenda et de ses documents n'a été testée que sur des archives miniatures : la contrôler au premier passage réussi. Un élément unique y est un objet, pas une liste (`liste()`).
- **Similarité** : calculée dans le navigateur (mots pondérés par leur rareté, dispositif 3/5, exposé 2/5). « Même rédaction » repose sur l'empreinte `h` du dispositif complet ; une formule de moins de 80 caractères n'est rapprochée que pour le même article du même texte.
- **Recherche par politique** : politiques et motifs dans `data/politiques/recherche.json` ; aucune donnée propre, tout vient des fichiers du site. Liens directs : `?recherche=cfe#pol-recherche`, `#lois`, `suivi-legislatif-fde.html?vue=textes` ou `?vue=similaires`.
- **Rapports** : `rapports.json` est joint à la bibliothèque à l'affichage (`ajouterRapports()`), sans doublon, avec les mêmes identifiants.
- **Application des lois** : `collecteur/decrets.mjs` (workflow « Veille institutionnelle ») lit les échéanciers DOLE de la DILA et les décrets du JO citant une loi suivie. La DILA ne publie plus d'échéancier détaillé pour les lois postérieures à 2023. Réglages éditoriaux : `data/institutionnel/application-lois.json` (`lois`, `ecartees`). L'état est déduit de la mention officielle, jamais affirmé à sa place.

## Politiques publiques

- Rubrique reliée au menu depuis le 27/12/2026, à la demande de l'éditeur. Écran « Fiches par dispositif » : cartes à fond uni, sans dégradé (classe `po-uni`).
- Rôle : expliquer et évaluer les dispositifs. L'actualité, les textes et les réformes en cours restent dans la Veille institutionnelle ; une fiche y renvoie par `reformes.chantiers`, sans recopier le chantier.
- **`data/politiques/politiques.json`** : thématiques, ordre des fiches, intitulés des 15 sections, méthode, notices des articles de loi (`textes`, clé `legi:…` ou `JORFTEXT…`, adresse Légifrance).
- **`data/politiques/fiches/<id>.json`** : une fiche par dispositif, éditoriale, jamais réécrite par un programme. `sections` contient les 15 rubriques. Chaque fait porte `source` (un ou plusieurs identifiants, mêmes règles que les chantiers). Ce qui manque s'écrit « donnée non disponible » et se liste dans `a_verifier`.
- **Positions** (`sections.positions.liste`) : `type` (`gouvernement`, `parlementaire`, `groupe`, `afe`, `association`, `operateur`, `syndicat`, `evaluation`) et `nature` (`position`, `recommandation`, `decision`, `mesure`). Une proposition du Gouvernement (projet de loi, amendement) est une `position`, pas une `decision`. L'argument résume la source citée, sans la dépasser. Le sort d'un amendement est lu dans `amendements.json`, jamais recopié.
- **`data/politiques/budget.json`** : séries par année. Clés de `mesures` pour les crédits : `plf`, `senat`, `definitif`, `lfi`, `ouverts`, `execute`. `v` = crédits de paiement, `ae` = autorisations d'engagement ; `source` par point ; `ruptures` pour tout changement de périmètre ; `absences` pour les années manquantes. Ne jamais combler une année par estimation. `actualite` alimente l'encadré placé en haut de l'écran des budgets ; son calendrier (`chronologie`), ses informations en attente (`en_attente`) et son tableau (`comparatif`) sont lus dans le chantier cité, sans recopie. À la promulgation, mettre à jour ces textes et le chantier, puis ajouter les points `lfi`.
- **Écran « Budgets et indicateurs »** : quatre volets (`?volet=series`, `analyses`, `pays` ; « Budget 2027 » par défaut). Le tableau de bord ne recopie rien : montants, `mesures` et `consequences` viennent du chantier `budget.json → tableau.chantier` ; chaque mesure et chaque conséquence porte `domaines` (identifiants de `tableau.domaines`, qui relie fiches, séries et chantiers). Les tests exigent une conséquence par domaine et comparent le sort des mesures à celui des amendements cités.
- **Analyses** : calculées à l'affichage (cascade du `comparatif`, programme 151 hors élections, taux d'exécution, `analyses.ratios` par bénéficiaire, euros constants avec `inflation` : indices annuels de l'Insee, puis prévisions ; remplacer une prévision par l'indice dès sa publication, base et années continues). Ne pas enregistrer un résultat calculé dans `budget.json`. Séries par pays : `pays: true` et correspondance des noms dans `carte.pays`.
- **`data/politiques/liens.json`** : réécrit par `collecteur/politiques.mjs` (workflow « Veille institutionnelle », après les chantiers). Ne pas le modifier à la main.
- Ajouter une fiche : créer le fichier, inscrire son identifiant dans `fiches` et dans sa thématique, ajouter les documents absents dans `data/institutionnel/bibliotheque-editoriale.json`, lancer `node collecteur/politiques.mjs` puis les tests, livrer `liens.json` avec la fiche. Mettre à jour `verifie_le` à chaque relecture.
- Après promulgation d'une loi de finances : ajouter le point `lfi` de l'année dans `budget.json` à partir de l'état B, sans supprimer le `plf` ni le `definitif`.
- Lien direct vers une fiche : `?politique=identifiant#politiques`.

## Pièges connus

- Dans `amendements.json`, le champ `date` est la date de dépôt (ou de rectification), pas celle du vote. Date du vote : `sort_date` pour l'Assemblée, compte rendu de séance pour le Sénat.
- Les workflows YAML doivent être valides : un collage partiel (premier `#` perdu, ancien contenu restant) les désactive silencieusement (la tâche s'affiche alors sous son chemin de fichier dans l'onglet Actions).
- Les tests Instagram sont lancés avant chaque collecte : `collecteur/instagram.mjs` et `tests/instagram.test.mjs` doivent être livrés ensemble quand l'un change.
- **Sort définitif des amendements** : `data/legislatif/sorts-definitifs.json` (éditorial) est appliqué par `scripts/refresh_amendements.py` au champ `final` de `amendements.json` (option `--sorts-seuls` sans téléchargement). `statut` = sort dans la chambre ; `final.sort` = `Retenu`, `Retenu en partie`, `Non retenu` ou `Non établi` dans le texte définitif. À la décision du Conseil constitutionnel : `conseil.etat` = `rendue`, `date`, `url`, `censures` ; relancer le script, puis `collecteur/chantiers.mjs` et `collecteur/politiques.mjs`, et mettre à jour le chantier `budget-2027`. Lien direct : `suivi-legislatif-fde.html?vue=amendements&texte=plf-2027&definitif=Retenu`.
- Amendements (« Activité législative ») : premier signataire parmi les 23 élus FDE en fonction, depuis le 8 juillet 2024. Sources : archive JSON des amendements de la XVIIe législature (environ 390 Mo) et base Ameli du Sénat (export PostgreSQL, environ 270 Mo, encodage Windows-1252), lues en flux. « Sans sort enregistré » regroupe examen à venir et amendements jamais examinés (49.3, discussion interrompue) : ne pas l'appeler « en attente ». `data/legislatif/amendements.json` est réécrit par le workflow : ne pas le modifier à la main.
- « Activité législative » : workflow `.github/workflows/actualiser-legislatif.yml` (« Actualiser le suivi législatif FDE », chaque jour à 5 h 17 UTC), rétabli le 23/11/2026. `scripts/refresh_legislatif.py` n'utilise que des données ouvertes et `data/senateurs-2026.json` ; la lecture des pages des dossiers du Sénat (`--complement-senat`) est désactivée par défaut, les dates de vote déjà relevées sont conservées.
