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


Source integration R1: parser v3 intégrée à la reconstruction et validée 31/31 unitaires, 9/9 fichiers, scan mixte et roundtrip PDF riche simple. Source SW et corpus réel/iOS non certifiés. Voir docs/RECONSTRUCTION.md.
