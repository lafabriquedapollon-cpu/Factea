# FACTEA R14 — dépenses, fournisseurs et pilotage
Base production : 1e087c91513a3cbfd308cf1e952bbdc5d939b26c.
## A — Goal
Moteur pur en centimes MAD, sans interface ni migration. Succès : tests exacts des montants, paiements partiels, dates, doublons, anomalies, non-mutation, régression historique et build.
- Dépense enregistrée = TTC documenté ; HT facultatif explicitement inconnu, jamais déduit d'un taux par défaut. Paiements datés distincts de la date de dépense. Identité fournisseur par ID, non par nom. Une dépense annulée payée bloque les agrégats jusqu'à régularisation.
- Écart flux enregistrés = encaissements R13 moins décaissements enregistrés. Écart HT indicatif = factures actives HT moins dépenses HT enregistrées. Ni solde bancaire, ni bénéfice comptable, ni TVA récupérable. Les données incomplètes ne permettent pas de certifier la rentabilité.
## B–E
B : UX dépenses/fournisseurs et persistance, migration/sauvegarde/restauration à concevoir et qualifier avant écriture. IndexedDB v3 comporte cinq stores ; sauvegarde v3 n'exporte que ces stores. Ne pas introduire de données hors sauvegarde. Risque de rollback vers un lecteur v3 à traiter explicitement.
C : pilotage avec libellés exacts et exports.
D : avoirs, validation métier et réglementaire séparée avant modification des factures/numéros.
E : qualification Chromium/WebKit, mise à jour et PDF y compris onglet non rechargé ; GO PROD distinct.
État A : candidat non qualifié avant CI. Aucun déploiement.

## Incident CI A — 46092770042
RED : 114 PASS, 1 fichier de test historique non exécuté (ENOENT chemin Windows de finance.test.mjs). R14 20/20 PASS, build release et SW PASS. Correction : fixture originale déjà versionnée, résolution relative au module et SHA256 exigé (même digest que run-r9-ci.py), toutes assertions 5000 documents et 2000 conversions conservées. Parser historique également exécuté explicitement. Nouvelle qualification requise ; aucun déploiement.

## A — closeout GREEN
Run 46093003549, HEAD a6944d325d0841e5940fcbac80a2226ec9623809. Artefact 15241548344 SHA256 8872728366fd81ec7cea93886c1922dbf3e5a3c4d3053f07879305639e3a9746, CRC vérifié. 119/119 tests dont 20 R14, 31/31 parseur, oracle original 5000 documents et 2000 conversions PASS, build release et SW 33 ressources PASS. Cache identique production. A qualifié.
## B1 — stockage (candidat)
Registre versionné sous clé dédiée settings, DB v3 et 5 stores inchangés ; commandes append-only, révision CAS atomique, paiement et annulation non payée. Export v4 quand registre existe, v1–v3 restent lisibles et ne suppriment jamais le registre ; restauration v4 refuse pertes/conflits et révision ancienne. Reprise sur base neuve inclut registre. R13 ne comprend pas v4 (refuse) et exporte seulement v3 : rollback applicatif préserve le registre local mais sa sauvegarde ancienne n'est pas complète ; interdiction de rollback sans export v4 et vérification. B2 devra afficher le périmètre de la sauvegarde et prévenir explicitement avant restauration v3. Aucune interface ou activation utilisateur B1, aucun déploiement. Qualification navigateur réelle nécessaire.

## B2 — UI candidate (parallel B1)
Goal : saisie dépenses et fournisseurs, paiement partiel, annulation non payée, consultation et sauvegarde transparente. Référence : Dashboard Signature et cartes Treasury existantes, thème ivoire/champagne, aucun dark mode. Wireframe : dashboard → carte Dépenses & fournisseurs → solde TTC / deux actions → registre filtrable → fournisseurs ; saisie séparée → confirmation → retour registre. BackupPanel/Reprise : périmètre V4 ou absence de registre explicités. Cibles 44px, exactitude centimes, pas de HT implicite. BEFORE exact B1 et AFTER mêmes fixtures 390/430/768 prévus en CI ; écran nouveau sans BEFORE correspondant. Aucun score visuel avant lecture des captures. Candidat séparé basé sur B1 2acab3f, non validé tant que B1 et B2 ne sont pas GREEN ; pas de changement stockage B1, aucun déploiement.

## C — candidat parallèle à B2
Goal : synthèse de gestion locale en lecture seule, exactitude des flux TTC et de l'écart HT indicatif, export CSV explicite. Référence : Treasury Signature R13 et carte registre B2. Wireframe : Pilotage financier → Entrées, sorties & écart HT → période → carte flux → HT indicatif → catégories → soldes courants → export. Snapshot atomique documents/settings ; dates de règlements distinctes des dates de dépenses, pas de bénéfice ni solde bancaire annoncé, HT inconnu reste indisponible, exclusions visibles, CSV synthèse non additive et valeurs numériques signées issues de centimes sûrs. Export relit le snapshot. BEFORE B2 et AFTER à 390/430/768 en CI ; pas de score avant captures. Branche C basée sur candidat B2 93d4bd2, intégration finale conditionnée au GREEN B2 et reprise des éventuels correctifs B2. Aucun stockage métier modifié. Aucun déploiement.


### B2 incident CI 46093577994
RED 2/2 : selectOption attendait le nom accessible exact Fournisseur ; label englobant le select et options. Noms accessibles explicites ajoutés, test de l'annulation conservée et import v4 d'un paiement futur ajouté ; ligne et agrégat excluent futur, nouveau règlement bloqué tant qu'un futur est enregistré. Régression à relancer. Aucun déploiement.

## B1/B2 — closeout
B1 run 46093354586 GREEN 2/2, B2 run 46093805219 GREEN 2/2 au HEAD 16215a29413c26cd51bae02a63bc40881d1bcfdd. B2 archives 15242526120 / 15241974710 SHA256 c180997a79ad296bf383b61844e54225253c2f70bdb4b1c0a62d9c4045a47706 / 98630e773eb6afe59fe3d27c15e6fe546a71a9e33501b83b3ec39eab301df02f et CRC vérifiés. 131/131 tests par moteur, 54 captures, 54/54 géométries sans débordement, 120,05 − 30,05 = 90,00 MAD, surpaiement refusé, annulation conservée, futur exclu, V4 et V3 préservées, zéro pageerror. Revue visuelle WebKit 390 px (six captures) : 8,5/10 estimé, cohérence Signature et hiérarchie correctes, saisie longue et barre Réglages fixe traversant capture pleine page à vérifier sur appareil. Score non global ni certification iPhone. B qualifié fonctionnellement. 
## C — incident et intégration
Run 46093766923 RED 2/2, 138/138 tests par moteur et build PASS. Échec final sur comparaison des compteurs : mêmes quatre clés et valeurs, ordre IndexedDB différent du fixture. Correctif de comparaison exacte triée par clé, sans retirer d'assertion. Merge du B2 qualifié comme deuxième parent, fichiers correctifs exacts, baseline C alignée sur B2 GREEN, régression B2 intégrée dans CI C. Aucun déploiement.
