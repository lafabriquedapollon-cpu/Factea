# OS-04 — Gate de livraison et reprise

**État : HOLD commercial. E3 candidat, aucune autorisation Vercel.**

## Périmètre et preuves
- Base E2 6893192, CI 48837188368 : 911 tests, 440 contrôles, 10 000 événements ; 2 610 236 octets, 3 documents, 1 PDF. Pas preuve 50 Mio ou appareil physique.
- E3 : retour réel au runtime C2 compilé sur origine 4195, SW historique, blocage de l'ancien app/secours, empreinte brute inchangée, retour du secours compatible et copie V16 exacte. Verdict à inscrire après CI.
- Aucun déploiement automatique, aucune écriture commerciale, aucune donnée réelle en CI. D21/D22/D22 BIS/D40/D57/D58/D61/D64 partiels selon matrice ; pas de push fermé, pièces externes ou tâches génériques.

## Conditions avant mise à disposition
1. E3 vert, inspecter preuves ; vérifier HEAD et canonique, branches QA protégées. Pas de merge main susceptible de déployer. Relecture du build et du secours compatibles exacts, archive des artefacts et empreintes.
2. Préparer qualification commerciale séparée : contrat de migration DB16→17 sur origine/base commerciale explicites, admission fermée, anti-downgrade et stratégie SW testés sur sessions concurrentes ; préserver copies V15 historiques, ne jamais supprimer stockage, ne jamais utiliser ancien code comme secours d'un V16 étendu. Un retour ancien build doit bloquer, pas réparer/effacer. Si incident après migration, arrêter les écritures et revenir exclusivement à un build compatible DB17/V16 étendu avec correctif forward. Pas de downgrade DB.
3. Charge : bench représentatif plus de documents/PDF, limites enveloppe 50 Mio et mémoire sur appareil cible ; ne pas extrapoler E2. Vérifier module désactivé, sauvegarde divergente, CAS, et secours indépendant.
4. Human gate : autorisation explicite pour staging privé ou prod ; plan distinct, vérification alias, SHA, protection accès, garde déploiement. Jamais déployer sur simple GREEN.

## Recette physique (sur cible autorisée, données fictives d'abord)
- Avant : noter appareil/OS/navigateur/build, fermer autres onglets, conserver V15 chiffré et phrase séparée ; relever compteurs, documents, PDF et simulations, aucune suppression.
- Migration : vérifier copie relue, consentement ; contrôler DB17, mêmes données historiques, compteurs, PDF SHA, simulation, et rappels initialisés. Si échec, arrêter ; ne pas effacer.
- Créer rappel fictif, reporter/renouveler, recherche, agenda, bibliothèque, chronologie, + ; fermer/réouvrir PWA, vérifier état. Export V16 authentifié et secours ; conserver fichier physiquement. Rejouer restauration sur profil/appareil de test distinct, pas écraser production.
- Mode avion réel : couper radio, relancer PWA et secours, comparer données et PDF ; vérifier absence perte. Pas de promesse notification app fermée. Documenter chaque résultat PASS/FAIL + preuve individuelle, aucun secret ni donnée client dans rapport.
- Après : relecture SHA et état, confirmation propriétaire explicite de tous contrôles. Si FAIL : HOLD, diagnostic, correctif forward. Si tous PASS : décision commerciale séparée, pas GO automatique.

## Closeout
E3 GREEN permet clôture du périmètre laboratoire uniquement. Recette physique et garde commerciale restent ouvertes tant que preuves absentes. Ne pas avancer une certification globale ou pourcentage inventé.
