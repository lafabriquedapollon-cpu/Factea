# SC-L10D — Contrat de rapprochement isolé

Status : candidat, API de laboratoire DB16 ; aucun écran ni activation commerciale. D34/D35, source historique validée, lecture seulement.

## Entrée

`reviewSimulationReconciliation(name, id, revision, request)` lit un instantané unique des stores. La révision est celle d'une version SC validée ; elle n'a pas besoin d'être le brouillon courant. `confirmSimulationReconciliation(name,id,revision,request,review,true)` relit et recalcule le même résultat, exige égalité exacte du plan, de l'empreinte du workspace et de la destination. Ne produit ni écriture, ni reçu, ni validation comptable persistante.

- asOf : date civile, non future, au moins début de l'horizon du scénario. Données courantes filtrées par date, pas reconstruction historique.
- mappings : une entrée maximum par poste, {postId, complete, records:[{id,basis,evidence}]} ; référence documentaire explicite et justificatif obligatoire. Une pièce entière est affectée à un seul poste dans cette comparaison. Ne pas ventiler artificiellement une facture mixte. Absence de pièce = inconnu.
- cashCoverageReviewed : booléen explicite ; ne suffit pas seul pour admettre une comparaison de trésorerie.

Postes : REVENUE:LOT ou REVENUE:A/B ; SOURCE:<sourceId> issu du journal économique du snapshot. Recettes : facture active enregistrée HT, jamais devis/BL/BC/proforma/annulée. Coûts : dépense R14 enregistrée, base HT/TTC explicitement choisie par relecteur ou UNKNOWN ; un poste RECOVERABLE_ONLY exige HT enregistré zéro, sans certifier le droit à récupération. Les postes de TVA récupérable sont distincts des coûts économiques. Aucune affectation automatique de taux ou de pièce.

## Sorties et refus

Montants en chaînes de centimes MAD. Écart = observé moins prévision. Un poste incomplet, inconnu ou avant fin d'horizon ne donne pas d'écart déclaré complet. Les pièces du même horizon non affectées sont indiquées comme candidates non rapprochées, sans présumer leur appartenance au projet ; tant qu'elles subsistent, les agrégats correspondants restent inconnus. Un coût inconnu ou traitement récupérable inconnu empêche la marge agrégée. Paiements clients/fournisseurs réellement enregistrés, bornés à la période, solde initial conventionnel zéro, sorties avant entrées à date égale ; ni banque ni comptabilité exhaustive. Comparaison cash refusée en cas de TVA vente non nulle, garantie non nulle/autre événement non représenté, paiement enregistré hors horizon, couverture non déclarée, poste incomplet, pièces non affectées ou aucun flux. Aucune hypothèse de recouvrement ou remboursement.

Doublon de pièce/poste/paiement, mapping invalide, HT incompatible, date future, source non validée et registre incohérent refusés. Le digest de workspace inclut factures, ledger, modules et date d'observation ; il détecte les modifications de pièces/règlements même si les totaux n'ont pas changé. Confirmations inter-bases refusées. Pas de consolidation entre plusieurs simulations, pas de gestion de répartition partielle de pièces, pas de preuve de exhaustivité comptable indépendante.

Module assistant, finance et expenses ON requis ; OFF refuse toute nouvelle revue/confirmation, sans supprimer historique ou sauvegarde. Retour ON nécessite nouvelle revue. Aucune transmission externe.

## Interface future Sync : contrat à qualifier séparément

Le mode actuel renvoie NOT_IMPLEMENTED, aucun transport, aucune file réseau, aucune autorisation ni bascule ON. Un futur adaptateur devra transporter seulement un artefact explicitement choisi après activation et consentement ; version de schéma, identité du jeu, révision source, empreinte de contenu et révision de base attendue. La réception sera un candidat non appliqué ; relecture, comparaison, revue utilisateur et CAS atomique, conflit refusé sans écrasement. Réutiliser les contrats versionnés de revue/restauration existants, avec tests d'idempotence et reprise après interruption ; préserver anciennes versions, mode autonome et secours. Aucun fournisseur n'est choisi. Ce contrat n'est pas une interface réseau implémentée ni certifiée.

## Références et preuve

- tests/sc-l10-reconciliation.test.mjs : exemples entièrement fictifs, deux modèles, cas limites, absence de données et coût non comparable.
- labs/smart-calculator-l10/browser.mjs : vrai stockage DB16, facture/dépense et règlements, stale et destination, OFF/ON, restauration, comparaison offline de la page déjà chargée et absence d'écriture.
- labs/smart-calculator-l10/productionFenceEntry.ts : refus des nouvelles entrées en archive-release compilé.

Ne pas assimiler une preuve de laboratoire à une recette physique ou une homologation fiscale. Avant exposition UI : exigences UX, références, captures avant/après mêmes viewports et admission dédiée.
