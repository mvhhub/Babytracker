# Specificatie
Uiterlijk en gedrag: volg `referentie/demo.html`. Bij verschil wint dit bestand. Voorbeelddata (`seed`) niet overnemen.

## Schermen (onderbalk: Vandaag, Overzicht, Aanpassen)
**Vandaag**: bovenaan altijd twee regels ("Laatste voeding: X geleden", "Laatste slaap: X geleden" of tijdens slaap "Slaapt nu: X"), 24-uursklok, dagtotaal ml.
- Voeding: tijd (standaard nu), ml met -25 -5 +5 +25, "Weet ik niet".
- Borstvoeding (timer): Links/Rechts start direct (`side` `L`/`R`, `start` = nu, `end` = null). Op Vandaag staan kant, lopende timer, Stop en wisselknop; andere kant stopt de eerste en start de nieuwe. Toont ook "Laatste borst: links/rechts, duurde X min".
- Start slaap / Wakker geworden. Slaap achteraf: begintijd + minuten.
- Dagknoppen: Opvang, Oppas, Ziek.
- Lijst van vandaag; regel verwijderen met "Ongedaan maken" (5 sec).
- Tik op een regel om tijd of hoeveelheid aan te passen (niet in de demo).

**Overzicht**: Tabel (standaard) en Grafiek, 7 dagen. Ritme-weergave uit de demo vervalt.

**Aanpassen**: licht/donker, borstvoeding aan/uit (standaard uit), luiers aan/uit (standaard uit), uitloggen.

## Rekenregels
- Een slaapje telt volledig bij de dag waarop het begon (tabel én grafiek). De klok toont alleen het deel van vandaag.
- Onbekende ml telt als 0 en toont "??". Borstvoeding telt niet mee in ml en toont "L 12 min" / "R 8 min".
- Tijd in de toekomst bij invoer = gisteren.
- Gemiddelden zonder vandaag, alleen over dagen met data.

## Data (Firestore)
- `events/{id}`: type `feed|sleep|diaper`, start, end (null = slaapt of borstvoeding loopt nog), ml (null = onbekend), side `L|R|bottle`, by (uid)
- `days/{jjjj-mm-dd}`: tags[]
- `settings/shared`: bo, lu (thema blijft per telefoon)

## Eisen
- Realtime gedeeld, werkt offline (persistentLocalCache).
- Er kan maar één slaap tegelijk lopen.
- Alleen inloggen, geen registreren. Security rules: alleen de twee uid's van de ouders.
