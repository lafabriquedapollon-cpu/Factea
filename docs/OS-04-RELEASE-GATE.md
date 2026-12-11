# OS-04 — Gate de livraison et reprise

**État : GO laboratoire A–E (E3 R4 GREEN). HOLD commercial. Aucune autorisation Vercel.**

## Périmètre et preuves
- Base E2 6893192, CI 48837188368 : 911 tests, 440 contrôles, 10 000 événements ; 2 610 236 octets, 3 documents, 1 PDF. Pas preuve 50 Mio ou appareil physique.
- E3 : retour réel au runtime C2 compilé sur origine 4195, SW historique, blocage de l'ancien app/secours, empreinte brute inchangée, retour du secours compatible et copie V16 exacte. Verdict GREEN, CI 48851427831, 32699c7.
- Aucun déploiement automatique, aucune écriture commerciale, aucune donnée réelle en CI. D21/D22/D22 BIS/D40/D57/D58/D61/D64 partiels selon matrice ; pas de push fermé, pièces externes ou tâches génériques.

## Conditions avant mise à disposition
1. E3 vert, preuves inspectées, HEAD et canonique vérifiés ; garde Vercel false sur branche QA. Vérifier séparément la protection Git avant intégration. Pas de merge main susceptible de déployer. Relecture du build et du secours compatibles exacts, archive des artefacts et empreintes.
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
E3 R4 GREEN clôture le périmètre laboratoire uniquement. Recette physique et garde commerciale restent ouvertes tant que preuves absentes. Ne pas avancer une certification globale ou pourcentage inventé.

## Preuve finale E3
CI 48851427831 sur 32699c7 : 3/3 SUCCESS, 911/911 tests (0 fail/skipped), 442 contrôles app (222 Chromium + 220 WebKit), zéro erreur JS/externe. Sur chaque moteur, SW historique C2 réellement activé puis SW compatible activé, SHA scripts et entrées app/secours exacts, caches 24/25 ressources intégralement vérifiés ; ancien app bloqué, ancien secours refuse le registre étendu, SHA256 brut huit stores inchangé, export V16 compatible exact, accueil réadmis. Aucune suppression manuelle. Bench 10000 événements, 2610236 octets, 3 documents/1 PDF ; Chromium/WebKit ms : verify 374/439, recovery+home 2306/2364, agenda 209/305, index 370/396, query 32/160, bibliothèque 332/337, chronologie 371/492. Artefacts 16558027222 (SHA256 fd2336c321f6b3071eb30411868196421e038553715c6cf62c55a80b57d20e09) et 16558629357 (SHA256 827e9986228b7e4720be55a4c6255c735580ed366260ad05f3e8770b703f9391) téléchargés, empreintes et ZIP vérifiés, 92 PNG chacun ; 8 captures rollback examinées : blocage visible, export indisponible ancien secours, export compatible confirmé (13 événements). Réserve UX : message ancien gate générique et erreur ancien secours technique ; améliorer l'explication dans le futur build compatible sans modifier l'ancien lecteur. Aucun changement UI en E3.
Le test historique ferme l'ancien document et ouvre un nouveau client dans le même profil ; il ne démontre pas les sessions concurrentes ouvertes. Le secours ancien refuse la lecture ; seule la version compatible est une voie de récupération. Le gate physique/commercial reste fermé. Aucun déploiement, aucune fusion main.

## F1 — répétition commerciale candidate
Origine http://127.0.0.1:4193 et nom commercial exact, seulement modes os17-commercial-rehearsal / os17-commercial-rescue-rehearsal ; aucun HTTPS accepté. Même base et origine que le build DB16 de référence dans le profil de test synthétique. Anciennes sessions ouvertes et CAS testés avant/après migration. Pas de modification du build commercial Vercel. Verdict CI à établir.

## F1 GREEN / F2 candidat
F1 CI 48857430885 ab20be4 : 3/3 SUCCESS, 912/912 tests, 5 scénarios par moteur, zéro JS/externe, 25 ressources cache, DB16→17 sept stores exacts, ancienne écriture refusée, rappel/ secours exacts. ZIP 16562560897/16562710314 SHA256 conformes, ZIP intègres, 6 PNG chacun inspectés ; revue claire, erreur ancienne session affichée dans bandeau vert (réserve UX historique), texte revue obsolète technique. Aucun déploiement.
F2 : 100 documents/PDF supplémentaires, enveloppe V16 cible 47–<50 Mio, migration et reprise fraîche, projections et export exact, rejet du budget dépassé. Résultats non acquis. Charge physique et véritable origine HTTPS toujours HOLD ; pas de déploiement.

F2 R1 RED CI 48860533853 : restauration DB16 non atteinte dans 120s après authentification de 48,52 Mio. R2 corrige ordre de la fixture et capture le motif de refus ; qualification charge HOLD, aucune conclusion de performance ni activation commerciale.

F2 R2 Chromium RED : V15 exact, DB17 atteint mais accueil non chargé au délai. R3 optimise validation interne sans cache, avec empreintes/index/registries/budget/CAS conservés. Qualification non acquise.
