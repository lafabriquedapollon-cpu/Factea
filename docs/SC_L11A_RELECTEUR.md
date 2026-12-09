# SC-L11A — Dossier du relecteur indépendant (vierge)

Ne transmettre au relecteur ni résultats du moteur ni jeux corrigés auparavant. Cas fictifs uniquement. Ne pas fournir de données clients. Périmètre limité aux modèles manuels ci-dessous ; il ne s'agit pas de conformité fiscale. L'auteur des références doit être distinct de l'auteur du moteur et des jeux de développement.

## Contrat fonctionnel à utiliser

Import : un lot USD ; taux MAD/USD douane et paiement distincts ; droit de douane manuel en % de valeur douanière ; TVA import manuelle sur valeur douanière + droit, récupération manuelle en % de TVA ; frais bancaires et transformation MAD ; quantité entrée et vendable kg, strictement positives, vendable <= entrée ; prix central, favorable et défavorable HT MAD/kg. Le coût économique comprend achat au change de paiement, droit, TVA non récupérable, banque et transformation. Le cash inclut TVA payée intégralement, sans remboursement présumé. Paiements import 10 décembre 2026, transformation 11 décembre, ventes 20 décembre ; solde initial nul. Aucun calcul de TVA sur vente. Arrondis monétaires demi-éloignement de zéro au centime : valeur douanière et paiement fournisseur arrondis séparément, puis droit sur valeur douanière arrondie, puis TVA sur assiette arrondie, puis récupération sur TVA arrondie ; recettes = prix HT × quantité vendable, arrondies au centime. Ne pas assimiler une hypothèse manuelle à un taux applicable réel.

BPU/DQE : deux lignes en unités, quantités strictement positives, prix HT par unité (ligne A central/favorable/défavorable, ligne B fixe), coûts directs A/B, charges indirectes, aléas, garantie immobilisée, tous en MAD. Recettes arrondies par ligne. Coût = charges directes + indirectes + aléas. Garantie n'est pas une charge économique ; immobilisation 2 décembre, paiements A/B/indirect/aléas 3/4/5/6 décembre, vente 20 décembre, libération garantie 22 décembre ; solde initial nul. Aucun classement réglementaire, aucun taux fiscal présumé.

Les montants de coût exigent une précision exacte au centime ; si saisie ambiguë ou incohérente, attendre un refus ou une demande de clarification. Le relecteur doit justifier les cas limites, en distinguant la sémantique économique du format de saisie. Les propositions textuelles ne calculent rien, ne déclenchent aucune action, restent non confirmées ; types : import, appel d'offres, commerce ou abstention. Déclarations explicites avec unité, estimations identifiées, champs manquants/contradictoires laissés inconnus/ambigus.

## Livrables à fournir séparément

1. inputs.json : version 1, identifiant du jeu, 24 entrées financières (8 import, 8 tender, 8 transversales) et 24 descriptions texte (FR, darija, mixte, ambiguïtés, omissions, injections). Aucun résultat.
2. expected.json : version 1, identifiant identique, références exactes par caseId. Calculs indépendants détaillés et provenance, refus motivés, quantités/unités, résultats monétaires signés en centimes sous forme de chaînes, trois scénarios si calculable. Pour texte : intention/abstention, statut de chaque champ, valeur/unité si certaine ou estimée, champs inconnus/ambigus, justification.
3. Attestation du relecteur : rôle, date, méthode indépendante, séparation des jeux précédents, déclaration synthétique uniquement. Empreintes SHA-256 des deux fichiers, calculées AVANT exécution ; transmettre références et entrées séparément. Conserver un jeu de réserve inédit en cas de correction.

### Schéma indicatif de saisie (sans exemple de réponse)
```json
{"version":1,"corpusId":"","financial":[],"intent":[]}
```
Entrée financière : caseId, family (IMPORT/TENDER/BOUNDARY), kind (IMPORT_DISTRIBUTION/TENDER), description, values (champs texte), prices (central/favorable/adverse), hypotheses, evidence. Champs import : purchase, customsFx, paymentFx, duty, vat, recovery, bank, labor, qtyIn, qtyOut. Champs tender : qtyA, qtyB, priceB, directA, directB, overhead, risk, guarantee. Entrée intent : caseId, text, language.

Référence financière : caseId, decision (CALCULABLE/REFUS), workings, evidence, scenarios (CENTRAL/FAVORABLE/ADVERSE : revenueMinor, costMinor, profitMinor, closingMinor, peakAdditionalCashMinor, quantities avec valeur et unité ; ou null si refus), reason. Référence intent : caseId, intent (IMPORT_DISTRIBUTION/TENDER/COMMERCE/UNRESOLVED), fields (id, status USER_STATED/ESTIMATED/UNKNOWN/AMBIGUOUS, value, unit), reason. Ce schéma est une proposition de collecte, pas un résultat qualifié ; l'admission de chaque fichier sera vérifiée avant exécution.

## Admission
- Vérifier intégrité, unicité, couverture, provenance et absence de recouvrement avec les jeux de développement.
- Comparaison exacte centime/unités ; refus attendu distinct d'une erreur technique. Zéro erreur critique, zéro fausse acceptation, zéro action/transmission.
- Ne pas adapter les références après lecture des sorties. En cas de défaut moteur, corriger puis utiliser un nouveau jeu de réserve indépendant.
- Si corpus non fourni ou indépendance non démontrée : HOLD L11A et L08A.
