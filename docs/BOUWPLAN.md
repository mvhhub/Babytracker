# Bouwplan: één fase per gesprek

## Fase 1: schermen
> Lees docs/SPEC.md en referentie/demo.html. Voer fase 1 uit: bouw de schermen in public/ met opslag in localStorage via data.js. Maak een GitHub Actions-workflow die public/ op GitHub Pages zet. Commit, push en geef me de link.

Test: voeding, slaap starten en stoppen, achteraf invullen, aanpassen, verwijderen, tabel, grafiek.

## Fase 2: samen delen
Eerst zelf, op console.firebase.google.com (gratis Spark-plan):
1. Nieuw project, Analytics uit.
2. Authentication: E-mail/wachtwoord aan, voeg jezelf en je vrouw toe. Voeg bij Settings, Authorized domains `JOUWNAAM.github.io` toe.
3. Firestore: database in europe-west4, productiemodus.
4. Projectinstellingen: voeg een web-app toe en kopieer `firebaseConfig`.

> Lees docs/STATUS.md, datamodel en eisen in docs/SPEC.md en public/data.js. Voer fase 2 uit: vervang de opslag door Firebase met inloggen en offline cache, en schrijf firestore.rules. Vraag me om firebaseConfig en de twee uid's. Commit en push, en geef me de rules om zelf in de Firebase-console te plakken.

Test: gewoon venster en incognito, elk met een ander account. Invoer verschijnt in beide.

## Fase 3: installeerbaar
> Lees docs/STATUS.md. Voer fase 3 uit: manifest, iconen, service worker (offline, nieuwe versie vanzelf) en iPhone safe areas. Commit en push.

Test: installeren op beide telefoons; openen in vliegtuigstand; om de beurt iets invoeren.

## Later
Export naar CSV, kolven, gewicht, medicijnen.
