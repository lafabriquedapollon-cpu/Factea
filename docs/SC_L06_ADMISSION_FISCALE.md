# SC-L06 A/B/D — Dossier d'admission fiscale Maroc (préparation, 09/12/2026)

Statut : HOLD. Recherche documentaire, pas de conseil fiscal ni de règle exécutable. Aucun taux actif ajouté. D21/D22/D25 et roadmap canonique exigent sources, applicabilité, dates, provenance et revue indépendante. Le moteur actuel fiscal.ts accepte exclusivement kind MANUAL, avec date de validité et hypothèse déclarée ; les primitives existantes ne vérifient pas juridiquement l'assujettissement, le droit à récupération ou le tarif douanier.

## Sources et niveau de preuve

| Source officielle | Ce qui a été effectivement consulté | Limite |
|---|---|---|
| [BO 7465 bis, 16/12/2025](https://www.sgg.gov.ma/BO/FR/2873/2025/BO_7465-bis_fr.pdf) | PDF ouvert, pages imprimées 3810, 3831, 3834 contrôlées visuellement ; LF 50-25 promulguée le 10/12/2025, art. 7 modifie notamment CGI 91, 92, 99, 112, 117, 123, 124 et 125 quinquies | Texte modificatif, pas CGI consolidé complet. Ne pas convertir en taux générique par produit. |
| [CGI édition 2026 — MEF/DGI](https://www.finances.gov.ma/Publication/dgi/2025/CGI-2026-FR.pdf) | Index officiel et extraits de recherche art. 95/101 ; pages DGI indexées art. 101/104 | Ouverture directe du PDF et pages DGI échouée. Texte intégral non vérifié, aucune règle admise. |
| [Services MEF / ADIL](https://www.finances.gov.ma/fr/Pages/e-Services-et-formulaires.aspx) | Extrait indexé : tarif et régime fiscal/réglementaire par marchandise, conditions préférentielles | Ouverture directe échouée ; aucun résultat ADIL spécifique au code, origine, date ou régime. |
| [Office des Changes — importations de biens](https://www.oc.gov.ma/fr/personnes-morales/importations-de-biens) | HTML ouvert : dossier d'importation, principe de règlement, exceptions, justificatifs de fret et frais accessoires | Ne fournit pas le taux effectivement appliqué par la banque. Vérifier édition IGOC applicable ; numérotation HTML 51 répétée pour crédit documentaire, renvois internes à 52 : ne pas résoudre par supposition. |
| [SGG — Bulletin officiel](https://www.sgg.gov.ma/arabe/BulletinOfficiel.aspx?wpmobileexternal=true) | Index consulté jusqu'au BO 7567-bis du 08/12/2026 | Contenu complet des BO ultérieurs à LF 2026 non étudié ; aucune garantie de consolidation actuelle ou future. |

Le BO confirme que les règles changent et comportent des exceptions ; la DGI est une piste de consolidation, non preuve complète du droit actuel dans ce dossier. ADIL et code douanier, décision de classement/origine/régime et pièces DUM sont à rapprocher. Cours BAM indicatif, taux douanier et taux bancaire réel sont trois notions distinctes : ne pas substituer l'un à l'autre ; obtenir la source officielle datée du taux douanier et la preuve bancaire. Aucun cours BAM ni source officielle spécifique du taux douanier n'a été récupéré dans cette passe.

## Fiches vierges à remettre à l'expert

A — TVA intérieure : date fait générateur et régime, nature du bien/service, régime du fournisseur et acquéreur, assiette, droit à déduction et exclusions, prorata justifié, paiement/facture, distinction droit, imputation et remboursement réel. Documents à obtenir : CGI applicable aux dates en cause, BO/modifications, instructions DGI, pièces du dossier. Un taux de récupération saisi n'est pas une preuve légale. Ne jamais inférer le remboursement cash.

B — Import : position tarifaire nationale complète et description, pays d'origine justifié et régime préférentiel ou commun, date de déclaration, Incoterm et composants de valeur, taux de change douanier avec source/date et taux bancaire justifié séparément, droits et autres taxes, assiette TVA import, preuve de déduction distincte, fret/assurance/banque à affecter une seule fois. Réunir tarif ADIL daté, code des douanes et décisions applicables, texte de l'accord le cas échéant, DUM et justificatifs. Pas de préférence ou exonération présumée. Un cas de classement incertain reste refusé.

D — Gouvernance : proposition de registre immuable par version, chaque règle candidate contient juridiction, type, identifiant, révision, champ d'application et exclusions, date d'effet, date de fin si établie, date de dernière vérification, date de réexamen, sources primaires (références précises, version, copie figée et SHA-256), règle de calcul/arrondi, pièces exigées, avis et identité de l'expert, références indépendantes. Etat initial DOCUMENTARY_CANDIDATE. Aucune admission par simple présence d'un URL ou d'un hash. Revue experte et validation des références, puis revue d'intégration propriétaire. Divergence, texte manquant, conflit entre règles, preuve insuffisante, date hors effet ou réexamen dépassé : abstention. Pas de priorité implicite par date de récupération. Rejeu historique avec version exacte, aucune réécriture rétroactive silencieuse. Nouvelle simulation hors ligne : si version non revue ou expirée, mode manuel explicite seulement.

## Matrice de preuve à exécuter après réception

| Lot | Cas positifs à référencer par l'expert | Cas négatifs obligatoires |
|---|---|---|
| A | HT/TTC, TVA non récupérable/partielle/totale, dates et pièces, différence coût/cash | exclusions, absence de pièce, prorata non justifié, taux inconnu, remboursement non établi |
| B | import commun, préférence justifiée, change douane différent du change paiement, fret déjà compris ou distinct, assiette et frais réconciliés | origine/code/régime/date manquants, conflit tarifaire, exonération non justifiée, double comptage, taux périmé |
| D | version datée et revue, sélection déterministe et rejouable, changement de règle sur date d'effet, historique conservé, fonctionnement hors ligne | expiration, modification source, références divergentes, chevauchement, règle étrangère, dégradation vers hypothèse implicite |

Aucun cas de référence légal n'est fourni ni chiffré ici. Ne pas attribuer les 9 points sur cette seule préparation ; validation expert + règles implémentées et tests indépendants requis. L06C déjà qualifié en périmètre manuel.
