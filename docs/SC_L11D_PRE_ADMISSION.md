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
