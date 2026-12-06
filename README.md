# FACTEA — DB15 production

Production origin: https://facture-pwa.vercel.app. The code is reconstructed; the repository's unrelated initial main branch is not the release source. Release lineage: release/r9-history-safe. Live certified writer source: ce28bb3d80467efbdd2a2a91b1306b713f5cbf78. The release branch includes documentation and safety guards beyond the live commit; it is not a claim of a new deployment.

- Install: npm ci; checks: npm run typecheck; npm test. CI uses Node 22.16.0, Chromium and WebKit.
- Development only: npm run dev. Never use synthetic fixtures for real billing.
- Production writer build: VITE_FACTEA_ARCHIVE_ORIGIN=https://facture-pwa.vercel.app npm run build:archive-release. Compatible read-only rescue: same origin with npm run build:archive-rescue. Explicit authorization required for any deployment; automatic deployment disabled for release branch.
- DB15 migration is forward-only; preserve verified encrypted backups outside browser storage, never restore a DB13 writer after migration. See docs/DOCUMENT_LIFECYCLE_UNIFICATION.md for certified scope, release runbook and recovery deployment identifiers.
- Historical reconstruction context: docs/RECONSTRUCTION.md and docs/RECOVERY_HANDOVER.md. Use GitHub Actions for automated QA. Do not publish raw production data or backups.
