# SC-L12 — Préparation sans publication, facturation ni activation

Base : décisions SC-D41 à D45, roadmap canonique, 72fafe9. L11A/C/D et qualification fiscale restent bloquants pour la livraison ; L12A est préparé indépendamment. Les offres ci-dessous sont des hypothèses à arbitrer après qualification, non des offres publiées.

## L12A — Capacités et économie (candidat)

Goal : rendre testables les niveaux de capacités et le seuil de rentabilité, avec démonstration reproductible. Succès de préparation : matrice fermée, aucun accès implicite, deux démonstrations exactes et rejeu, économie en centimes, aucune collecte ni facturation. Preuve : labs/smart-calculator-l10/offer-plan.mjs et tests/sc-l10-offer-preparation.test.mjs. Ces modules de planification ne sont importés ni par le produit ni par le banc PWA. Aucun droit réel n'est délivré.

| Niveau envisagé | Capacités proposées |
|---|---|
| Découverte (DEMO) | Exemples fictifs import/transformation et BPU/DQE, sans écriture |
| Simulation (SIMULATION) | Simulation manuelle, brouillons, historique validé, export portable, import après revue |
| Intégration (INTEGRATION) | Capacités Simulation + transferts devis/catalogue/coûts/projets après revue, contexte stock lecture seule |

Les modèles sont sélectionnables dans la projection de plan, pas activables par licence dans le produit. Les deux modèles disponibles sont bornés à leurs hypothèses actuelles ; commerce/services, import PDF, taux réglementaires automatiques et probabilité d'attribution exclus. Les connecteurs métier restent qualifiés seulement comme fonctions DB16 isolées, pas de promesse d'interface commerciale complète. Lecture historique et récupération de sauvegarde ne doivent jamais être paywallées : exigence de future conception, pas implémentation existante. Le module assistant actuel n'est pas une licence ; ne pas détourner ses booléens de visibilité en droits financiers.

Démo interactive existante : banc PWA sur loopback, jeux synthétiques et aucun déploiement. Résultats de référence central/favorable/défavorable : import 560/760/360 MAD, BPU/DQE 450/550/350 MAD ; rejoués par les fonctions existantes. Aucune donnée utilisateur ni calcul fiscal réel.

Économie mensuelle : prix HT hypothétique en centimes MAD, comptes actifs, service, paiement, IA par compte, coûts fixes. Contribution par compte = prix - service - paiement - IA ; contribution nette avant impôts = comptes × contribution - fixe. Seuil = plafond(fixe/contribution) si contribution > 0 ; null si seuil non soutenable ; zéro quand fixe nul et contribution non négative. Modèle à un niveau, pas de prévision de demande, pas de taxe ni coût caché. IA actuelle locale déterministe, coût fournisseur IA nul dans le modèle LOCAL_ONLY ; un coût hypothétique futur doit être déclaré séparément. Ne pas confondre coût fournisseur nul et coût total d'exploitation nul. Test arithmétique artificiel : prix 100 MAD, coût service 20, paiement 5, fixe 3000, 100 comptes : seuil 40 comptes et contribution nette 4500 MAD. Si coût IA hypothétique +15 MAD/compte : seuil 50. Ce sont des valeurs de test, ni tarifs, ni coûts réels, ni prévisions. Aucun contrat fournisseur, abonnement, dépense ou offre adopté.

Funnel futur : visiteurs → démarrages → simulations terminées → intéressés → payants, sur une même cohorte dédupliquée et période ; conversion payants/visiteurs, dénominateur nul = inconnu. Le module teste uniquement des nombres agrégés saisis, sans SDK, identifiants, cookies, événements ou réseau. Publication et mesure réelle après autorisation et vérification conformité ; aucun pilote ni conversion observée.

Reste pour admission L12A : choix propriétaire des offres/tarifs, droits réellement qualifiés si commercialisation, preuve de rentabilité sur coûts documentés et démonstration/collecte autorisées. Ne pas accorder le point sur une projection seule.

## L12B/C — Plan de livraison à compléter après gates (HOLD)

- Définir et qualifier un vrai couple writer/rescue DB16, sans activer le writer de qualification compilé loopback en production. Le mode archive-release actuel cible DB15 et refuse SC ; le mode sc-qualification reste réservé.
- Contrat candidat actuel : IndexedDB 16, payload complet V15 = archive V14 + registre SC ; enveloppe chiffrée FACTEA v1 distincte du numéro de payload, limite 50 MiB plaintext. Ne pas modifier/renommer les versions par convenance. Avant livraison, décision de versionnement et tests de compatibilité/migration exacts, y compris lecture et refus des anciens lecteurs ; aucune conversion destructive.
- Avant GO PROD : L11A/C/D admis, fiscalité et périmètre réellement qualifiés ; état exact release/alias et autorisations, inventaire sauvegarde chiffrée DB15, empreintes, vérification de restauration sur cible isolée. Revue migration, test interruption et concurrence, maintien de PDF/compteurs/historiques. Déploiement séparément autorisé. Pas d'écriture de production dans cette préparation.
- Secours : si erreur après passage DB16, arrêter les écritures ; conserver DB16 et sa sauvegarde V15 vérifiée. Ne jamais redéployer un ancien writer DB15 pour écrire une DB16. Utiliser exclusivement un secours compatible et qualifié après autorisation, vérifier les données avant reprise ; aucune suppression, aucun rollback de schéma. Le secours production DB16 n'est pas encore implémenté/admis.
- Post-prod : SHA, alias, smoke isolé sans données réelles, recette appareil, preuve backup/restore, surveillance des incidents ; pas de test destructif live. L12C non admis.

## L12D — Maintenance et suivi (préparation)

Inventaire des versions moteur, modèles, règles fiscales et date/source/validité, formats de backup/portable ; conserver les anciens snapshots et leurs lecteurs/rejeu. Chaque modification : contrat/version, cas limites indépendants, régression exacte, test secours et critères d'admission, documentation canonique et Notion. Nouvelle règle fiscale seulement après expertise et preuves officielles, pas de remplacement silencieux des anciens calculs. Pour changement de bibliothèque : audit des dépendances, vérification vendor, preuve intégrité et benchmarks proportionnés ; ne pas prétendre absence de vulnérabilité. Préparer communication commerciale et suivi économique seulement après qualification, consentement et décision propriétaire. Aucune maintenance production exécutée, aucun point L12D attribué.
