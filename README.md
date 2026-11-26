# FACTEA — reconstruction locale (DEV isolé)

**Prototype non destiné à la facturation réelle.** Les sources sont reconstruites, pas le dépôt original.

- Node 24, npm ci, npm test, npm run build, npm run dev.
- Parseur : node src/import/parser-safety-v3.test.mjs.
- Les scripts browser-* sont des preuves reproductibles sur le ThinkPad et utilisent les chemins locaux de Playwright et des fixtures.
- Reprise : docs/RECONSTRUCTION.md et docs/RECOVERY_HANDOVER.md.
- Aucun déploiement autorisé par ce jalon.
