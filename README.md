# Creolingo Pirata — v2

PWA offline-first per giocare a **Creolingo / Gibberers** con un solo telefono, carta e penna.

## Novità di questa versione (v2)
1. **Annulla partita con conferma:** pulsante `✕` nella barra superiore e pulsante dedicato in fondo alle schermate di gioco, con finestra di conferma (`Continua a giocare` / `Conferma e annulla`).
2. **Verifica gettoni (Segnalini Spiegazione):** in base al regolamento ufficiale, ogni round ricarica la quota della Generazione (`+5` in Gen 1, `+4` in Gen 2, `+3` in Gen 3, `+2` in Gen 4, `+1` in Gen 5, fino a max 5 sul tabellone). Quindi nel Round 2 di Gen 1 si torna sempre a 5/5. È stato aggiunto un riepilogo trasparente di ricarica + un selettore in avvio partita per scegliere **Ufficiale**, **Conservativa** (ricarica solo al cambio generazione) o **Riserva unica** (senza ricarica).
3. **5 Tavole Rupestri realistiche:** sostituite le icone SVG con 5 dipinti rupestri (`assets/tavole/tavola-1.jpg` … `tavola-5.jpg`, con fallback `.png`), ingrandibili e con **cerchio puntatore** al tocco affinché il Mentore indichi un solo elemento.
4. **Fine partita estesa:** precaricamento di tutti i termini indovinati (e opzione per includere le parole fallite + le 18 di Gen 0), form per aggiungere **altri termini creati** (Supporto, Ispirazione, Extra, ecc.), sezione **Note & Giocatori**, salvataggio in Archivio JSON ed esportazione CSV del dizionario.
5. **Generazione 0 bloccata a 18 parole:** esattamente le **4 obbligatorie** (`Sì`, `No`, `Io`, `Sapere / Capire`) + **14 aggiuntive** (massimo assoluto: **18**, non di più).
6. **Tessere Indice esplicite nella sezione Supporto:** elencate tutte le lettere da scrivere su ogni tessera (es. `H - I - L` e `U - V - Z` nella variante italiana, oppure `E - F - G`, `H - I - J`, `W - X - Y - Z` nella variante uniforme A–Z).

## Dove mettere le 5 immagini rupestri
Salva le 5 immagini generate nella cartella `assets/tavole/` rinominandole esattamente:
- `assets/tavole/tavola-1.jpg` (o `.png`) — Tavola I: Segni & Presenza
- `assets/tavole/tavola-2.jpg` (o `.png`) — Tavola II: Elementi & Natura
- `assets/tavole/tavola-3.jpg` (o `.png`) — Tavola III: Esseri & Dimensioni
- `assets/tavole/tavola-4.jpg` (o `.png`) — Tavola IV: Azioni & Strumenti
- `assets/tavole/tavola-5.jpg` (o `.png`) — Tavola V: Tempo & Opposti

Il Service Worker (`creolingo-pirata-v2`) metterà automaticamente in cache le immagini per l'uso offline appena saranno presenti nella cartella.
