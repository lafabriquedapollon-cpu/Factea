# SC-L11D — Pré-admission (non signée)

État : HOLD, qualification laboratoire 80/100. Aucun GO PROD. Référence runtime dernière CI verte c54b97dd61df4e90cbf3e088c2ac5dcef7ece159 ; CI 48367214806, Chromium 148529320261 et WebKit 148529320869 : 811/811 chacun, 22/22 DB16, fence 8/8, PWA et secours SW PASS. Le registre documentaire fiscal est un candidat supplémentaire de laboratoire, non un référentiel actif.

| Gate | Points réservés | Preuve nécessaire pour admission | État |
|---|---:|---|---|
| L06A/B/D | 9 | Textes complets applicables, périmètres et pièces, avis fiscal/douane indépendant, règles implémentées et références exactes indépendantes, versionnement et abstention | HOLD |
| L08A/L11A | 5 | 24 cas financiers + 24 intent indépendants, références et empreintes figées avant observations, revue de provenance, aucun écart critique | HOLD |
| L11C | 2 | Recette A–I sur appareils réels et PWA installée, origine isolée, sauvegarde et secours, coupure OS constatée | HOLD |
| L11D | 1 | Toutes gates précédentes admises, SHA exact, preuves, limites, revue de qualification | HOLD |
| L12A/C/D | 3 | Offres et capacités réelles qualifiées, coûts/prix documentés, GO PROD explicite, recette post-prod, maintenance/closeout | HOLD |

## Prochaine action opérateur

- Relecteur : utiliser [SC_L11A_RELECTEUR.md](SC_L11A_RELECTEUR.md). Ne jamais lui communiquer les sorties du moteur avant gel de ses références. Soumettre les deux fichiers et les pins séparément.
- Expert : utiliser [SC_L06_ADMISSION_FISCALE.md](SC_L06_ADMISSION_FISCALE.md). Fournir les pièces et les dates d'application ; contrôler les conflits, exclusions, droit à déduction et classement. Le code documentaire ne certifie pas l'autorité et ne renvoie aucun taux utilisable.
- Appareils : utiliser [SC_L11C_FICHE_APPAREIL.md](SC_L11C_FICHE_APPAREIL.md) et [SC_L11_RECETTE.md](SC_L11_RECETTE.md). Windows : installation dans profil de qualification distinct, origine locale épinglée. iPhone : l'origine loopback du PC est inaccessible ; décision explicite requise avant tout nouveau transport ou exposition. Coupure réseau uniquement par opérateur local. Aucune preuve headless ne remplace la fiche physique.
- Après réception : exécuter les contrôles, corriger les défauts, relancer les cas de réserve indépendants si nécessaire ; n'accorder les points qu'après admission. Préparer décision propriétaire distincte et couple writer/rescue production avant une éventuelle release, jamais par contournement du mode laboratoire.

Ne pas confondre la note pondérée avec un pourcentage de fonctionnalités commerciales prêtes : les API et démonstrations restent isolées, pas de licence, pas d'intégration commerciale complète, pas de référentiel fiscal actif. Les preuves automatiques ne rendent pas les gates externes facultatives.

## Annexe L11C — proposition d'admission hybride (09/12/2026)

Le propriétaire a demandé un Preview Vercel isolé puis la poursuite des tests fonctionnels sous Linux. Cette décision de méthode n'est pas une dispense implicite des critères physiques initiaux. Les preuves portent sur deux artefacts différents : Preview HTTPS à 667fda40545366f4d565db9543dd9f8ae103fd6d (dpl_6kF8bcTqdihUrT8XPpi5Xfx2mFNF), et banc loopback à 36289d865af12ec9fb072857f0d5fec924f1b1c4 (CI 48385288055, jobs 148593973888 et 148593973979). CI générale 48374316084 sur e56ba56f072c5895a6223bb5a80d797c3ec0c7d2 : 818/818 chacun, 22/22 DB16, fence 8/8 et secours SW PASS. Le HEAD canonique de reprise avant cette annexe est 0addb756c15ff983439b49e29413f7076b555098, documentation uniquement depuis cette CI sur la branche principale de QA. Ne pas transposer automatiquement le résultat du loopback au Preview HTTPS.

| Contrôle | iPhone / Preview (déclaration opérateur) | Linux / banc isolé (preuve instrumentée) | Verdict hybride proposé |
|---|---|---|---|
| A. Démarrage et cache | Démarrage et calcul en ligne confirmés ; hash cache non mesuré | 31/31 fichiers cache, refus origine différente | Couverture fonctionnelle, intégrité cache appareil non prouvée |
| B. Relance offline | PWA installée, mode avion sans Wi-Fi, fermeture/réouverture réussies | Relance à froid, origine indisponible ; Chromium offline émulé | PASS déclaré physique + PASS automatisé |
| C. Persistance | 240→241 MAD/kg conservé et historique intact déclarés | 240→241 et wire historique/archives identiques | PASS déclaré physique + PASS automatisé |
| D. Concurrence | NOT_RUN | Deux vrais onglets, gagnant 101, copie 102, aucune perte, historiques intacts | PASS automatisé uniquement |
| E. Interruption | NOT_RUN | CI générale : abort et révision préservée | PASS automatisé uniquement, injection contrôlée |
| F. Backup | NOT_RUN | 180763 octets, refus mot de passe/tamper/ancien lecteur, restauration exacte et source intacte | PASS automatisé uniquement |
| G. Quota | NOT_RUN | Refus sur budget artificiel et benchmarks bornés ; pas de saturation réelle du stockage iOS | PARTIEL, budget logiciel prouvé |
| H. Secours | NOT_RUN | Transition writer→rescue→writer, zéro mutation, restauration V15 exacte, ancien cache conservé | PASS automatisé loopback, pas de secours HTTPS installé |
| I. Interface | Interaction et calcul confirmés ; focus, clavier, erreurs et captures non contrôlés | Viewport 390×844 et captures ; pas d'acceptation tactile | PARTIEL |

Aucun OS/build, temps physique, empreinte de cache de l'appareil ni vidéo/capture fournis. Ne pas inventer ces valeurs. Le résultat propriétaire est une preuve déclarative recevable de l'expérience qu'il rapporte, pas un journal d'instrumentation. La protection Vercel et le pin d'origine du Preview sont distincts des contrôles métier ; le projet de production n'a pas été changé.

### Décision proposée
- Conserver les PASS physiques B/C et les PASS instrumentés D/E/F/H dans leur périmètre exact.
- Autoriser la substitution Linux pour D/E/F sur ce lot uniquement si le propriétaire accepte explicitement cette révision du protocole. Ne pas assimiler la simulation d'un budget à la saturation OS, ni le secours loopback au secours de l'artefact HTTPS.
- Réserver l'admission intégrale L11C (2 points indivisibles selon la grille actuelle) tant que la couverture physique A/G/H/I et la portée du secours ne sont pas résolues, ou tant qu'une modification formelle de ces critères et son risque résiduel ne sont pas acceptés. Aucun point partiel inventé, aucun GO PROD.
- Aucun besoin de répéter les tests fonctionnels déjà verts. Prochaines gates indépendantes : corpus tiers aveugle L08A/L11A et expertise fiscale L06A/B/D. Les tâches de qualification finale et livraison restent conditionnelles.

Verdict actuel : HOLD L11C, 80/100. Proposition non signée ; ni modification des critères d'admission ni changement d'architecture de production.

## Actualisation des preuves et gates — 09/12/2026
La référence 811/811 en tête est historique ; dernière qualification générale : commit 1b11a193a3a60810d9ebcf9726946c00281c2004, CI 48420275491, jobs Chromium 148719322330 et WebKit 148719322854, 847/847 TAP chacun, zéro échec/skip, fence 8/8 sans DB, persistance/PWA/secours PASS, restart complet Chromium uniquement. Diff vers 0915d1dde90d576a7ddf189cf31e7dba09e1139d limité à deux .md ; handoff corpus 3cb33087720a4b30b5a555b186a13e2b37bd24fd documentaire uniquement. L06 : CGI officiel et copie APSF identiques SHA-256 ; BO FR/AR inspectés, original ADII endommagé, copie EcoActu lisible mais non officielle ; aucune consolidation ni admission tarifaire, tests de refus verts. L08A/L11A : kit vierge disponible dans la conversation, aucun corpus tiers reçu. L11C : B/C déclarés physiques, A/I partiels, D/E/F automatisés, G budget artificiel, H secours loopback ; proposition de substitution non signée. L12 : offre et maintenance préparées dans SC_L12_PREPARATION.md, aucun tarif adopté ni droits commerciaux ni livraison réelle. Les 20 points réservés restent 9+5+2+1+3. Ne pas répéter les recettes vertes ni générer de faux corpus. Actions opérateur distinctes : (1) transmettre le kit à un relecteur tiers, recevoir fichiers et pins avant exécution ; (2) fournir preuve fiscale consolidée et applicable, revue compétente ; (3) choisir maintien des critères physiques originaux (recommandé) ou révision formelle explicite, sans confondre les artefacts. L11D/L12 restent dépendants de ces gates et du GO PROD séparé. Aucun changement runtime ni déploiement.
