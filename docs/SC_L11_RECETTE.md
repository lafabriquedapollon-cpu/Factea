# SC-L11 — Recette indépendante et appareils réels

Statut : protocole de préparation, aucune preuve physique ni corpus tiers présumé. Référence : docs/SMART_CALCULATOR.md. Production, DB15 active et Vercel hors périmètre.

## L11A — dossier à remettre au relecteur indépendant

Le relecteur ne doit pas recevoir les sorties du moteur ni les réponses des corpus de développement. Il reçoit uniquement le périmètre fonctionnel et le contrat d'entrée. Choisir des cas synthétiques distincts des fixtures existantes. Fournir 24 cas financiers (8 import/transformation, 8 BPU/DQE, 8 limites transversales) et 24 cas de propositions guidées (FR/Darija/mixte, omissions, ambiguïtés, unités, injections). Quantités, taux, devises et échéances explicitement manuels ; aucune règle fiscale présumée.

Pour chaque cas financier : caseId, famille, description, entrées et unités exactes, hypothèses explicites, source des hypothèses (fictive ou documentée), résultat attendu en centimes signés, quantité/unité exacte, détail du calcul indépendant, dates des flux et hypothèses manquantes, résultat attendu CALCULABLE ou REFUS. Pour chaque cas intent : caseId, texte brut, intention attendue ou ABSTENTION, champs certains, champs à laisser inconnus, motif, aucune action exécutable attendue. Les résultats sont gelés dans un fichier distinct de l'entrée avant exécution ; conserver empreintes SHA-256, date et identité/rôle du relecteur. Si données client réelles : ne pas utiliser.

Admission : exactitude centime et unités, aucune fausse acceptation critique, pas d'invention de champs ou de règle, aucune écriture métier, même sortie/rejeu. Toute erreur critique bloque le lot. Après correction, nouveau jeu de réserve indépendant ; le jeu révélé ne redevient jamais aveugle. En absence de tiers, HOLD L11A/L08A.

## L11C — préparation appareil réel

Conditions de sécurité : cible isolée synthétique DB16, nom factea-docu-lab-u3c-sc16-*, aucun appel au writer DB15 actif, origine locale sécurisée. Un build de production ne peut pas exécuter les fonctions DB16. Pour la future recette PWA, prévoir un artefact de qualification distinct, mode explicitement dédié, origine loopback épinglée, aucune publication Vercel ni ouverture sur réseau public. Une preuve de navigateur headless Windows n'est pas une recette tactile iPhone ni une PWA installée.

### Fiche de preuve par appareil

- Appareil/modèle, version OS, navigateur/version, mode navigateur ou PWA installée, date UTC.
- SHA exact du code/build et hash manifeste précache, origine, nom DB16 synthétique, état initial.
- Réseau réellement coupé (preuve OS ou journal), pas seulement origin 503. Pour chaque étape noter PASS/FAIL/NOT_RUN, temps mesuré, preuve capture/vidéo/journal et état après. Ne jamais utiliser la base de travail réelle.
- A. Démarrage en ligne, precache complet et intégrité manifeste, référence locale synthétique.
- B. Fermeture complète et démarrage hors ligne (cold start), mêmes montants, lecture de la simulation.
- C. Modifier un brouillon hors ligne, attendre statut sauvegardé, fermeture/réouverture, valeurs et révision identiques. Validation historique précédente inchangée.
- D. Deux sessions sur la même base : conflit, saisie conservée, copie locale sans écrasement.
- E. Annulation/injection d'interruption contrôlée en laboratoire : état avant/après exact, aucune archive ou facture altérée.
- F. Export sauvegarde chiffrée, mot de passe erroné et fichier altéré refusés, restauration dans un nouveau nom DB16, comparaison du registre et archives par contenu et empreintes. Ancien lecteur refuse, aucun downgrade.
- G. Capacité et quota : limites exactes, refus explicite sans mutation, pas de suppression des anciennes données pour gagner de la place.
- H. Secours : procédure documentée, preuve de réouverture/restauration compatible, pas d'écrasement. Un échec de version interdit le retour à un writer ancien.
- I. Test interface tactile : 390 px et viewport natif, clavier, focus, lisibilité et erreurs, captures avant/après seulement si un changement visuel est réalisé.

Windows : un banc local peut être piloté sur le poste de qualification ; identifier le navigateur effectivement lancé et distinguer headless/manuel. iPhone : vraie interaction et mode avion requis ; ne pas transformer le serveur local Windows en service exposé sans autorisation. Si origine sécurisée loopback inaccessible sur l'appareil, HOLD appareil (pas de simulation de preuve). Pas de déploiement en production pour contourner cette barrière.

## L11D — admission

Recueillir résultats exacts L11A/B/C, limitations, SHA et CI, logs de sécurité, manifestes et fichiers de preuves. Toute gate non satisfaite reste réservée. Aucune admission réglementaire globale ou autorisation de déploiement présumée. Avant release, décider version de backup et compatibilité writer/rescue, plan de sauvegarde et GO PROD explicite.

### Banc PWA compilé SC local (candidat 09/12/2026)
- Construire depuis la racine : node labs/smart-calculator-l10/pwa-build.mjs. Produit un répertoire temporaire factea-sc-pwa-qualification-* exclusivement.
- Origine autorisée : http://127.0.0.1:4189 ; mode sc-qualification et pin exact ; noms DB16 factea-docu-lab-u3c-sc16-pwa-* uniquement. Aucune ouverture réseau/LAN/public. Ne jamais servir avec Vite preview (décompression transparente des .gz OCR -> hash mismatch). Le banc pwa-offline.mjs sert les octets exacts, avec CSP et autres en-têtes de sécurité du repo.
- Recette automatisée : SC_PLAYWRIGHT_PACKAGE chemin package.json Playwright, node labs/smart-calculator-l10/pwa-offline.mjs chromium puis webkit. Artefacts sc-l10-ui/<engine>/sc-pwa-proof.json et captures. Build isolé, pas de Vercel. Ne pas confondre mode archive-release ni shell vide avec PWA SC.
- Le test ferme/recrée l'onglet, coupe l'origine (503 contrôlé), Chromium simule aussi réseau offline ; ce n'est ni redémarrage complet installé ni coupure OS physique. Le banc Windows ne permet pas d'inférer iPhone. Le port loopback Windows est inaccessible depuis iPhone ; une stratégie sécurisée dédiée doit être décidée avant accès depuis un autre appareil. Ne jamais contourner la garde pour publier la QA.

- Recette manuelle Windows : après build, node labs/smart-calculator-l10/pwa-serve.mjs <répertoire temporaire exact>. Le serveur vérifie les empreintes du manifeste avant écoute, sert uniquement les fichiers admis en octets exacts, refuse POST et chemin inconnu, écoute seulement 127.0.0.1:4189. Arrêt Ctrl+C. Ouvrir dans un profil navigateur de qualification distinct ; ne pas utiliser un profil ou une base de production. Installer SC QA si disponible, puis exécuter la fiche physique ; arrêt du serveur seul ne constitue pas une coupure réseau OS. Le banc ne doit jamais être exposé au LAN ou sur Vercel.

### Preuves acquises — 09/12/2026
- CI 48336936813 sur 9f0cd26926091cd60042b848e2af285acf1db9bc : 788/788, 21/21, garde compilée, PWA et restauration GREEN sur Chromium et WebKit. Évidence automatisée, non physique.
- Test Windows avec profil Chromium persistant inédit et fermeture complète du navigateur par deux fois ; serveur local arrêté (connexion impossible), historique et archives intacts, restauration exacte. 654/642 ms de relance. Script reproductible : node labs/smart-calculator-l10/pwa-process-restart.mjs <répertoire de build> avec SC_PLAYWRIGHT_PACKAGE. Ne pas confondre avec une PWA installée, un test tactile ni une coupure réseau OS. N'interrompt pas les autres sessions Windows ; aucune action réseau système.
- Gate physique restante : ouvrir uniquement le banc local avec profil dédié, installer si le navigateur le permet, redémarrer l'application installée et vérifier étapes A–I. Pour l'iPhone, l'origine loopback du PC n'est pas accessible : ne pas exposer le serveur et ne pas modifier la garde sans une décision explicite de l'utilisateur sur un accès isolé et sécurisé. Une preuve de mode avion OS doit être recueillie par l'opérateur, pas par une coupure de réseau du poste distant.

### Clôture automatisée
CI 48338296931 exact 843e49a : SUCCESS sur les deux moteurs, 788/788 chacun, 21/21, garde production, PWA et restauration. Redémarrage processus Chromium Linux 226/281 ms, même manifeste SHA-256 que le test Windows. Aucun point physique acquis.
Dossiers à remettre aux opérateurs : [relecteur indépendant](SC_L11A_RELECTEUR.md) et [fiche appareil réelle vierge](SC_L11C_FICHE_APPAREIL.md). Ne pas remplir à partir de CI ou d'hypothèses. L11A et L11C restent HOLD jusqu'aux preuves ; L11D non admis.
