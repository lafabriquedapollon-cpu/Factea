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
