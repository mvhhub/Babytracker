# Status
- Fase 1 klaar: schermen (Vandaag, Overzicht, Aanpassen) in `public/` met `localStorage` via `data.js`.
- GitHub Actions-workflow in `.github/workflows/deploy.yml` voor GitHub Pages.
- Fase 2 klaar: opslag vervangen door Firebase Auth + Firestore (`persistentLocalCache`) in `public/data.js`.
- Inlog-/uitlogscherm toegevoegd in `public/app.js` (alleen inloggen, geen registreren).
- `firestore.rules` aangemaakt voor beide ouder-UID's.
- Actie gebruiker: plak `firestore.rules` in Firebase Console → Firestore → Rules → Publiceren.
- Volgende: fase 3 (manifest, iconen, service worker, iPhone safe areas).
