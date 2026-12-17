# FACTEA PES v0.1 — Performance, Efficacité, Simplicité

**Statut : PROTOCOLE PRÊT / TESTS PRODUIT À EXÉCUTER.** 48 scénarios. Aucune nouvelle note FACTEA. Références : OS-07-IQP.md §6–8, Notion roadmap canonique, fixtures IQP v0.2. Le candidat QA local 0152d92 est la dernière base connue, pas un HEAD recontrôlé à la création de ce protocole.

**Goal :** tous les scénarios du périmètre cible passent, sans erreur métier, perte ni doublon ; mesurer temps, actions et besoin d’aide. **Success :** 48/48 sur le périmètre cible, ou verdict commercial explicitement limité aux cas commerciaux ; aucune cible/LAB présentée comme vendue. **Proof :** commit/build exact, fixture, navigateur/appareil, trois répétitions, captures/logs/empreintes et résultat attendu/obtenu.

## Mode opératoire
- Utiliser des profils vierges isolés, données fictives, loopback, pas de données réelles ni Vercel. Épingler le SHA, version DB/backup, appareil, OS, navigateur, réseau, état cache et volume. Chromium et WebKit ; 390×844, 430×932, 768×1024, 1280×900. Vérifier la CI en cours avant benchmark lourd. Les preuves historiques sont des références, pas des PASS de ce run.
- Une exécution par environnement : conserver un rapport séparé par moteur/appareil/profil. Trois répétitions indépendantes pour tout cas (réinitialiser la fixture ; pour concurrence, répéter la paire). Mesurer de l’action de départ définie à l’écran résultat utilisable, temps en secondes. Une action = clic/tap, validation clavier ou champ rempli ; pas chaque caractère. Pour S : noter aide, erreurs inattendues, clarté et visibilité ; les refus attendus sont des succès si aucune mutation.
- Les budgets temps/actions sont des **cibles internes proposées**, non des normes ni mesures. Ne pas comparer des machines/réseaux différents. Médiane des 3, et conserver les valeurs brutes. p95 uniquement sur série dédiée ≥20 répétitions ; aucune extrapolation depuis 3 essais. Pour le novice, trois personnes ou séances indépendantes, distinguer apprentissage ; ne pas confondre automation et test humain.
- PASS exige résultat conforme lors des 3 répétitions, preuve, mesures si cible, 0 erreur inattendue et absence d’aide si axe S. FAIL = résultat/critère non conforme ; BLOCKED = accès ou dépendance manquant ; NT = non testé. Pas de N/A automatique ; tout changement de scope doit être explicite. Si risque critique (montant faux, perte, permissions, double écriture), STOP lot et corriger avant toute sortie.
- E = taux de cas E PASS sur tous les cas E ; P et S analogues. PES = 0,30 P + 0,40 E + 0,30 S. Scores complets uniquement quand tous les cas du périmètre sont évalués (PASS/FAIL) ; gate exige 100 % PASS, pas seulement score moyen. Les scores des cas se recouvrent volontairement, aucun double comptage dans IQP : utiliser les preuves S1–S6 pour le calcul IQP original, pas additionner PES.
- Scope commercial à vérifier ≠ capacité déjà certifiée. Les cas Cible/LAB sont obligatoires pour l'objectif complet, mais exclus du verdict commercial tant qu'ils ne sont pas activés et qualifiés. La fiscalité des fixtures est une hypothèse ; avoir effectif après validation fiscale et garde de persistance.

## Checklist

### Vente et documents

- [ ] **PES-01.01 — Vente simple** · ES · Commercial à vérifier
  - Parcours : Depuis accueil : créer facture pour client fictif, 20 × 150 DH HT, TVA fixture 20 %, objet renseigné, finaliser et ouvrir PDF.
  - Oracle : HT 3 000, TVA 600, TTC 3 600 ; un numéro unique et PDF conforme.
  - Budget proposé : ≤ 120 s (médiane) ; ≤ 24 actions (médiane)

- [ ] **PES-01.02 — Devis → BL → facture** · ES · Commercial à vérifier
  - Parcours : Depuis devis validé : convertir en BL puis facture, contrôler lignes, client et références.
  - Oracle : 20 unités, 150 HT, 3 600 TTC, liens source exacts ; aucun doublon à la répétition.
  - Budget proposé : ≤ 90 s (médiane) ; ≤ 16 actions (médiane)

- [ ] **PES-01.03 — Remises et TVA multiples** · E · Commercial à vérifier
  - Parcours : Deux lignes : 2 × 100 HT à 20 % avec remise ligne 10 %, 3 × 50 HT à 10 %, remise globale 10 %.
  - Oracle : HT 297, TVA 45,90, TTC 342,90 ; mêmes totaux écran/PDF.

- [ ] **PES-01.04 — Encaissements successifs** · ES · Commercial à vérifier
  - Parcours : Facture 3 600 ; enregistrer 1 200 puis 2 400 ; tenter un paiement supplémentaire.
  - Oracle : Solde 2 400 puis 0 ; total encaissé 3 600 ; excédent refusé, historique intact.
  - Budget proposé : ≤ 90 s (médiane) ; ≤ 18 actions (médiane)

- [ ] **PES-01.05 — Avoir partiel et retour** · E · Cible / LAB à qualifier
  - Parcours : Vente 20 × 150 HT à 20 %, paiement 1 200, sortie liée au BL, retour physique de 2 unités ; émettre avoir.
  - Oracle : Avoir 300 HT + 60 TVA = 360 ; créance réelle 2 040 ; stock 82/100 ; retour valorisé 184 si coût historique 92 ; aucun remboursement automatique.

- [ ] **PES-01.06 — Avoir total après paiement** · E · Cible / LAB à qualifier
  - Parcours : Facture de 3 600 entièrement payée ; retour total confirmé ; rejouer la même opération.
  - Oracle : Créance 0, crédit client 3 600, aucun remboursement sans ordre explicite ; pas de second avoir ni retour.

### Achats, importation et stock

- [ ] **PES-02.01 — Import multiarticles** · E · Cible / LAB à qualifier
  - Parcours : A : 100 × 80 HT, B : 50 × 120 HT ; répartir frais 2 100 au prorata valeur.
  - Oracle : Achats 14 000 ; frais A 1 200/B 900 ; coût total 16 100 ; coûts unitaires 92 et 138.

- [ ] **PES-02.02 — Réception et sortie** · ES · Commercial à vérifier
  - Parcours : Depuis stock : ouvrir à 100, sortir 20 via BL, vérifier journal ; tenter sortie de 81.
  - Oracle : Stock 80, sortie excessive refusée, aucune mutation au refus.
  - Budget proposé : ≤ 120 s (médiane) ; ≤ 24 actions (médiane)

- [ ] **PES-02.03 — CMUP et valorisation** · E · Commercial à vérifier
  - Parcours : Stock 100 × 92 ; réception 50 × 110 ; sortie 30.
  - Oracle : Valeur avant sortie 14 700 ; CMUP 98 ; coût sortie 2 940 ; restant 120 unités/11 760.

- [ ] **PES-02.04 — Correction stock** · E · Commercial à vérifier
  - Parcours : Après mouvement OUT de 20, corriger via contre-mouvement, répéter.
  - Oracle : Retour à 100, trace originale conservée ; seconde correction refusée.

- [ ] **PES-02.05 — Article non suivi et unités** · E · Commercial à vérifier
  - Parcours : Tenter sortie pour un service et pour un produit avec unité incompatible.
  - Oracle : Refus des deux opérations ; quantité et valorisation inchangées.

- [ ] **PES-02.06 — Recherche et réutilisation article** · PES · Commercial à vérifier
  - Parcours : Depuis facture : chercher un article parmi 1 000 fiches et reprendre sa désignation/unité/prix.
  - Oracle : Article exact, aucune ressaisie des champs repris, aucun faux rapprochement.
  - Budget proposé : ≤ 25 s (médiane) ; ≤ 5 actions (médiane)

### Smart Calculator et décision

- [ ] **PES-03.01 — Marge normale** · E · Commercial à vérifier
  - Parcours : Simuler 100 unités, coût 92, vente 130 HT.
  - Oracle : Coût 9 200, CA 13 000, bénéfice 3 800, marge unitaire 38.

- [ ] **PES-03.02 — Scénario défavorable** · E · Cible / LAB à qualifier
  - Parcours : Même lot : prix de vente −10 %, coût +10 %.
  - Oracle : Prix 117, coût 101,20 ; bénéfice 1 580 ; écart −2 220 vs central.

- [ ] **PES-03.03 — Seuil de rentabilité** · E · Commercial à vérifier
  - Parcours : Lot import simple : coût total 1 440 pour 8 kg vendables.
  - Oracle : Seuil théorique 180 DH/kg ; à 180, résultat nul, à 170 résultat −80.

- [ ] **PES-03.04 — Simulation → devis** · PES · Cible / LAB à qualifier
  - Parcours : Simulation durable validée : 8 kg × 250 HT ; choisir client, objet, désignation et TVA 20 %, confirmer brouillon.
  - Oracle : 2 000 HT / 400 TVA / 2 400 TTC, quantité/prix repris sans ressaisie, un brouillon sans numéro, reçu durable, autres registres inchangés.
  - Budget proposé : ≤ 90 s (médiane) ; ≤ 14 actions (médiane)

- [ ] **PES-03.05 — Deux onglets et reprise** · E · Cible / LAB à qualifier
  - Parcours : Deux onglets, même simulation validée, confirmer simultanément ; recharger puis rouvrir.
  - Oracle : Exactement un devis et un reçu ; pas de seconde écriture ; conflit expliqué.

- [ ] **PES-03.06 — Simulation enregistrée et modifiée** · ES · Commercial à vérifier
  - Parcours : Créer, valider, recharger hors ligne ; modifier le prix, puis tenter transfert de la revue ancienne.
  - Oracle : Ancienne version conservée, nouveau brouillon distinct en révision ; transfert périmé refusé.
  - Budget proposé : ≤ 120 s (médiane) ; ≤ 24 actions (médiane)

### Finance, services et gestion quotidienne

- [ ] **PES-04.01 — Trésorerie prévisionnelle** · E · Cible / LAB à qualifier
  - Parcours : Caisse initiale 5 000, encaissement 1 200, décaissement 1 800, créance 2 040 et échéance 1 000.
  - Oracle : Caisse réelle 4 400 ; prévision 5 440 (encaissement intégral supposé) ; flux distincts.

- [ ] **PES-04.02 — Créances et échéances** · PES · Commercial à vérifier
  - Parcours : Créer facture 3 600, encaisser 1 200 ; consulter échéance et rapport.
  - Oracle : Solde 2 400 cohérent partout, paiement réel distinct de la prévision.
  - Budget proposé : ≤ 45 s (médiane) ; ≤ 8 actions (médiane)

- [ ] **PES-04.03 — Dépense et justificatif** · ES · Commercial à vérifier
  - Parcours : Saisir dépense 1 800 payée, fournisseur et référence ; relire rapport, recharger.
  - Oracle : Une dépense, décaissement de 1 800, persistance et aucune duplication.
  - Budget proposé : ≤ 90 s (médiane) ; ≤ 16 actions (médiane)

- [ ] **PES-04.04 — Prestation de services** · ES · Commercial à vérifier
  - Parcours : Créer devis de prestation 2 × 750 HT à 20 %, facturer et encaisser.
  - Oracle : 1 500 HT, 1 800 TTC, stock non modifié, pas de classification produit forcée.
  - Budget proposé : ≤ 120 s (médiane) ; ≤ 24 actions (médiane)

- [ ] **PES-04.05 — Dossier et rentabilité** · E · Commercial à vérifier
  - Parcours : Associer au dossier un CA HT de 5 000 et des coûts admissibles HT de 3 500.
  - Oracle : Résultat 1 500, marge 30 % du CA ; coûts non liés exclus ; HT/TTC distincts.

- [ ] **PES-04.06 — Contrat récurrent** · E · Commercial à vérifier
  - Parcours : Créer contrat fictif 1 000 HT par mois, générer occurrence du mois, rejouer.
  - Oracle : Une seule occurrence/document pour période et contrat, historique durable ; aucun paiement implicite.

### Continuité, sauvegardes et sécurité

- [ ] **PES-05.01 — Travail hors ligne** · E · Commercial à vérifier
  - Parcours : App déjà installée et ouverte : couper réseau, créer brouillon, modifier et recharger.
  - Oracle : Brouillon récupéré identique ; aucune requête externe inattendue, aucune perte.

- [ ] **PES-05.02 — Restauration chiffrée** · E · Commercial à vérifier
  - Parcours : Exporter copie synthétique après vente/stock/simulation ; restaurer dans profil vierge isolé.
  - Oracle : Empreintes des stores, registres, compteurs, reçus et PDF identiques ; aucune perte/doublon.

- [ ] **PES-05.03 — Mauvais secret et copie altérée** · E · Commercial à vérifier
  - Parcours : Tenter restauration avec secret incorrect puis fichier modifié.
  - Oracle : Refus explicite des deux ; empreintes DB et sauvegarde d’origine intactes.

- [ ] **PES-05.04 — Interruption transaction** · E · Cible / LAB à qualifier
  - Parcours : Simuler abort avant commit d’une écriture couplée puis reprise/rejeu.
  - Oracle : État avant ou après complet seulement, jamais partiel ; rejeu idempotent.

- [ ] **PES-05.05 — Conflit de modification** · E · Commercial à vérifier
  - Parcours : Deux onglets modifient un même brouillon ; sauvegarder A puis B avec version périmée.
  - Oracle : A conservé, B refusé sans écrasement ; possibilité de récupérer sa saisie.

- [ ] **PES-05.06 — Cloisonnement et droits** · E · Cible / LAB à qualifier
  - Parcours : En LAB DB18, deux sociétés et deux profils ; tenter accès/écriture hors société ou rôle.
  - Oracle : Aucun accès interdit ni changement de store ; journaux intacts ; ne pas compter comme commercial.

### Simplicité et ergonomie

- [ ] **PES-06.01 — Premier usage** · PES · Commercial à vérifier
  - Parcours : Utilisateur novice, depuis espace de test admis : trouver et créer son premier devis, sans tutoriel.
  - Oracle : Document valide et retrouvé ; sans aide ni erreur imprévue.
  - Budget proposé : ≤ 180 s (médiane) ; ≤ 25 actions (médiane)

- [ ] **PES-06.02 — Retrouver un document** · PES · Commercial à vérifier
  - Parcours : Depuis accueil, rechercher une facture par numéro exact parmi 1 000 documents.
  - Oracle : Bonne facture ouverte sans faux résultat et sans aide.
  - Budget proposé : ≤ 20 s (médiane) ; ≤ 5 actions (médiane)

- [ ] **PES-06.03 — Client récurrent** · PES · Commercial à vérifier
  - Parcours : Depuis nouveau devis, retrouver une fiche client existante et reprendre ses coordonnées.
  - Oracle : Coordonnées correctes, pas de doublon ni ressaisie des données disponibles.
  - Budget proposé : ≤ 25 s (médiane) ; ≤ 6 actions (médiane)

- [ ] **PES-06.04 — Mobile 390 / 430** · S · Commercial à vérifier
  - Parcours : Sur 390×844 et 430×932 : devis, encaissement, recherche, simulation.
  - Oracle : Aucune action essentielle hors écran, pas de défilement horizontal ni chevauchement ; captures.

- [ ] **PES-06.05 — Desktop et tablette** · S · Commercial à vérifier
  - Parcours : Sur 768×1024 et 1280×900 : mêmes parcours et états d’erreur.
  - Oracle : Hiérarchie lisible, contrôles accessibles, aucune troncature ni action inaccessible.

- [ ] **PES-06.06 — Clavier et erreurs** · S · Commercial à vérifier
  - Parcours : Naviguer clavier, provoquer objet manquant et valeur invalide ; corriger.
  - Oracle : Focus visible, labels utiles, erreur explicite et saisie conservée ; finalisation après correction.

### Performance et charge

- [ ] **PES-07.01 — Ouverture froide locale** · P · Commercial à vérifier
  - Parcours : Profil de test admis, cache vide sauf données locales ; réseau local contrôlé ; mesurer navigation → accueil interactif.
  - Oracle : Médiane ≤ 3 s ; aucune erreur. Cible interne provisoire, pas un SLA.
  - Budget proposé : ≤ 3 s (médiane)

- [ ] **PES-07.02 — Ouverture chaude** · P · Commercial à vérifier
  - Parcours : App locale déjà chargée, navigation accueil → historique interactif.
  - Oracle : Médiane ≤ 1 s ; aucun blocage.
  - Budget proposé : ≤ 1 s (médiane)

- [ ] **PES-07.03 — Recherche volumineuse** · PE · Commercial à vérifier
  - Parcours : Fixture 10 000 documents et 5 000 clients/articles ; saisir requête exacte → résultats exploitables.
  - Oracle : Médiane ≤ 1 s ; résultat exact, pas de crash.
  - Budget proposé : ≤ 1 s (médiane)

- [ ] **PES-07.04 — PDF volumineux** · PE · Commercial à vérifier
  - Parcours : Facture fictive de 100 lignes, depuis document valide : générer et ouvrir PDF.
  - Oracle : Médiane ≤ 5 s ; lignes et pagination complètes, totaux exacts.
  - Budget proposé : ≤ 5 s (médiane)

- [ ] **PES-07.05 — Simulation répétée** · PE · Commercial à vérifier
  - Parcours : Recalculer 20 fois un scénario import identique et comparer les résultats ; mesurer 3 séries.
  - Oracle : 20/20 mêmes valeurs, médiane par série ≤ 5 s, aucune erreur.
  - Budget proposé : ≤ 5 s (médiane)

- [ ] **PES-07.06 — Export et restauration sous charge** · PE · Commercial à vérifier
  - Parcours : Fixture 10 000 documents et archives synthétiques ≤ 20 Mio ; export puis restauration vierge.
  - Oracle : Médiane cycle ≤ 120 s ; empreintes exactes, pas de crash ni perte.
  - Budget proposé : ≤ 120 s (médiane)

### Robustesse et cas limites

- [ ] **PES-08.01 — Double-clic finalisation** · E · Commercial à vérifier
  - Parcours : Double-cliquer finaliser facture et relancer après rafraîchissement.
  - Oracle : Une facture définitive, un numéro, aucun compteur ou document dupliqué.

- [ ] **PES-08.02 — Chiffres limites et formats** · E · Commercial à vérifier
  - Parcours : Tester 0, négatif, NaN, montant hors entier sûr, virgule décimale valide.
  - Oracle : Valeurs interdites refusées selon contrat ; virgule normalisée ; aucun total incohérent.

- [ ] **PES-08.03 — Dates et paiement invalide** · E · Commercial à vérifier
  - Parcours : Paiement futur, date incohérente et facture annulée : tenter les écritures interdites.
  - Oracle : Refus ou exclusion selon contrat existant ; aucun encaissement indu ni mutation cachée.

- [ ] **PES-08.04 — Import hostile ou incomplet** · E · Commercial à vérifier
  - Parcours : Fichier CSV/PDF synthétique malformé ou incomplet ; revue puis abandon.
  - Oracle : Refus ou données incertaines explicitement signalées ; pas d’écriture sans confirmation.

- [ ] **PES-08.05 — Préservation de l’original** · E · Commercial à vérifier
  - Parcours : Rectifier facture finalisée via parcours versionné ; comparer original et PDF antérieur.
  - Oracle : Original/archives immuables, historique et nouvelle version traçables.

- [ ] **PES-08.06 — PWA après mise à jour** · E · Cible / LAB à qualifier
  - Parcours : Sur build local épinglé, profil synthétique : ancien cache → nouveau build, offline puis reconnecté.
  - Oracle : Aucune migration silencieuse non autorisée, données exactes, ancien writer bloqué si schéma incompatible.

## Séquence d'exécution
1. Reprendre candidat QA 0152d92 ou successeur vérifié, recette R2 Chromium/WebKit puis persistance avoir atomique et validation fiscale (gates existants).
2. Lot commercial : tests fonctionnels et négatifs, puis performance/UX et continuité. Ne pas ralentir le lot avec une CI déjà en cours : réaliser les tâches indépendantes.
3. Lot cible : import multiarticles, stress économique, transfert, avoir/valorisation/trésorerie, DB18 droits, interruption/migration. Corriger puis rejouer cas affectés et régression.
4. Closeout : rapport par environnement, preuves, écarts, docs, Notion, Git ; aucun merge susceptible de déployer ni déploiement sans autorisation explicite. Recalcul IQP uniquement avec parcours comparables réellement mesurés.

## Journal de qualification QA — 14/12/2026

Dernier verdict disponible : [R18 / 49361361127](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49361361127), SHA `611c0ea4db1ee66a17c6f0620c2f0fbd37a62bd8`. 17 PASS automatisés / 1 LAB_PASS / 1 BLOCKED_ENVIRONMENT / 29 NOT_RUN / 0 FAIL. Qualification globale PARTIAL, PES et IQP non calculés. Les tests restent à 390×844 sur les moteurs du runner ; validation humaine/viewport complète et Safari réel non acquis. WebKit 07.05 médiane 3,556 s en R18 contre 5,115 s en R17 : variabilité, aucun gain produit revendiqué. Les preuves par run prévalent sur tout statut historique. R19 ajoute 06.03, 04.04, 08.02 ; résultats non acquis avant CI.

## R19 verdict et candidat R20 — 14/12/2026

[R19 / 49367919670](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49367919670), SHA `2c06b9c`: 17 PASS / 1 LAB_PASS / 1 FAIL / 2 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 26 NOT_RUN. Gate propriétaire : 48/48 qualifiés selon leur périmètre, zéro FAIL/BLOCKED/PARTIAL/NOT_RUN, sans exclusion ni changement de seuil. PES/IQP non calculés.

R20 candidat : fixture client dédiée, données complètes et empreinte vérifiée ; prestation : la mémoire commerciale intentionnelle (`rememberDocument` dans `Repository.finalize`) doit créer exactement une fiche service et une fiche client, réutilisées sans doublon à la facture, inchangées au paiement ; toutes les fiches antérieures, la classification, le registre stock et le rapport de valorisation complet restent identiques. Le retour BL attend la fin effective de la finalisation avant navigation. Aucun changement produit ni des oracles canoniques/budgets. Safari réel reste à prouver : le contrôle indépendant WebKit reproduit l'erreur d'émulation ; la panne origine réussie ne donne pas de PASS strict. R20 non qualifié avant CI.

## R20 verdict et R21 — 14/12/2026

[R20 / 49384878276](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49384878276), SHA `00f7732`: 19 PASS / 1 LAB_PASS / 0 FAIL / 1 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 26 NOT_RUN (39,58 % PASS automatisés). 04.04 et 06.03 passent 6/6. 02.02 bloque 6/6 sur la nouvelle attente R20 : `osSwitcherAllowed` exclut explicitement l'éditeur. R21 attend le toast de finalisation et l'état non désactivé d'une action réellement liée à `busy` dans l'éditeur BL, sans l'actionner ; conserve Retour, assertions métier et seuils. 05.01 WebKit : 3/3 BLOCKED_ENVIRONMENT, parcours sous panne origine complet mais échec émulation reproduit ; Safari réel toujours non qualifié. Régression et guard PASS. R21 non validé avant CI. Aucun déploiement.

## R21 verdict et R22 — 14/12/2026

[R21 / 49390382056](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49390382056), SHA `7a99d74` : guard, régression et deux navigateurs verts ; gate strict rouge. 20 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 26 NOT_RUN (41,67 % PASS automatisés). 02.02, 04.04 et 06.03 6/6 PASS ; WebKit 07.05 médiane 3,555 s. R22 ajoute 02.06 (catalogue de 1000 fiches avec voisin et cible unique, reprise exacte UI et hash DB) et 08.04 (CSV sans TTC, PDF tronqué, revue bloquée et abandon sans mutation), 144 essais prévus, aucun changement produit ni déploiement.

05.01 : conserver le blocage WebKit jusqu'à preuve ; le contrôle minimal indépendant reproduit le défaut d'émulation. Plan de qualification réelle : appareil Safari dédié, build local épinglé et profil synthétique vierge, relever OS/version Safari et empreintes, précharger le PWA et vérifier cache, couper effectivement le réseau, créer/modifier/recharger le brouillon, vérifier contenu et registres, rétablir réseau, répéter 3 fois. Ne pas utiliser le profil de facturation réel ; ne pas publier un build pour contourner cette contrainte. Safari physique et viewport/humain restent non exécutés. PES/IQP non calculés.

## R22 diagnostic partiel et R23 — 14/12/2026

[R22 / 49397260194](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49397260194), SHA `df9fc3e` : Chromium 69 PASS/72 essais, 02.06 BLOCKED_SETUP 3/3 (`Restauration OS différente`), 08.04 PASS 3/3 ; guard et régression verts ; WebKit encore en cours au contrôle. Verdict global R22 non acquis. Cause statique : fixture catalogue non ordonnée, staging IndexedDB relu par clé ; `archiveWireContent` conserve l'ordre du catalogue et compare strictement. R23 trie uniquement le catalogue synthétique par ID avant encodage, contrôle les 1000 identifiants uniques et toutes les valeurs avant/après tri, puis compare les 1000 fiches restaurées au catalogue encodé. Aucun changement du produit, du garde de restauration, des seuils ou de la classification. R23 à valider en CI après R22. Dernier verdict global complet : R21, 20/48 PASS, 1 LAB_PASS, 1 BLOCKED_ENVIRONMENT, 26 NOT_RUN, 0 FAIL. Safari réel toujours non exécuté ; aucun déploiement.

## R23 verdict / R24 — 14/12/2026

[R23 / 49398664582](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49398664582), SHA `1b13b82` : 21 PASS / 1 LAB_PASS / 1 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 24 NOT_RUN (43,75 % PASS). 02.06 et 08.04 passent 6/6. Tous les jobs techniques verts, gate strict rouge : 07.05 WebKit médiane 5,576 s (seuil 5 s), 05.01 bloqué. Comparaison des rapports bruts R21 et R23, artefacts 16809776075 et 16813023782 : même version WebKit 26.0 et même hash build `00de380c99fa4dd8c27f3d61bc81c76d3f2fe1a40f7a3288c7d03bf6383670af`. Médiane R21 3,555 s dont 0,149 s lecture et 3,406 s reste des cycles ; R23 5,576 s dont 0,258 s lecture et 5,332 s reste (médianes indépendantes). Pas de cause produit démontrée ; R24 ajoute chronométrage des 4 phases sans retirer d'action, ni changer seuil ou oracle. Nouveau scénario 04.03 dépense payée de 1800 MAD, fournisseur/référence, delta rapport exact, registre persistant, aucune autre mutation. 25 scénarios × 6 = 150 essais. Aucun changement produit ni déploiement. Safari réel non exécuté.

## R24 verdict / R25 — 14/12/2026

[R24 / 49401573505](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49401573505), SHA `9cecacd` : 23 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 23 NOT_RUN (47,92 %). 04.03 6/6, 07.05 WebKit 3,881/3,894/3,938 s ; gate global rouge, quatre jobs techniques verts. Rapport brut WebKit artefact 16812139511, même build et navigateur que R21/R23. Répétition médiane 3,894 s : modifier 674,48 ms, revue 906,83 ms, confirmation 674,27 ms, calcul 1485,02 ms, lecture 152,71 ms (somme arrondie 3893,31 ms). Ces phases incluent interactions et attente UI, pas seulement CPU ; pas de correction de performance prouvée. R25 ajoute une observation diagnostic des clics synchrones navigateur (capture/bubble, couverture à rapporter, aucun critère métier remplacé) pour distinguer dispatch et latence globale ; timer et 5 s inchangés. Ajoute 04.02 : facture créée et payée partiellement via UI, 2400 MAD solde, échéance aujourd'hui, rapport 1200 réellement encaissés et écarts exacts sur la fixture, zéro mutation lors de consultation. Budget mesuré après préparation de la facture et paiement, pour parcours de consultation (45 s/8 actions), préparation vérifiée séparément. 26 cas x 6 = 156 essais ; aucun changement produit/deploy. 05.01 reste bloqué.

## R25 verdict / R26 — 14/12/2026

[R25 / 49403161482](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49403161482), SHA `c09a79b` : 24 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 22 NOT_RUN (50 % PASS). 04.02 6/6, 07.05 WebKit 3,529/3,549/3,584 s ; gate global seul rouge. Rapport WebKit artefact 16814112388 lu : même build et version 26.0 ; 78 clics capturés pour chacune des trois répétitions. Série médiane : 3,549 s global, 776 ms dispatch synchrone (modify 50, review 145, ack 11, calculate 570), mesure qui ne comprend pas toutes les attentes/rendus. R23 n'avait pas cette instrumentation ; aucune attribution causale ni correction durable démontrée. R26 conserve tous seuils/mesures et ajoute 07.04 : facture finalisée synthétique distincte 100 lignes, ouverture via historique, génération/aperçu mesurés, nombre de pages PDF vérifié, chacune des 100 lignes présente exactement une fois, totaux 30000/6000/36000, archive identique au téléchargement, documents/compteurs inchangés. 27 cas × 6 = 162 essais prévus. Validation CI non acquise ; 05.01 reste bloqué et Safari physique non exécuté. Aucun changement produit ou déploiement.

## R26 verdict / R27 — 14/12/2026

[R26 / 49405247759](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49405247759), SHA `6598fd4` : 24 PASS / 1 LAB_PASS / 1 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 21 NOT_RUN (50 % PASS). Guard et régression verts, deux navigateurs et qualification rouges sur 07.04 (6/6 FAIL, 0 !== 1 après génération). Médianes Chromium 0,389 s / WebKit 0,979 s, 07.05 WebKit 3,510 s (troisième run sous 5 s). Artefact Chromium 16815822170 : extraction indépendante des trois PDF, 5 pages, 100 identifiants de lignes présents exactement une fois, 30 000 / 6 000 / 36 000 présents pour chacun. Cause identifiée par code : `PdfArchive` n'a ni `documentId` ni `sha256`, mais `id=archiveId(documentId,version)` et `sha`. R27 lit la clé canonique V1, contrôle identité, SHA stocké et SHA recalculé sur les octets, conserve les archives préexistantes et les invariants antérieurs ; ajoute stack en cas d'échec. Aucun seuil ou produit modifié, 162 essais, verdict R27 non acquis. 05.01 reste bloqué ; Safari réel non exécuté. Aucun déploiement.

## R27 verdict / R28 — 14/12/2026

[R27 / 49409037682](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49409037682), SHA `476eabd` : 25 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 21 NOT_RUN (52,08 % PASS). 07.04 6/6, archive SHA exact, médianes Chromium 0,415 s / WebKit 1,024 s. 07.05 WebKit 3,551 s, quatrième run consécutif sous 5 s (stabilité durable non certifiée). Quatre jobs techniques verts ; gate global seul rouge. R28 candidat 02.05 : fixture dédiée service classé SERVICE + produit suivi Pièce 100 unités/9 200 MAD, BL Carton finalisé via UI. Vérification que service et BL incompatible ne sont pas proposés par UI, puis appels directs aux deux planificateurs métier purs de production, refus explicites et entrées inchangées. Aucun contournement UI ni écriture brute, hashes DB et valorisation inchangés. 28 cas × 6 = 168 essais, pas de qualification anticipée. 05.01 WebKit toujours bloqué ; Safari physique et preuves humaines/viewport encore non acquis. Aucun changement produit ou déploiement.

## R28 diagnostic partiel / R29 — 14/12/2026

[R28 / 49411594390](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49411594390), SHA `b0ad102` : Chromium 81/84 PASS, 02.05 FAIL 3/3 (0 !== 1), guard/régression verts ; WebKit en cours au premier contrôle. Artefact 16817563181, report.json : stack sales.mjs ligne 371 (comptage option produit suivi). Captures identiques : formulaire Mouvements affiché, 1 produit suivi, stock 100 Pièce et coût initial 9 200 MAD. Hypothèse test : label implicite avec texte des options / sélection textuelle ; présence de l'option non encore prouvée. R29 ancre l'unique select du formulaire initial visible, vérifie options par ID et libellé/unité exacts, exclusion service et BL par ID et texte, présence des options neutres, solde après sélection ; conserve refus métier et hashes. Journalise options pour diagnostic si échec. Aucun produit ni seuil modifié. 168 essais ; dernier bilan complet R27 25/48 PASS (52,08 %), Safari réel non exécuté. Aucun déploiement.

## R29 verdict / R30 — 14/12/2026

[R29 / 49412635258](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49412635258), SHA `02cf443` : 26 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 20 NOT_RUN (54,17 % PASS). 02.05 6/6 : service et unité incompatible refusés, valeurs et empreintes intactes. 07.05 WebKit 3,588 s (sixième run consécutif sous 5 s), stabilité durable non certifiée. R30 ajoute 04.06 : activation éventuelle du module et création réelle d'un contrat mensuel 1 000 MAD HT, échéance du jour, génération d'un seul brouillon 1 200 TTC, contrôle du registre, absence de numéro/paiement, réouverture et absence de seconde action UI, refus du planificateur avec clé traitée, empreintes et historique exacts. La vérification du refus direct est un appel pur au planificateur, pas une seconde transaction forcée. 29 cas × 6 = 174 essais prévus. Aucun produit, seuil ou déploiement modifié. Safari réel et preuves humaines/viewport restent à qualifier.

## R30 verdict / R31 — 14/12/2026

[R30 / 49414983876](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49414983876), SHA `0f388f2` : 25 PASS / 1 LAB_PASS / 2 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 19 NOT_RUN (52,08 % PASS). 04.06 6/6 PASS ; 01.04 WebKit répétition 3 premier paiement non ouvert (20 s timeout) ; 07.05 WebKit 5,130/5,149/5,157 s. Artefact WebKit 16820251547 : screenshot 01.04-r3 facture finalisée F-2026-003, zéro paiement et solde 3600, bouton Ajouter un paiement visible mais formulaire fermé ; stack premier pay. R31 attend la fin observable de finalisation et unlock avant le premier clic, et l'état réellement ouvert, sans retry ; contrôle également unlock après paiement. Hypothèse race de disponibilité, pas cause produit prouvée. R25 et R30 même build 00de380c99fa4dd8c27f3d61bc81c76d3f2fe1a40f7a3288c7d03bf6383670af, WebKit 26.0 ; médiane R25 3549 ms, dispatch 776 ms ; R30 5149 ms, dispatch 1122 ms, lecture 202 ms. Ralentissement global sur toutes phases ; aucune cause runner/CPU exclusive démontrée. R31 optimisation produit ciblée : réutilise le wire central déjà scellé dans comparaison (replay conservé), ne construit le scénario diagnostic qu'à l'affichage expert ; aucun changement de formules, hypothèses, contrôles ou rendu attendu. Test exact wire/replay import et tender, preuve replay UI supplémentaire après timer, 20 cycles/5 s inchangés. BEFORE : artefact 16820251547, captures WebKit 390×844 ; Goal : même rendu et résultat, réduire travail redondant ; AFTER : à comparer aux captures R31. 174 essais prévus. Aucun déploiement ; qualification non acquise. Safari réel reste bloqué.

## R31 verdict / R32 — 14/12/2026

[R31 / 49420349376](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49420349376), SHA `c0e7c10` : 26 PASS / 1 LAB_PASS / 1 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 19 NOT_RUN (54,17 % PASS). Guard et régression verts (test exact wire inclus). 07.05 PASS 6/6, WebKit 3,779/3,842/3,845 s (médiane -25,38 % vs R30), Chromium 3,244 s (vs 2,943 s R30). Build différent ; écart non attribuable exclusivement à l'optimisation, stabilité non acquise. Artefact WebKit 16822723319 : replay UI vrai 3/3 ; dispatch médian 766 ms (R30 1122). Comparaison BEFORE R30 16820251547 et AFTER R31 16822723319, screenshot r1 mobile 390 px : 1473 premières rangées de pixels strictement identiques, seule différence attendue à la fin liée à la nouvelle action de vérification et son message (hauteurs 1505/1585 px). Autres viewports et écran expert non certifiés ; pas de score global UI. R31 01.04 FAIL 6/6 : stack WebKit 3/3 ligne 857, second editorReady après premier règlement. Capture r3 affiche Paiement enregistré, 1200 encaissés, solde 2400, Ajouter un paiement, PDF / Partager et Annulation bloquée. Le bouton Annuler le document disparaît intentionnellement après paiement (App.tsx). R32 remplace l'ancre de disponibilité erronée par le bouton PDF / Partager permanent et lié à busy, sans l'actionner ; garde le refus excédent, vérifie absence annulation et premier paiement exact, aucun retry ni budget modifié. Capture calculateur avant replay supplémentaire pour comparaison à état identique. Aucun changement produit R32. 174 essais ; qualification non acquise. Safari réel non exécuté ; aucun déploiement.

## R33 candidat — dossier et rentabilité

Préparation indépendante pendant R32 : 04.05 vérifie la facture finalisée 5 000 HT / 6 000 TTC, deux dépenses 3 500 HT / 4 200 TTC et 700 HT / 840 TTC, seule la première affectée explicitement au dossier, complétude confirmée, marge indisponible avant complétude puis 1 500 et 30 %, registres d'affectations, données non concernées et persistance après reload. Parcours UI et oracles fondés sur ProjectWorkspace, ProfitabilityWorkspace, ExpenseWorkspace, registres R19/R20 et protocole canonique. 30 cas × 6 = 180 essais prévus. Candidat préparé, pas de résultat acquis ; ne pousser qu'après lecture du verdict R32 et contrôle du HEAD ; si échec critique, corriger avant lancement. Aucun changement produit ni déploiement.

## R32 verdict / R33 — 15/12/2026

[R32 / 49425169485](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49425169485), SHA `df4d8d6` : 27 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 19 NOT_RUN (56,25 %). Guard/régression/Chromium/WebKit verts ; gate strict seul rouge. 01.04 6/6 PASS (Chromium 0,654 s médiane, WebKit 0,719 s). 04.06 6/6 PASS. 07.05 6/6 PASS (Chromium 2,940 s, WebKit 3,520 s, replay 3/3 WebKit). Artefacts WebKit R30 16820251547 et R32 16826926906 : trois captures PES-07.05 comparées à répétition égale, dimensions 390×1505, différence pixel RGB nulle pour chacune. Build R32 `5bac4a0c70f94f2cda91ecaa40f92a2f1f188253895df2a6314f872efdf169fb`, WebKit 26.0. Score d'identité visuelle 100 % limité aux captures de résultat mobile comparées ; autres viewports et expert non certifiés. 05.01 WebKit encore bloqué 3/3 (contrôle indépendant reproduit). R33 ajoute le scénario 04.05 préparé et contrôlé sur le candidat 190e7ff, 180 essais prévus ; aucun résultat anticipé ni changement produit ou déploiement. Next : valider rentabilité dossier 6/6, traiter écarts, continuer les scénarios restants et les preuves humaines/Safari.

## R33 verdict / R34 — 15/12/2026

[R33 / 49426581472](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49426581472), SHA `87b589c` : 27 PASS / 1 LAB_PASS / 1 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 18 NOT_RUN (56,25 %). 04.05 6/6 PASS (médianes Chromium 1,921 s, WebKit 2,368 s), CA 5000 HT, coût affecté 3500 HT, marge 1500 / 30 %, dépenses non liées exclues, TTC distincts. 01.04 6/6. 07.05 WebKit 4,998 / 5,022 / 5,006 s : FAIL selon budget 5 s ; Chromium médiane 2,976 s. 05.01 toujours BLOCKED_ENVIRONMENT 3/3 WebKit. R34 optimisation ciblée : `compareScenarios` évaluait chaque scénario une fois directement et une deuxième fois dans `sealBusiness`. Nouvelle fonction `evaluateAndSealBusiness` calcule sur l'entrée canonique détachée, scelle le même résultat et le renvoie au comparateur ; `sealBusiness` conserve le format exact et `replayBusiness` recalcule indépendamment comme avant. Aucun cache persistant, aucune formule/condition métier/validation/replay supprimés. Tests ajoutés : égalité des sorties et wires avec construction antérieure indépendante (import, tender, trois prix), absence de mutation, rejet wire altéré/scénario invalide/accessor. Le gain et l'équivalence restent à prouver par CI. Aucun changement visuel prévu : BEFORE R33 WebKit 16827362921 ; AFTER à comparer mêmes captures. 180 essais inchangés, seuil et protocole inchangés. Aucun déploiement.

## R34 verdict / R35 — 15/12/2026

[R34 / 49428549713](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49428549713), SHA `c0b45c1` : 28 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 18 NOT_RUN (58,33 % PASS). Quatre jobs techniques verts ; tests d'équivalence et refus invalides verts. 07.05 6/6 : WebKit 3,365/3,366/3,385 s (médiane −32,76 % vs R33 ; causalité exclusive non démontrée), Chromium médiane 3,019 s. Artefact WebKit R34 16828860203, build `02eb9a6df12885d7094c33a4c381fd2ca5f7416644b926d45156ac940d17c496`, WebKit 26.0 : replay vérifié 3/3, trois captures de résultat 390×1505 identiques pixel RGB à R32 (16826926906), pas de certification globale des viewports. 04.05 et 01.04 6/6. 05.01 toujours bloqué WebKit 3/3. R35 : nouveau scénario 08.05, finalisation facture 3600, archivage et téléchargement V1, création réelle d'une proposition de rectification V2 à 3840 sans émission, vérification chaîne V1/V2 et parent/motif, original et compteurs exacts, archives antérieures intactes et SHA-256 PDF stockés/téléchargés, rechargement puis téléchargement V1 identique. 31 cas × 6 = 186 essais. Aucun changement produit ni seuil ni déploiement. Verdict R35 non acquis.

## R35 verdict / R36 — 15/12/2026

[R35 / 49431465754](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49431465754), SHA `c265620` : 29 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 17 NOT_RUN (60,42 % PASS). Quatre jobs techniques verts. 08.05 6/6 PASS, V1 et archive d'origine inchangées après proposition V2 et rechargement. 07.05 6/6, WebKit médiane 3,382 s et maximum 3,447 s ; deuxième run consécutif sous 3,5 s après R34. 05.01 reste bloqué WebKit 3/3. R36 ajoute 07.03 : fixture distincte de 10 000 documents, 5 000 clients et 5 000 articles (interprétation conservatrice du volume canonique), contrôle intégral des données restaurées, recherche exacte dans historique, mesure de la saisie au résultat unique visible ≤ 1 s selon médiane des trois répétitions par moteur. Ouverture de la bonne facture et contrôle des empreintes après mesure. Aucun seuil réduit, aucune mutation produit, aucune modification du scénario 06.02 ; 32 cas × 6 = 192 essais prévus. Verdict non acquis, restauration de ce volume à confirmer. Aucun déploiement.

## R36 verdict / R37 — 15/12/2026

[R36 / 49674293920](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49674293920), SHA `7366bab` : 30 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 16 NOT_RUN (62,50 % PASS). Quatre jobs techniques verts, qualification stricte seule rouge. 07.03 6/6 PASS, fixture 10000 documents + 5000 clients + 5000 articles restaurée exactement ; recherche Chromium 26/27/28 ms, WebKit 49/53/61 ms. 07.05 WebKit médiane 4,803 s, max 4,804 s (PASS, faible marge) ; stabilité non démontrée. 05.01 WebKit toujours bloqué 3/3. R37 ajoute 07.06 : même fixture volumineuse isolée, archivage réel d'une facture synthétique existante, archives présentes et total ≤20 Mio, export chiffré et restauration dans profil vierge ; mesure du parcours export jusqu'à accueil restauré interactif, médiane ≤120 s ; contrôle intégral empreintes stores et archives, décodage export et rechargement obligatoires hors timer. Volume d'archives réel à publier, ne prétend pas saturer 20 Mio. 33 cas × 6 =198 essais. Aucun changement produit, seuil ou déploiement. Verdict non acquis.

## R37 verdict / R38 — 15/12/2026

[R37 / 49676102695](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49676102695), SHA `518f9a0` : 31 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 15 NOT_RUN (64,58 % PASS). Quatre jobs techniques verts. 07.06 6/6 PASS, médianes Chromium 21,022 s et WebKit 11,226 s (budget 120 s). Artefact WebKit 16944611814 : trois restaurations de 10000 documents, 5000 clients, 5000 articles, 8 stores exacts, 2 archives PDF total 5524 octets, export 9391010 octets ; preuve de charge documentaire, pas de saturation 20 Mio. 07.05 WebKit médiane 3,414 s (max 3,435), 07.03 reste PASS. 05.01 reste bloqué WebKit 3/3. R38 ajoute 06.06 : déplacement Tab réel entre champs libellés et finalisation, vérification du focus par style calculé, saisie clavier, refus explicite objet manquant puis quantité nulle, autres champs et DB inchangés, correction et finalisation 3600 TTC. Captures des deux erreurs avec empreintes. Point de départ : focus initial champ client après préparation ; ne prétend pas être un test novice humain. 34 cas × 6 =204 essais, seuils et produit inchangés, verdict non acquis, aucun déploiement.

## R38 verdict / R39 — 16/12/2026

[R38 / 49679326005](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49679326005), SHA `e0e26c5` : 32 PASS / 1 LAB_PASS / 0 FAIL / 0 BLOCKED_SETUP / 1 BLOCKED_ENVIRONMENT / 14 NOT_RUN (66,67 % PASS). Quatre jobs techniques verts. 06.06 6/6 PASS, clavier, focus et refus explicites, saisies et DB intactes puis finalisation ; médianes Chromium 0,917 s, WebKit 0,981 s. 07.05 6/6, WebKit médiane 3,174 s, max 3,179 s. 07.06 médianes Chromium 15,077 s / WebKit 10,505 s. 05.01 WebKit toujours bloqué 3/3. R39 ajoute 06.04 : deux tailles réelles d'émulation 390×844 et 430×932, trois répétitions indépendantes par moteur, devis/encaissement/recherche/simulation, 11 états capturés par taille ; géométrie horizontale et contrôles essentiels visibles, activables et non masqués après défilement normal, oracles métier et absence d'écriture simulation. Les deux tailles sont exercées dans chaque répétition, avec retour accueil et documents distincts. Captures et empreintes obligatoires ; revue visuelle des chevauchements et lisibilité à faire avant clôture définitive de ce scénario, pas de certification d'appareil réel. 35 cas × 6 = 210 essais prévus. Aucun changement produit ni déploiement ; verdict R39 non acquis.

### R57–R58 · Transition PWA

Le banc PES confirme à schéma OS17 inchangé le relais du nouveau cache et la conservation des données hors ligne puis à la reconnexion (3 Chromium + 3 WebKit). PES-08.06 reste PARTIAL : ce couple ne teste pas un ancien writer sur un schéma incompatible. R58 a lancé un diagnostic historique séparé DB13→DB15 : Chromium a atteint la vérification du cache retenu, qui supposait à tort la conservation des fichiers OCR que le worker retire explicitement ; WebKit a atteint le délai de détection du nouveau contrôleur. Le refus de l’ancien writer n’a pas été atteint. R59 vérifie exactement les actifs attendus après le nettoyage prévu, et observe le changement de contrôleur jusqu’à confirmation de son état et du cache. Aucun crédit PES pour le diagnostic historique.

### R60 · Cloisonnement DB18, diagnostic indépendant

[R59](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49857795594) : 40 PASS, 1 LAB_PASS, 1 BLOCKED_ENVIRONMENT, 2 PARTIAL, 4 NOT_RUN. DB13→DB15 : nouveau cache actif dans les deux moteurs ; le banc ne retrouve pas le tableau de bord après la tentative de migration hors ligne. Migration et refus du writer non établis. Pas de relance identique automatique. R60 réutilise le banc DB18 de deux partitions réelles en LAB, trois profils neufs par moteur et preuves séparées. Les tests unitaires de règles de rôles sont distincts : ils ne prouvent pas deux profils métier au runtime et ne comptent pas comme PES-05.06. Aucun changement produit ni déploiement.

### R61 · Témoin historique figé

[R60](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49870655585), 40/48 : cloisonnement DB18 6/6 sur Chromium/WebKit, autres stores inchangés, écriture obsolète refusée ; permissions unitaires 6/6 par job. Aucun lien d’exécution des profils dans le candidat app DB18 : 05.06 ne passe pas. R61 compare le blocage R59 à la paire historique exacte ead7a88 → ce28bb3, avec son banc d’origine, sans toucher au produit, sur loopback et fixtures fictives. Ce témoin n’est pas une preuve PES du candidat actuel.

### R62 · Budget du job WebKit

[R61](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49883177783) : témoin historique DB13→DB15 6/6, données et compteurs intacts après refus de l’ancien onglet. Le job WebKit principal a été annulé au budget de 18 minutes, après deux répétitions 06.04 conformes, et son rapport est incomplet. Le 0/48 de cette tentative n’annule pas les 40 PASS vérifiés par R60. R62 porte le budget externe du job navigateur à 28 minutes, sans modifier les assertions, seuils PES ni délais Playwright. Les deux diagnostics déjà prouvés restent déclenchables manuellement, sans concurrencer ce run. Migration actuelle toujours non qualifiée ; aucun déploiement.

### R63 · État réel de la migration du candidat QA

[R62](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49888284931) : les deux jobs navigateur ont terminé ; 40 PASS, 1 LAB_PASS, 1 BLOCKED_ENVIRONMENT, 2 PARTIAL, 4 NOT_RUN. R63 réutilise le parcours DB13→DB15 en mode archive sur le candidat QA actuel ; collecte l’état de la base, le titre, les alertes et une capture après la demande de migration, sans remplacer aucune assertion. Le témoin historique R61 a passé la migration ; la cause du blocage R59 sur le candidat QA reste à établir. Un profil par moteur pour le diagnostic uniquement, aucun PASS PES anticipé. Données fictives sur loopback ; aucun changement produit ni déploiement.

### R64 · Titre d’accueil post-migration

[R63](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49895951944) : DB15 observée sur les deux moteurs, vue « Mon espace de travail », aucune alerte. Le diagnostic attendait l’ancien « Tableau de bord ». R64 utilise le titre exact du candidat après migration, sans modifier l’ancien parcours ni les assertions de version, d’intégrité et de refus d’écriture. Tant que le nouveau rejeu n’est pas terminé, aucun crédit PES supplémentaire.

### R65 · Trois profils par moteur, intégrité étendue

[R64](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49897557327) : 40 PASS, aucun FAIL dans l’agrégat. Candidat QA en mode archive : un profil Chromium et un WebKit passent la migration hors ligne DB13→DB15, le refus d’écriture de l’ancien onglet et la réouverture intacte (facture et compteurs) après reconnexion ; preuves relues. R65 répète trois fois par moteur, avec comparaison exacte de toutes les clés/valeurs des stores préexistants entre l’état avant mise à jour et l’état reconnecté, sans réduire les assertions. Ne pas créditer PES-08.06 tant que la preuve à six profils et les écarts éventuels ne sont pas revus. Aucun changement du produit ou déploiement.

### R66 · Transformations de schéma attendues, contrôle exact

[R65](https://github.com/lafabriquedapollon-cpu/Factea/actions/runs/49905174837) : 40 PASS. Sur les deux navigateurs, R65 atteint le refus de l’ancien onglet et conserve facture/compteurs ; l’assertion des stores échoue au premier profil sur les deux initialisations explicitement prévues dans archiveRepository.ts : document-versions-v1 et pdf-archive-index-v1. R66 exige que seuls ces deux registres vides et le store d’archives vide soient ajoutés. Toutes les clés/valeurs antérieures restent comparées strictement, ainsi que la liste des stores. Trois profils par moteur restent requis. Aucun changement produit ni déploiement.

### R68 · PES-02.01 : réception multiarticles reliée au stock, QA uniquement

Accord du 17 décembre : raccordement sur la branche QA, aucun déploiement. Le panneau est activé seulement dans le build de recette OS17, sur l’origine loopback du banc et avec une option explicite. Il rattache chaque entrée à une référence achat et conserve prix HT et frais directs distincts dans les preuves de valorisation existantes. Il n’émet ni facture, ni paiement, ni déclaration douanière. Les deux lignes sont écrites ensemble, dans la même transaction ; une seconde ligne invalide annule l’ensemble et une référence déjà reçue est refusée.

Oracle inchangé : 100 × 80 et 50 × 120 DH HT, 2 100 de frais ventilés 1 200/900, coût total 16 100, coûts unitaires 92/138. La recette conserve le contrôle du calcul isolé et exige désormais aussi l’enregistrement, le refus d’un ajout partiel, le refus du rejeu et la relecture des données persistées dans chaque profil Chromium/WebKit. Le résultat reste à vérifier en CI ; aucun PASS commercial déduit.

### R69 · Avoirs partiel et total en QA isolée

PES-01.05 et PES-01.06 vérifient l’écriture locale d’un avoir de recette et d’un retour valorisé dans une transaction unique, avec sortie rattachée au BL, coût historique exact, paiements et PDF d’origine inchangés, refus d’un retour excédentaire et d’un rejeu après rechargement. Les deux cas sont exécutés avec des factures et règlements fictifs et trois profils frais par navigateur. La surface exige le build de recette explicite sur la boucle locale dédiée et des identifiants de fixtures. Le registre QA séparé n’est ni fiscal ni intégré aux flux commerciaux, exports ou remboursements. Un seul retour enregistré par facture dans cette recette, sur une livraison à une ligne et un coût confirmé. Vérifier la preuve CI avant de compter les scénarios.

R70 : les captures R69 ont identifié un refus du stockage « Base non initialisée ou réglage inconnu » avant confirmation. Le registre d’avoirs QA est maintenant une partie validée de l’état métier existant, liée aux mouvements et preuves de valorisation ; aucune clé de réglage ni exception générique ajoutée. La restauration d’une copie contenant des avoirs fictifs est refusée. Le navigateur remonte immédiatement toute erreur d’écriture ; les contrôles métier et la preuve PDF restent inchangés.

R71 : R70 a écrit l’avoir et son retour sur 6/6 WebKit et sur deux répétitions Chromium de l’avoir total. Sur les quatre autres répétitions Chromium, le banc comptait la ligne d’historique avant le rendu des résultats après rechargement ; les captures montrent la ligne arrivée après l’assertion. Attente du résultat visible, contrôle d’unicité et du numéro exact avant clic. Le test volumique 07.06 avait également bloqué avant mesure à l’ouverture PDF, son délai de préparation et sa durée sont désormais explicites ; la manipulation, l’archive réelle, les assertions et le budget de restauration mesuré ne changent pas. Aucun changement produit.

### R72 · Deux sociétés et deux rôles en DB18 QA

PES-05.06 : extension du banc de cloisonnement R60 à un parcours réellement relié à deux bases DB18 et au moteur de droits existant. Responsable A : lecture et modification d’un seul contact A, aucun accès B. Lecteur B : lecture limitée des contacts B, écriture refusée, aucune lecture A. Le banc reste à la boucle locale DB18 avec opt-in de compilation, profils fixes fictifs et seules opérations contacts ; aucun accès réel, aucune authentification ni qualification commerciale. Le profil restreint n’ouvre pas l’App générale. Six profils navigateur frais, comparaison de tous les stores avant/après chaque refus et rechargement, changement du seul store clients de A pour la commande autorisée. Consolidation uniquement sur preuves du run actuel dans les deux moteurs.

R73 : R72 a stoppé la recette des rôles dès le contrôle du schéma. Le banc avait pris le catalogue des entreprises (version 1, attendue) pour une base société à cause d’un fragment de nom commun. Le contrôle exige désormais 18 pour chacune des deux bases et 1 pour le catalogue, aux noms exacts. Aucune modification de droits, de produit ou d’assertion métier.

### R74 · Refus d’un transfert à partir d’une revue périmée

PES-03.06 réutilise le vrai moteur de revue et de création de devis du candidat OS17 via un point d’entrée QA réservé à la boucle locale, avec un unique client fictif épinglé. Deux onglets reprennent la même simulation : une revue de devis à 250 DH/kg est préparée, puis la simulation est rouverte hors ligne et sauvegardée à 260 DH/kg dans l’autre onglet. L’ancienne revue est soumise au moteur et doit être explicitement refusée ; aucun devis ni reçu ajouté, autres stores inchangés, version validée initiale conservée et version modifiée non validée intransférable. Les critères de temps et d’actions restent 120 s et 24 actions en médiane. Le contrôle utilise Chromium hors ligne et WebKit avec contrôle de panne d’origine seulement si l’erreur d’émulation connue est reproduite. Aucun transfert commercial activé ni déploiement.


### R75 · Recette iPhone privée (candidat distinct)

Objectif : PES-05.01, iPhone physique uniquement. R74 c8986482, 46/48 et zéro FAIL restent la base de qualification. Mode opt-in pes-iphone-preview ; origine exacte https://factea-osqa-pes-r75-c8986482.vercel.app, DB17 fictive distincte, amorçage par fixture V16 locale, aucun import utilisateur, aucune finalisation, aucun paiement. Les modes existants et les origines R74 restent inchangés. Préflight CI distinct : régression, comparaison du vrai brouillon et du cache à R74 exact, refus autre origine, screenshots 390×844 et 430×932. Aucun déploiement avant preuves préflight, aucun alias prod ni modification SSO. Aucun PASS supplémentaire sans recette physique. PES-06.01 demeure trois essais novices indépendants.

R75 tentative 2 : CI 50077416003, erreur explicite Restauration OS differente lors de la reprise R74. Correction QA uniquement : fixture V11 documentaire/proforma, cinq compteurs a zero, chiffrement et relecture controles. Rehearsal local Chromium : R75_PARITY_OK, quatre parcours R74/R75 aux viewports 390x844 et 430x932, total TTC 3600 MAD, brouillon hors ligne conserve apres rechargement et reconnexion, aucun doublon, autres stores inchanges, zero requete externe, cache verifie (R74 36 / R75 22 ressources), origine incorrecte refusee sans DB ni SW. Preuves captures locales et artefact CI prevu, sans transfert d images dans le chat. CI Linux et controle visuel restent requis avant Preview privee. Pas de deploy ni de PASS physique. Qualification 46/48.