# FACTEA — Reconstruction source

Goal: editable React/TypeScript source with feature and data compatibility, compared with the recovered V2.
Reference: immutable recovered V2 deployment dpl_13qo8C8ZFaTU6xUtb3SyDWYBpcBL; Git SHA 5536807730864ece73f05793207bccbc8b21a81a.
Reference ZIP SHA256: 5ed8bb8b9f8d0e8d0cf88761c822ec5b5bf81b76f4072511593d5318320aaa2c.
Baseline verified: isolated localhost Chrome, onboarding 5 steps, draft quote with TTC 72000 / HT 65454.55 / VAT 6545.45, PDF signature and save, IndexedDB persistence after reload; no JS errors or local HTTP failures.
The reference bundle is minified, no original sources or source maps; this workspace does not contain reconstructed application code yet.
Next: extract exact financial formulas and data adapters from bundle, create tests before implementing typed modules; then PDF, quote revision, import, share/settings, UI parity at 390/430/768. Preserve schema and counters. Verify offline and backup/restore before considering deployment.
No Vercel deploy authorized. Never use real user data in tests. Keep original archives unchanged.

# FACTEA P0 — correction du parseur (candidat local)
Date: 2026-11-26
Goal: empêcher création de devis importés incohérents, corriger la régression du PDF FACTEA Premium.
Verified: 12/12 unit tests; real PDF round-trip one line, quantity 300, unit HT 218.181818, VAT 10%, totals HT 65454.55 VAT 6545.45 TTC 72000.00. VAT changed to 20% blocks validation, restored to 10% allows draft. No page errors or failed local HTTP requests.
Root cause: heuristic table selection preferred longer malformed candidate, misread 65454.55 as quantity 65 and unit price 454.55. Canonical schema validation omitted independent source totals, VAT default 20%.
Correction: strict structured PDF table + source row total; source evidence preserved across edits; all three totals compared to existing ri calculator to cent; no default VAT for file imports; full article review, source text disclosure, mismatch status and creation guard.
Local candidate: C:/Users/lenovo/FACTEA_P0_Candidate_20261126
Reconstructed independent module: src/import/parser-safety.mjs; tests: src/import/parser-safety.test.mjs; real synthetic fixture: fixtures/p0-real-pdf-trace.json. Run node src/import/parser-safety.test.mjs.
UI screenshots: C:/Users/lenovo/FACTEA_P0_Before_20261126 and C:/Users/lenovo/FACTEA_P0_After_20261126.
Not certified: mixed VAT, discounts from arbitrary layouts, multipage, OCR, Excel/Word, offline SW versioning and wider regression. Strict gate deliberately blocks uncertain inputs; manual creation remains available. No row insertion/deletion yet; source text, not original visual PDF preview. Candidate is a patched compiled build for proof, not production-ready or reconstructed React source. No deployment or GitHub change.
Original archive SHA unchanged: 5ed8bb8b9f8d0e8d0cf88761c822ec5b5bf81b76f4072511593d5318320aaa2c
Next: expand fixtures/coverage for multiple formats and mixed VAT, discounts, pagination; allow verified line edits and original document preview, migrate integration to reconstructed source, certify PWA and UI.
Visual before/after: inspected 390, 430, 768 px, same fixture. All three document scroll widths equal viewport. Correct article and no horizontal overflow. Visual assessment 7/10 (subjective): clear status, native Factea style, source text accessible; long vertical review, totals/actions below fold; compact/sticky summary and source PDF preview pending. Not accessibility certification.


# P0-B/C/D — parseur, OCR et revue
Date : 2026-11-26
Goal : import conservateur contrôlé, hors ligne et correction des lignes sans perte financière.
Candidat final local : C:/Users/lenovo/FACTEA_P0D_Candidate_20261126
Preuves : module v3, 31/31 unitaires ; 9/9 fichiers PDF/Excel/Word (4 valides, 5 bloqués) ; OCR image et PDF mixte scan/texte hors ligne après arrêt serveur (aucune requête supplémentaire) ; revue suppression réelle bloquée, restauration puis fusion identique validée (550 HT, 60 TVA, 610 TTC). 0 erreur JS / HTTP sur tests.
TVA mixte et remises : 297 HT / 43.20 TVA / 340.20 TTC. Arrondi historique flottant conservé ; divergence possible au demi-centime, blocage si écart source.
OCR : Tesseract 7.0.0 et core 7.0.0, fra/eng 1.0.0, archives SHA512 vérifiées ; 10523431 octets de ressources OCR. 26 précaches tous SHA256 vérifiés. Installation initiale en ligne locale, puis fonctionnement hors ligne démontré.
UI : aperçu original local (lien PDF blob validé, pas rendu du lecteur PDF), image originale intégrée, avertissement OCR, ventilation TVA et remise globale visible, suppression/restauration/fusion conservatrice. BEFORE/AFTER 390/430/768 inspectés ; score subjectif 7/10, revue longue sur mobile.
Limites : corpus synthétique ciblé, pas certification documentaire universelle. Mise à jour depuis ancien SW, Safari/iOS, scans dégradés, corpus réel et corpus adversarial élargi non certifiés. Arrondis à revoir séparément. Candidat compilé patché et modules reconstruits ; source React complète non reconstruite. Aucun Vercel/GitHub modifié.
Reprise : src/import/parser-safety-v3.mjs et parser-safety-v3.test.mjs, fixtures/p0b, reference/p0d-candidate.
Next : tester migration SW V2 → candidat, Safari/iOS et documents réels anonymisés ; intégrer aux sources reconstruites et certifier avant tout déploiement autorisé.
Hashes : {"originalArchive":"5ed8bb8b9f8d0e8d0cf88761c822ec5b5bf81b76f4072511593d5318320aaa2c","candidateBundle":"d40affab6d33864c7d3d91693b5b804f9af7578a53ad677fd81c3a4ca52dee56","candidateParser":"bd6008d2f9fe866438abc1b72fded833a44dc76d2c98c735f28971b0595003be","candidateSW":"dc90a40e4d28521a2296d8822182e5a2a62fc52465acd21817c154427dd25872","candidateCSS":"fe20b9948b25fd9bcdd8cdf564e14f80367f6fecea0e784c29ff211482d9445a"}


# P0-E — Migration et WebKit
Date : 2026-11-26
Goal : certifier la transition locale V2 vers P0D et qualifier WebKit avec profil iPhone 13.
Chrome : V2, société fictive configurée et devis enregistré (TTC 72000 MAD). IndexedDB v3 : 5 stores, documents=1, settings=1, catalog/clients/counters=0. Switch serveur même origine, update SW réel et controllerchange, reload. Cache 19 → 26, 26/26 SHA256 conformes, aucun ancien contenu divergent. Snapshot des clés/valeurs et schéma des cinq stores identique. Serveur arrêté et navigateur offline : ancien devis visible, import PDF multipage TTC 340.20 MAD réussi, aucune requête serveur supplémentaire. Limite : trois stores vides, pas de migration de données réelles.
WebKit Windows 26.6 build 2359, Playwright 1.63.0, profil iPhone 13 390x844 : démarrage, configuration, IndexedDB v3, cache 26 ressources, OCR image et brouillon TTC 220 MAD avec serveur actif, puis nouvel essai après arrêt serveur et reload, succès sans nouvelle requête serveur. Simulation context.setOffline(true) : erreur interne WebKit au reload, non certifiée ; test serveur arrêté sans mode offline simulé réussi. Première tentative avec exécutable 2311 incompatible arrêtée. Installation officielle du build 2359. Pas de test Safari iPhone physique, mode avion ou PWA installée iOS.
Preuves et scripts : reference/p0e-certification. Candidat inchangé. Aucun déploiement ou Git distant.
Next : reconstruire source React/TS modifiable en intégrant module parseur v3, puis P1 éditeur riche/PDF ; validation iPhone physique et corpus documents réels anonymisés avant diffusion.


# R1 / P1 — sources reconstruites et éditeur enrichi
Date : 2026-11-26
Goal : rétablir un socle maintenable indépendant de l’ancien GitHub, réintégrer P0 et valider la mise en forme / PDF.
Candidat : C:/Users/lenovo/FACTEA_Source_Reconstruction_20261126. React 19.2.0, TypeScript 5.9.3, Vite 7.2.2, jsPDF 4.2.1, lockfile. Base DEV séparée facture-pwa-reconstruction-dev ; aucun accès aux données réelles. Le dépôt V2/P0D compilé original est inchangé.
Parité financière vérifiée : 5 000 documents déterministes et 2 000 combinaisons HT/TTC contre fonctions originales extraites du bundle. 15/15 tests métier/finance/rich/PDF ; 31/31 tests parser-safety v3. Reproduction de la règle d’arrondi V2, cas limites plus stricts dans validation et plancher de numérotation incluant la reprise. Test navigateur des cinq stores peuplés : numérotation concurrente DEV-2026-021/022/023, interdiction modification/suppression/finalisation doublon, paiement partiel puis soldé, annulation numéro non réutilisé.
Parseur réintégré via modules reader.ts et quote.ts et composant ImportReview.tsx. Bibliothèques de lecture compilées récupérées dans public/vendor et OCR local repris ; 9/9 imports réels (4 acceptés/5 bloqués), OCR PDF mixte dans build reconstruit et persistence du brouillon. Pas de service worker du nouveau source encore ; hors ligne démontré sur ancien P0D seulement.
P1 : optional plain-text marks (bold/italic/underline), champs objet et désignation, aperçu, stockage après reload, copie/révision. PDF jsPDF nouveau thème prototype : texte enrichi, numérotation et pagination, colonnes TVA/remise et PU jusqu’à 6 décimales, signatures sans chevauchement. 70 articles testés avec layout. PDF réel exporté 3156 octets avec Helvetica-BoldOblique, soulignement inspecté, TTC 400 MAD. Round-trip export/import PDF enrichi 1 article 300 x 218.181818 HT / 10% / TTC 72000 : READY sans issue, aucun contournement financier. Le marquage géométrique du propre PDF est une aide au regroupement des fragments, pas une preuve de confiance.
BEFORE/AFTER 390/430/768 px, mêmes textes visibles et même largeur ; données numériques de la capture BEFORE différentes (fixture saisie manuellement). Aucun débordement horizontal dans les captures. Score visuel subjectif 7/10 pour fonctionnalité : contrôles accessibles 44 px, aperçu fidèle, mais formulaire plus haut, ancienne identité visuelle non reproduite. Nouveau PDF lisible mais theme et métadonnées métier incomplets.
Validation finale : FINAL_REGRESSION_PASS, code 0, build Vite sans avertissement chunk (PDF lazy-loaded), 15/15 + 31/31 + 9/9 + browser rich/scan/roundtrip.
Limites : reconstruction partielle et non production-ready. UI finale et parcours historique, catalogue, finalisation/paiements (repository testé, UI non raccordée), sauvegarde/restauration, partage, cachet/signature/logo, thèmes Origin/Premium/Majestic et autres, mentions légales, PDF longs/roundtrip multipage riche, arrondis, source PWA/service worker et Safari/iPhone réel restent à couvrir. Les tests navigateur actuels référencent les fixtures et Playwright du ThinkPad. L’interface DEV ne doit pas servir à facturer. Aucun déploiement ni push Git distant.
Next : restaurer les parcours métier et l’identité UI de V2, intégrer sauvegarde/restauration et SW source ; compléter les PDF existants et certifier avant une demande de déploiement.


# R2 — parcours V2, sauvegarde et PWA
Date : 2026-11-26
Goal : rétablir les parcours métier et l’interface V2, sauvegarde atomique et fonctionnement PWA local.
Référence : commit R1/P1 60a0251 ; branche feat/r2-workflows. Base DEV inchangée et séparée des données réelles.
Parcours Chrome : réglages société/compteur de départ, création client/catalogue, réutilisation, mode TTC maintenu au changement TVA (3 × 240 MAD TTC), finalisation verrouillée DEV-2026-021, révision, facture F-2026-001, paiement 200 + 520 MAD, recherche et filtre, rechargement payé. 0 erreur JS. Modification/suppression mémoire implémentées mais pas testées dans ce scénario.
Sauvegarde : JSON v3, import v1/v2 sur fixtures, validation doublons, lignes et marques, restauration transactionnelle, compteurs max existants/importés, confirmation explicite. Test navigateur : export du devis 041, refus doublon, restauration. Données synthétiques exclusivement.
PWA : 35 ressources précachées, SHA256 vérifié à l’installation et après installation, SW spécifique au candidat DEV. Chrome serveur arrêté + réseau offline : reload, devis existant, import PDF mixte OCR, création/enregistrement brouillon, export PDF valide ; 0 requête serveur supplémentaire, 0 erreur JS. Migration depuis P0D et iPhone physique non testées pour nouveau projet.
Non-régression : build/TS, 20/20 métier + 31/31 parseur, 9/9 fichiers, rich text/persistance, OCR et réimport propre PDF à 72000 MAD ; R2_FINAL_REGRESSION_PASS code 0.
Visuel : référence V2 et BEFORE/AFTER dashboard à 390/430/768 inspectés ; autres vues après, absence de débordement horizontal. Score subjectif 8/10 dashboard, pas identité pixel-perfect ; barre de navigation masque une partie du contenu tant qu’on ne défile pas, raccourcis bas, icônes simplifiées.
Limites : le prototype PDF P1 reste seul actif, identité/logo/cachet/signature, mentions légales, thèmes historiques et partage non reconstitués. Auto-mémorisation lors de la finalisation, qualification CRUD complète, audit sécurité/données réelles, migration SW et iPhone réel restent à faire. Aucune production, aucun Vercel, aucun push.
Next : parité PDF (thèmes, identité, cachet, mentions légales et partage), puis test migration et données synthétiques élargies.


# R3 — PDF, identité et partage
Date : 2026-11-26
Goal : réintégrer les huit thèmes historiques, l'identité société et les options de partage dans le code reconstruit.
Succès observé : huit PDF distincts, trois images locales intégrées (logo, signature, cachet), mentions société, pied de page, devis réimporté à 72 000 MAD TTC sans écart. Thèmes Original, Premium, Majestic, Lumière, Terracotta, Innova, Platine et Atlas Prestige : 8/8 READY.
Implémentation : src/pdf/themes.ts, identity.ts, render.ts ; IdentitySettings, CompanySettings, PdfPreview ; src/domain/share.ts. Traitement local des pixels blancs, rejet URL distante/SVG dans sauvegarde, signature/cachet non appliqués aux documents annulés. Choix modèle par document en aperçu ; modèle par défaut Original/Premium conservé pour compatibilité V2. WhatsApp/mail préremplissent le texte seulement ; partage PDF + texte via Web Share API, fallback téléchargement manuel et copie du texte. Aucun envoi réel ; API simulée.
Preuves : 25/25 tests métier/PDF dont 70 articles par thème, 31/31 parseur, 9/9 imports, OCR, persistance rich text, roundtrip 72 000 MAD, 35/35 cache et PWA hors ligne. R3_FINAL_REGRESSION_PASS puis R3_FOOTER_REGRESSION_PASS, codes 0. Tests Chrome : 8/8 thèmes réimportés avec trois images, mentions ICE/RC/RIB, aucun JS error ni requête externe bloquée. Premier échec du harnais dû au lecteur Chrome interne, puis filtre corrigé. Numéro Atlas replacé dans la bordure et rendu revérifié.
Visuel : PDF R2 avant et R3 après avec même fixture ; les huit PDF inspectés, sélection des thèmes à 390/430/768 sans débordement horizontal. Score subjectif 8/10 pour lisibilité ; variantes reconstruites non pixel-perfect, sélecteur long sur téléphone et lecteur PDF natif mobile non certifié. Capture avant UI spécifique à R3 non réalisée à trois largeurs : comparaison R2 PDF et référence V2, pas certification visuelle exhaustive.
Limites : partage natif physique iOS et WhatsApp/mail effectifs non testés ; aucune certification juridique des mentions ; données exclusivement synthétiques ; les thèmes sont des adaptations, pas les anciens moteurs exacts. Migration P0D/V2 vers nouveau source, auto-mémorisation, CRUD complet, documents riches multipages réimportés, audit sécurité et iPhone physique à qualifier.
Next : R4 qualification migration locale V2/P0D -> source avec cinq stores peuplés, contrôle compteurs, mémoire client/catalogue et documents riches ; tests de sécurité, WebKit puis iPhone physique si disponible. Aucun déploiement Vercel, aucun accès aux données réelles, aucun push.
Preuves : reference/r3-pdf-share ; tests/browser-r3.mjs ; tests/r3-pdf-share.test.mjs.


# R4 — migration, sécurité ciblée et compatibilité WebKit
Date : 2026-11-26
Goal : migrer sans perte les cinq stores de l'ancien FACTEA, préserver les numéros réservés, qualifier le nouveau build sur Chrome et WebKit, renforcer la restauration et l'import PDF.
Preuves : R4_FINAL_BUILD_PASS, code 0, build TypeScript/Vite ; 27/27 tests métier + 31/31 parseur ; 9/9 imports, 8/8 thèmes, rich text et export PDF, R2 workflows. Migration effective du SW P0D vers le nouveau source à même origine locale, base historique v3 synthétique (4 documents, réglages, clients, catalogue et compteurs tous peuplés), export V3 explicite en lecture seule, restauration confirmée vers base DEV séparée ; ancienne base identique avant/après, compteur DEVIS 042 préservé et prochain 043 ; facture payée et devis annulé conservés. Restauration ancienne bloquée lorsqu'elle effacerait un nouveau document finalisé. Auto-mémorisation clients/catalogue intégrée atomiquement à la finalisation ; normalisation, conservation contacts, CRUD mémoire et tests validés. Protection complémentaire des champs définitifs et paiements à la restauration ; rejet modèles de partage invalides, paiements hors facture ou sur brouillon.
PDF multipage : défaut détecté (pied de page rattaché à la désignation, fragments séparés entre pages), import refusé initialement. Correction géométrie du propre PDF et pagination : 25 articles sur 4 pages, 25/25 désignations identiques, TTC 41 470 MAD, READY sans issue. Garde-fous financiers inchangés. Les PDF anciens sans marqueur de pied de page peuvent rester bloqués et corpus réel non certifié.
Chrome et WebKit 26.6 profil iPhone 13 : 35/35 empreintes cache, reload serveur arrêté, OCR PDF mixte, enregistrement et PDF valide, zéro requête serveur supplémentaire, zéro erreur JS. WebKit profil simulé ≠ iPhone physique ; aperçu natif PDF dans WebKit non certifié visuellement. Pas de partage réel.
Sécurité ciblée : npm audit --omit=dev, code 0, 0 vulnérabilité signalée sur dépendances npm production. Hors périmètre de cet audit : vendor récupéré. Versions relevées PDF.js 6.2.108 (correctif CVE-2026-16633, https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j), SheetJS 0.20.3 (au-delà des versions affectées CVE-2024-22363 et CVE-2023-30533, https://cdn.sheetjs.com/advisories/CVE-2024-22363 et https://cdn.sheetjs.com/advisories/CVE-2023-30533), DOMPurify 3.4.18, Tesseract 7.0.0, JSZip 3.10.2. Cela ne vaut pas audit exhaustif du vendor, licences, CSP ou supply chain.
UI : contrôle explicite de lecture/export V2 puis confirmation séparée de restauration, captures AFTER 390/430/768 sans débordement ; score subjectif 8/10 pour lisibilité. BEFORE spécifique aux mêmes viewports non réalisé, donc comparaison visuelle incomplète. Pas de changement esthétique majeur.
Limites : migration uniquement P0D vers source avec fixture issue de V2 et données ajoutées synthétiques, pas accès à base réelle ; mêmes origines exigées ; migration directe de toutes versions historiques non certifiée. Compatibilité iPhone réel, PDF aperçu mobile/partage natif, corpus réel, audit exhaustif dépendances vendored, obligations légales et conservation restent ouverts. Ne pas utiliser pour facturation réelle.
Next : R5 durcissement release (dépendances vendored, CSP/limites imports, fixtures adversariales, validation de migration et rollback en préproduction isolée), puis test iPhone physique et autorisation explicite de publication. Aucun déploiement Vercel, aucun push.
Preuves : reference/r4-certification, tests/browser-r4.mjs, tests/browser-r4-multipage.mjs, tests/r4-memory-security.test.mjs.
