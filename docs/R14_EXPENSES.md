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
