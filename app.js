/* Creolingo Pirata — Logica Applicazione v5 (offline-first, no external deps) */
(function () {
  "use strict";

  const STORAGE_KEYS = {
    theme: "creolingo_pirata_theme_v1",
    game: "creolingo_pirata_active_game_v1",
    undo: "creolingo_pirata_undo_v1",
    archive: "creolingo_pirata_archive_v1",
    setupChecks: "creolingo_pirata_setup_checks_v1",
    indexVariant: "creolingo_pirata_index_variant_v1"
  };

  const MAX_ENLIGHTEN = 5;
  const MAX_UNDO = 20;
  const GEN0_MANDATORY = window.GEN0_MANDATORY || ["Sì", "No", "Io", "Sapere / Capire"];
  const GEN0_MAX_EXTRAS = window.GEN0_MAX_EXTRAS || 14;
  const GEN0_TOTAL_WORDS = GEN0_MANDATORY.length + GEN0_MAX_EXTRAS; // 18

  const INDEX_VARIANTS = {
    it: {
      label: "Equilibrata (IT — 21 lettere)",
      note: "Alfabeto italiano: per eventuali parole straniere inserisci J e K in «H - I - L», e W, X, Y in «U - V - Z».",
      tiles: [
        "A - B",
        "C",
        "D - E",
        "F - G",
        "H - I - L",
        "M - N",
        "O - P",
        "Q - R",
        "S - T",
        "U - V - Z"
      ]
    },
    std: {
      label: "Uniforme (A–Z — 26 lettere)",
      note: "Suddivisione completa delle 26 lettere latine sulle 10 tessere indice fisiche.",
      tiles: [
        "A - B",
        "C - D",
        "E - F - G",
        "H - I - J",
        "K - L - M",
        "N - O",
        "P - Q - R",
        "S - T",
        "U - V",
        "W - X - Y - Z"
      ]
    }
  };

  const SETUP_CHECKLIST = [
    { id: "tiles", text: "Prepara 10 tessere indice di carta e scrivi su ciascuna le lettere indicate qui sopra." },
    { id: "slips", text: "Prepara foglietti Parola bianchi e una penna/matita per ogni giocatore." },
    { id: "gen0", text: "In Generazione 0 create su carta 18 parole base: le 4 obbligatorie (Sì, No, Io, Sapere / Capire) + altre 14." },
    { id: "pron", text: "Controlla le 3 regole di pronuncia: stile sonoro coerente, nessun duplicato, non simile al significato italiano." },
    { id: "gest", text: "Ricorda: i gesti sono ammessi solo in Gen 1 e Gen 2. Dalla Gen 3 in poi sono vietati." },
    { id: "oldlang", text: "Durante la fase di Spiegazione è vietato parlare in italiano (tranne quando si spende 1 segnalino per rispondere)." }
  ];

  const ORIGIN_LABELS = {
    gen0: "Base (Gen 0)",
    guessed: "Indovinata",
    failed: "Non indovinata",
    created: "Creata",
    support: "Parola di Supporto",
    inspiration: "Ispirazione",
    extra: "Extra (segnalini)",
    other: "Altro"
  };

  const TOKEN_RULE_LABELS = {
    official: "Ufficiale (+5/+4/+3/+2/+1, max 5)",
    per_gen: "Solo al cambio generazione",
    pool_once: "Senza ricarica (solo 5 per partita)"
  };

  // ---------- Storage helpers ----------
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }
  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      showToast("Spazio locale pieno o non disponibile");
    }
  }
  function uid() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function emptyTokens() {
    return {
      active: { Q: 0, C: 0, M: 0, S: 0, W: 0 },
      used: { Q: 0, C: 0, M: 0, S: 0, W: 0 }
    };
  }
  function buildRoundSchedule(mode) {
    const plan = mode === "expert"
      ? [[1, 4], [2, 5], [3, 3], [4, 2], [5, 1]]
      : [[1, 4], [2, 2], [3, 1]];
    const slots = [];
    plan.forEach(([gen, count]) => {
      for (let i = 0; i < count; i++) {
        slots.push({
          gen,
          roundInGen: i + 1,
          totalInGen: count,
          refill: window.GEN_META[gen].refill
        });
      }
    });
    return slots;
  }
  function buildShuffledDecks() {
    const decks = {};
    ["1", "2", "3", "4", "5"].forEach((g) => {
      decks[g] = shuffle((window.KNOWLEDGE_DECKS[g] || []).map((c) => c.id));
    });
    return decks;
  }
  function findCardById(id) {
    for (const g of ["1", "2", "3", "4", "5"]) {
      const found = (window.KNOWLEDGE_DECKS[g] || []).find((c) => c.id === id);
      if (found) return found;
    }
    return null;
  }

  // ---------- App state ----------
  let ui = {
    tab: "play",
    theme: localStorage.getItem(STORAGE_KEYS.theme) || "dark",
    setupMode: "base",
    setupTokenRule: "official",
    setupCivName: "",
    indexVariant: localStorage.getItem(STORAGE_KEYS.indexVariant) || "it",
    setupChecks: loadJSON(STORAGE_KEYS.setupChecks, {}),
    secretHeld: false,
    selectedWordIdx: null,
    archiveOpenId: null,
    endDraftPron: "",
    endDraftMean: ""
  };

  let game = migrateGame(loadJSON(STORAGE_KEYS.game, null));
  let undoStack = loadJSON(STORAGE_KEYS.undo, []);
  let archive = loadJSON(STORAGE_KEYS.archive, []);
  let toastTimer = null;
  let resetHoldReveal = null;

  function migrateGame(g) {
    if (!g) return null;
    if (!g.tokenRule) g.tokenRule = "official";
    if (!g.tokens) g.tokens = emptyTokens();
    if (typeof g.enlightenUnused !== "number") g.enlightenUnused = 0;
    if (typeof g.enlightenUsedThisRound !== "number") g.enlightenUsedThisRound = 0;
    if (!g.history) g.history = [];
    if (!g.customWords) g.customWords = [];
    if (!g.gen0) {
      g.gen0 = {
        mandatory: GEN0_MANDATORY.map((m) => ({ meaning: m, pronunciation: "", done: false })),
        extras: [],
        ritualDone: false
      };
    } else {
      if (!Array.isArray(g.gen0.mandatory) || g.gen0.mandatory.length !== GEN0_MANDATORY.length) {
        g.gen0.mandatory = GEN0_MANDATORY.map((m) => ({ meaning: m, pronunciation: "", done: false }));
      }
      if (!Array.isArray(g.gen0.extras)) g.gen0.extras = [];
    }
    if (typeof g.playersText !== "string") g.playersText = "";
    if (typeof g.notesText !== "string") g.notesText = "";
    if (typeof g.endgameSaved !== "boolean") g.endgameSaved = false;
    if (!g.wordPronunciations) g.wordPronunciations = {};
    if (!g.includedFailedRounds) g.includedFailedRounds = {};
    return g;
  }

  function persistGame() {
    if (game) saveJSON(STORAGE_KEYS.game, game);
    else localStorage.removeItem(STORAGE_KEYS.game);
  }
  function pushUndo() {
    if (!game) return;
    undoStack.push(JSON.parse(JSON.stringify(game)));
    if (undoStack.length > MAX_UNDO) undoStack = undoStack.slice(-MAX_UNDO);
    saveJSON(STORAGE_KEYS.undo, undoStack);
  }
  function popUndo() {
    if (!undoStack.length) {
      showToast("Nessuna azione da annullare");
      return;
    }
    game = migrateGame(undoStack.pop());
    saveJSON(STORAGE_KEYS.undo, undoStack);
    persistGame();
    ui.secretHeld = false;
    render();
    showToast("Ultima azione annullata");
  }
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }
  function applyThemeAndGen() {
    document.documentElement.setAttribute("data-theme", ui.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", ui.theme === "light" ? "#f4efe6" : "#141210");
    let gen = 0;
    if (game && game.phase !== "gen0" && game.phase !== "endgame") {
      const slot = game.schedule[game.roundIndex];
      if (slot) gen = slot.gen;
    } else if (game && game.phase === "endgame") {
      gen = game.mode === "expert" ? 5 : 3;
    }
    document.documentElement.setAttribute("data-gen", String(gen));
    const themeBtn = document.getElementById("btn-theme");
    if (themeBtn) themeBtn.textContent = ui.theme === "light" ? "☾" : "☀";
  }

  // ---------- Game creation & cancellation ----------
  function startNewGame() {
    const mode = ui.setupMode === "expert" ? "expert" : "base";
    game = {
      id: uid(),
      createdAt: new Date().toISOString(),
      civName: ui.setupCivName.trim(),
      mode,
      tokenRule: ui.setupTokenRule || "official",
      phase: "gen0",
      schedule: buildRoundSchedule(mode),
      decks: buildShuffledDecks(),
      roundIndex: 0,
      round: null,
      tokens: emptyTokens(),
      enlightenUnused: ui.setupTokenRule === "pool_once" ? MAX_ENLIGHTEN : 0,
      enlightenUsedThisRound: 0,
      lastRefillInfo: null,
      lastGenLoaded: null,
      redrawUsed: false,
      history: [],
      gen0: {
        mandatory: GEN0_MANDATORY.map((m) => ({ meaning: m, pronunciation: "", done: false })),
        extras: [],
        ritualDone: false
      },
      wordPronunciations: {},
      includedFailedRounds: {},
      customWords: [],
      playersText: "",
      notesText: "",
      endgameSaved: false
    };
    undoStack = [];
    saveJSON(STORAGE_KEYS.undo, undoStack);
    persistGame();
    ui.tab = "play";
    ui.secretHeld = false;
    ui.selectedWordIdx = null;
    ui.endDraftPron = "";
    ui.endDraftMean = "";
    render();
    showToast("Nuova partita avviata!");
  }

  function openCancelGameModal() {
    if (!game) return;
    openModal(`
      <div class="stack">
        <h3>Annullare la partita in corso?</h3>
        <p class="muted" style="margin:0;">
          Tutti i progressi correnti${game.civName ? ` di <strong>${escapeHtml(game.civName)}</strong>` : ""} non ancora salvati nell'Archivio andranno persi e tornerai alla schermata principale per iniziare una nuova partita.
        </p>
        <div class="callout warn">
          Questa operazione non può essere annullata con il tasto ↶.
        </div>
        <div class="grid-2" style="margin-top:4px;">
          <button id="modal-keep-game" class="btn" type="button">Continua a giocare</button>
          <button id="modal-confirm-cancel" class="btn danger" type="button">Conferma e annulla</button>
        </div>
      </div>
    `);
    document.getElementById("modal-keep-game").onclick = closeModal;
    document.getElementById("modal-confirm-cancel").onclick = () => {
      game = null;
      undoStack = [];
      saveJSON(STORAGE_KEYS.undo, undoStack);
      persistGame();
      ui.tab = "play";
        ui.secretHeld = false;
      ui.selectedWordIdx = null;
      ui.endDraftPron = "";
      ui.endDraftMean = "";
      closeModal();
      render();
      showToast("Partita annullata. Pronto per una nuova sfida!");
    };
  }

  // ---------- Round flow & token logic ----------
  function currentSlot() {
    if (!game) return null;
    return game.schedule[game.roundIndex] || null;
  }
  function totalRounds() {
    return game ? game.schedule.length : 0;
  }

  function computeRoundRefill(slot) {
    const before = Math.max(0, Math.min(MAX_ENLIGHTEN, game.enlightenUnused || 0));
    const rule = game.tokenRule || "official";
    let added = 0;
    let targetAfter = before;
    let explanation = "";

    if (rule === "official") {
      targetAfter = Math.min(MAX_ENLIGHTEN, before + slot.refill);
      added = targetAfter - before;
      explanation = `Regola ufficiale (Gen ${slot.gen}: +${slot.refill}, max ${MAX_ENLIGHTEN})`;
    } else if (rule === "per_gen") {
      if (game.lastGenLoaded !== slot.gen) {
        targetAfter = Math.min(MAX_ENLIGHTEN, before + slot.refill);
        added = targetAfter - before;
        explanation = `Nuova generazione (Gen ${slot.gen}): ricarica +${slot.refill} (max ${MAX_ENLIGHTEN})`;
      } else {
        targetAfter = before;
        added = 0;
        explanation = `Stessa generazione (Gen ${slot.gen}): nessuna ricarica extra`;
      }
    } else {
      // pool_once
      targetAfter = before;
      added = 0;
      explanation = "Riserva unica senza ricarica automatica";
    }

    return { before, added, after: targetAfter, gen: slot.gen, refillNominal: slot.refill, rule, explanation };
  }

  function startPreparePhase() {
    if (!game) return;
    const slot = currentSlot();
    if (!slot) return;
    const deck = game.decks[String(slot.gen)] || [];
    if (!deck.length) {
      game.decks[String(slot.gen)] = shuffle((window.KNOWLEDGE_DECKS[String(slot.gen)] || []).map((c) => c.id));
    }
    const cardId = game.decks[String(slot.gen)].shift();
    pushUndo();
    game.round = {
      roundNumber: game.roundIndex + 1,
      gen: slot.gen,
      cardId,
      selectedIdx: null,
      chosenWord: null,
      pronunciation: "",
      supportWord: "",
      supportMeaning: "",
      hintsUsed: { ancestor: false, telepathy: false, inspiration: false },
      wrongGuesses: 0,
      outcome: null
    };
    game.phase = "prepare";
    ui.secretHeld = false;
    ui.selectedWordIdx = null;
    persistGame();
    render();
  }

  function expertRedraw() {
    if (!game || game.mode !== "expert" || game.redrawUsed || !game.round) return;
    const slot = currentSlot();
    const deck = game.decks[String(slot.gen)];
    if (!deck || !deck.length) {
      showToast("Nessun'altra carta disponibile nel mazzo");
      return;
    }
    pushUndo();
    const oldId = game.round.cardId;
    const newId = deck.shift();
    deck.push(oldId);
    game.round.cardId = newId;
    game.redrawUsed = true;
    ui.selectedWordIdx = null;
    ui.secretHeld = false;
    persistGame();
    render();
    showToast("Ripesca usata (non più disponibile)");
  }

  function confirmSelectedWord() {
    if (!game || game.phase !== "prepare" || !game.round) return;
    const card = findCardById(game.round.cardId);
    if (!card) return;
    const idx = ui.selectedWordIdx;
    if (idx == null || !card.items[idx]) {
      showToast("Scegli prima 1 delle 5 Conoscenze");
      return;
    }
    const slot = currentSlot();
    pushUndo();
    const refillInfo = computeRoundRefill(slot);
    game.enlightenUnused = refillInfo.after;
    game.enlightenUsedThisRound = 0;
    game.lastRefillInfo = refillInfo;
    game.lastGenLoaded = slot.gen;

    game.round.selectedIdx = idx;
    game.round.chosenWord = card.items[idx];
    game.round.pronunciation = "";
    game.phase = "enlighten";
    ui.secretHeld = false;
    persistGame();
    render();
  }

  function spendEnlightenTokens(cost) {
    if (!game) return false;
    if (game.enlightenUnused < cost) return false;
    game.enlightenUnused = Math.max(0, game.enlightenUnused - cost);
    game.enlightenUsedThisRound = Math.min(MAX_ENLIGHTEN, game.enlightenUsedThisRound + cost);
    return true;
  }

  function adjustEnlightenManual(delta) {
    if (!game) return;
    pushUndo();
    const next = Math.max(0, Math.min(MAX_ENLIGHTEN, game.enlightenUnused + delta));
    game.enlightenUnused = next;
    persistGame();
    render();
  }

  function wrongGuess() {
    if (!game || game.phase !== "enlighten" || !game.round) return;
    if (game.enlightenUnused < 1) {
      showToast("Nessun segnalino rimasto sul tabellone");
      return;
    }
    pushUndo();
    spendEnlightenTokens(1);
    game.round.wrongGuesses = (game.round.wrongGuesses || 0) + 1;
    persistGame();
    render();
    if (game.enlightenUnused === 0) {
      showToast("Segnalini esauriti: chiudi il round come Fallimento");
    } else {
      showToast(`Risposta errata · Restano ${game.enlightenUnused} segnalini`);
    }
  }

  function hintCost(hintKey) {
    if (game && game.mode === "expert") {
      return { ancestor: 1, telepathy: 2, inspiration: 3 }[hintKey];
    }
    return 1;
  }

  function useHint(hintKey) {
    if (!game || game.phase !== "enlighten" || !game.round) return;
    if (game.round.hintsUsed[hintKey]) {
      showToast("Questo aiuto è già stato usato in questo round");
      return;
    }
    const cost = hintCost(hintKey);
    if (game.enlightenUnused < cost) {
      showToast(`Servono ${cost} segnalini inutilizzati (ne hai ${game.enlightenUnused})`);
      return;
    }
    pushUndo();
    spendEnlightenTokens(cost);
    game.round.hintsUsed[hintKey] = true;
    persistGame();
    render();

    if (hintKey === "ancestor") {
      openAncestorPicker();
    } else if (hintKey === "telepathy") {
      showToast("Telepatia attivata: il Mentore scrive il significato della Parola di Supporto");
    } else if (hintKey === "inspiration") {
      showToast(game.mode === "expert"
        ? "Ispirazione attivata: create subito 1 nuova parola nel dizionario"
        : "Ispirazione attivata: il Mentore indica una lettera nel dizionario");
    }
  }

  function finishRound(outcome) {
    if (!game || game.phase !== "enlighten" || !game.round) return;
    pushUndo();
    if (outcome === "success") {
      if (game.enlightenUnused >= 1) spendEnlightenTokens(1);
      (game.round.chosenWord.tokens || []).forEach((k) => {
        game.tokens.active[k] = (game.tokens.active[k] || 0) + 1;
      });
    } else {
      // Fallimento: se restano segnalini perché il gruppo si è arreso, li lasciamo come sono
      // ma memorizziamo lo stato reale per il round successivo.
    }
    game.round.outcome = outcome;
    game.history.push({
      roundNumber: game.round.roundNumber,
      gen: game.round.gen,
      cardId: game.round.cardId,
      word: game.round.chosenWord.text,
      tokens: (game.round.chosenWord.tokens || []).slice(),
      pronunciation: game.round.pronunciation || "",
      supportWord: game.round.supportWord || "",
      wrongGuesses: game.round.wrongGuesses || 0,
      hintsUsed: Object.assign({}, game.round.hintsUsed),
      outcome
    });
    if (game.round.pronunciation) {
      game.wordPronunciations[game.round.roundNumber] = game.round.pronunciation;
    }
    game.phase = "apply";
    ui.secretHeld = false;
    persistGame();
    render();
  }

  function adjustDevToken(bucket, key, delta) {
    if (!game) return;
    pushUndo();
    const cur = game.tokens[bucket][key] || 0;
    game.tokens[bucket][key] = Math.max(0, cur + delta);
    persistGame();
    render();
  }

  function spendExtraWord(type) {
    if (!game) return;
    if (type === "W") {
      if ((game.tokens.active.W || 0) < 1) {
        showToast("Serve 1 segnalino Meraviglia attivo");
        return;
      }
      pushUndo();
      game.tokens.active.W -= 1;
      game.tokens.used.W = (game.tokens.used.W || 0) + 1;
      persistGame();
      render();
      showToast("Segnalino ★ girato su 'usato': aggiungi 1 parola extra su carta!");
      return;
    }
    if ((game.tokens.active[type] || 0) < 2) {
      showToast(`Servono 2 segnalini ${window.TOKEN_META[type].label} attivi`);
      return;
    }
    pushUndo();
    game.tokens.active[type] -= 2;
    game.tokens.used[type] = (game.tokens.used[type] || 0) + 2;
    persistGame();
    render();
    showToast(`2 ${window.TOKEN_META[type].label} girati su 'usati': aggiungi 1 parola extra su carta!`);
  }

  function advanceFromApply() {
    if (!game || game.phase !== "apply") return;
    pushUndo();
    game.enlightenUsedThisRound = 0;
    const nextIdx = game.roundIndex + 1;
    if (nextIdx >= totalRounds()) {
      game.round = null;
      game.phase = "endgame";
    } else {
      game.roundIndex = nextIdx;
      game.round = null;
      game.phase = "handoff";
    }
    ui.secretHeld = false;
    ui.selectedWordIdx = null;
    persistGame();
    render();
  }

  // ---------- Expert scoring ----------
  function computeExpertScore(tokensObj) {
    const tot = { Q: 0, C: 0, M: 0, S: 0, W: 0 };
    ["Q", "C", "M", "S", "W"].forEach((k) => {
      tot[k] = (tokensObj.active[k] || 0) + (tokensObj.used[k] || 0);
    });
    const basePoints = tot.Q + tot.C + tot.M + tot.S + tot.W * 3;
    // Calcolo set completi (Q,C,M,S) con W come jolly
    const baseCounts = [tot.Q, tot.C, tot.M, tot.S];
    let wondersLeft = tot.W;
    let sets = 0;
    // Massimizza i set usando le Meraviglie per colmare i buchi più bassi
    while (true) {
      let needed = 0;
      for (let i = 0; i < 4; i++) {
        if (baseCounts[i] <= 0) needed++;
      }
      if (needed <= wondersLeft) {
        for (let i = 0; i < 4; i++) {
          if (baseCounts[i] > 0) baseCounts[i]--;
          else wondersLeft--;
        }
        sets++;
      } else {
        break;
      }
    }
    const setBonus = sets * 4;
    const total = basePoints + setBonus;
    let level = 0;
    let desc = "Potenziale fino al livello della civiltà terrestre.";
    if (total >= 67) {
      level = 3;
      desc = "In grado di catturare l'energia dell'intera galassia.";
    } else if (total >= 35) {
      level = 2;
      desc = "In grado di consumare l'energia di una stella.";
    } else if (total >= 24) {
      level = 1;
      desc = "In grado di sfruttare l'energia del pianeta.";
    }
    return { tot, basePoints, sets, setBonus, total, level, desc };
  }

  // ---------- Dictionary collection helper ----------
  function countTotalSavedTerms(g) {
    const guessedCount = (g.history || []).filter((h) => h.outcome === "success").length;
    const failedIncludedCount = (g.history || []).filter(
      (h) => h.outcome !== "success" && g.includedFailedRounds?.[h.roundNumber]
    ).length;
    const gen0MandCount = (g.gen0?.mandatory || []).length;
    const gen0ExtCount = (g.gen0?.extras || []).filter(
      (e) => (e.meaning || "").trim() || (e.pronunciation || "").trim()
    ).length;
    const customCount = (g.customWords || []).filter(
      (cw) => (cw.meaning || "").trim() || (cw.pronunciation || "").trim()
    ).length;
    const hasPending = ((ui.endDraftPron || "").trim() || (ui.endDraftMean || "").trim()) ? 1 : 0;
    return gen0MandCount + gen0ExtCount + guessedCount + failedIncludedCount + customCount + hasPending;
  }

  function syncEndgameCounter() {
    if (!game || game.phase !== "endgame") return;
    const el = document.getElementById("end-total-terms");
    if (el) el.textContent = String(countTotalSavedTerms(game));
  }

  function commitPendingCustomWord() {
    if (!game || game.phase !== "endgame") return false;
    const pEl = document.getElementById("end-custom-pron");
    const mEl = document.getElementById("end-custom-mean");
    const p = ((pEl ? pEl.value : ui.endDraftPron) || "").trim();
    const m = ((mEl ? mEl.value : ui.endDraftMean) || "").trim();
    if (!p && !m) return false;
    game.customWords.push({ pronunciation: p, meaning: m, origin: "created", gen: null });
    ui.endDraftPron = "";
    ui.endDraftMean = "";
    persistGame();
    return true;
  }

  function buildDictionarySnapshot(g) {
    const entries = [];
    // 1. 4 parole obbligatorie di Generazione 0 (più eventuali extra da partite v3)
    (g.gen0?.mandatory || []).forEach((m) => {
      entries.push({
        pronunciation: (m.pronunciation || "").trim(),
        meaning: m.meaning,
        origin: "gen0",
        gen: 0
      });
    });
    (g.gen0?.extras || []).forEach((ex) => {
      if ((ex.meaning || "").trim() || (ex.pronunciation || "").trim()) {
        entries.push({
          pronunciation: (ex.pronunciation || "").trim(),
          meaning: (ex.meaning || "").trim(),
          origin: "gen0",
          gen: 0
        });
      }
    });
    // 2. Termini indovinati (automatici) e falliti inclusi dall'utente
    (g.history || []).forEach((h) => {
      const pron = (g.wordPronunciations?.[h.roundNumber] ?? h.pronunciation ?? "").trim();
      if (h.outcome === "success") {
        entries.push({
          pronunciation: pron,
          meaning: h.word,
          origin: "guessed",
          gen: h.gen,
          tokens: (h.tokens || []).slice()
        });
      } else if (g.includedFailedRounds?.[h.roundNumber]) {
        entries.push({
          pronunciation: pron,
          meaning: h.word,
          origin: "failed",
          gen: h.gen,
          tokens: (h.tokens || []).slice()
        });
      }
    });
    // 3. Tutte le parole create aggiunte nella schermata finale
    (g.customWords || []).forEach((cw) => {
      if ((cw.meaning || "").trim() || (cw.pronunciation || "").trim()) {
        entries.push({
          pronunciation: (cw.pronunciation || "").trim(),
          meaning: (cw.meaning || "").trim(),
          origin: cw.origin || "created",
          gen: cw.gen != null ? cw.gen : null
        });
      }
    });
    return entries;
  }

  function saveCurrentGameToArchive() {
    if (!game) return;
    commitPendingCustomWord();
    const isExpert = game.mode === "expert";
    const score = isExpert ? computeExpertScore(game.tokens) : null;
    const lastHist = game.history[game.history.length - 1];
    const baseOutcome = !isExpert ? (lastHist?.outcome === "success" ? "victory" : "defeat") : "completed";
    const dictionary = buildDictionarySnapshot(game);

    const record = {
      id: game.id,
      date: new Date().toISOString(),
      civName: (game.civName || "Civiltà senza nome").trim(),
      mode: game.mode,
      tokenRule: game.tokenRule || "official",
      outcome: baseOutcome,
      score: score ? score.total : null,
      level: score ? score.level : null,
      tokens: JSON.parse(JSON.stringify(game.tokens)),
      players: (game.playersText || "").trim(),
      notes: (game.notesText || "").trim(),
      dictionary,
      history: JSON.parse(JSON.stringify(game.history))
    };

    const existingIdx = archive.findIndex((a) => a.id === record.id);
    if (existingIdx >= 0) archive[existingIdx] = record;
    else archive.unshift(record);
    saveJSON(STORAGE_KEYS.archive, archive);
    game.endgameSaved = true;
    persistGame();
    render();
    showToast(`Salvato in Archivio (${dictionary.length} termini)!`);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 100);
  }

  function exportDictionaryCSV(civName, entries, players, notes) {
    const lines = [
      ["Civiltà", civName || ""],
      ["Giocatori", players || ""],
      ["Note", (notes || "").replace(/\r?\n/g, " ")],
      [],
      ["Nuova Lingua (Pronuncia)", "Vecchia Lingua (IT)", "Origine", "Generazione"]
    ];
    entries.forEach((e) => {
      lines.push([
        e.pronunciation || "",
        e.meaning || "",
        ORIGIN_LABELS[e.origin] || e.origin || "",
        e.gen != null ? `Gen ${e.gen}` : ""
      ]);
    });
    const csv = lines
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const safeName = (civName || "creolingo").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    downloadFile(`dizionario-${safeName}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
  }

  // ---------- Modal & Cave Painting Zoom ----------
  function openModal(html) {
    const bd = document.getElementById("modal-backdrop");
    const panel = document.getElementById("modal-panel");
    panel.innerHTML = html;
    bd.hidden = false;
  }
  function closeModal() {
    document.getElementById("modal-backdrop").hidden = true;
  }

  window.__creolingoImgFallback = function (imgEl, altSrc, filenameHint) {
    if (altSrc && !imgEl.dataset.triedAlt) {
      imgEl.dataset.triedAlt = "1";
      imgEl.src = altSrc;
      return;
    }
    const parent = imgEl.parentElement;
    if (!parent) return;
    parent.innerHTML = `
      <div class="tavola-missing">
        <strong style="color:var(--text);">Immagine non trovata</strong>
        <span>Copia il dipinto rupestre in<br/><code>${escapeHtml(filenameHint)}</code></span>
        <span class="small">Supportati .jpg e .png nella cartella assets/tavole/</span>
      </div>
    `;
  };

  function openTavolaZoom(tavolaId, isAncestorMode) {
    const card = (window.GEN0_CARDS || []).find((c) => c.id === tavolaId);
    if (!card) return;

    openModal(`
      <div class="stack">
        <div class="row between">
          <div>
            <h3 style="margin:0;">${escapeHtml(card.title)} — ${escapeHtml(card.subtitle)}</h3>
            <small class="muted">Il Mentore indica <strong>un solo elemento</strong> nell'immagine (tocca per segnare un punto).</small>
          </div>
          <button id="modal-close-btn" class="icon-btn" type="button" aria-label="Chiudi">✕</button>
        </div>

        <div class="row between">
          <div class="row">
            <button id="zoom-out" class="btn sm" type="button">1×</button>
            <button id="zoom-mid" class="btn sm" type="button">1.6×</button>
            <button id="zoom-in" class="btn sm" type="button">2.2×</button>
            <button id="clear-ring" class="btn sm ghost" type="button">Rimuovi segno</button>
          </div>
          ${isAncestorMode ? `<span class="badge gen">Aiuto Antenato</span>` : ""}
        </div>

        <div class="zoom-stage">
          <div id="zoom-inner" class="zoom-inner">
            <img src="${escapeHtml(card.image)}"
                 alt="${escapeHtml(card.alt)}"
                 onerror="window.__creolingoImgFallback(this, '${escapeHtml(card.altImage)}', '${escapeHtml(card.image)}')" />
            <div id="pointer-ring" class="pointer-ring" hidden></div>
          </div>
        </div>

        <details>
          <summary>Elementi presenti nella tavola (solo riferimento)</summary>
          <ul class="small muted" style="margin:6px 0 0; padding-left:18px;">
            ${(card.elements || []).map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
          </ul>
        </details>

        <button id="modal-done-btn" class="btn primary block" type="button">Chiudi tavola</button>
      </div>
    `);

    const inner = document.getElementById("zoom-inner");
    const ring = document.getElementById("pointer-ring");
    const setScale = (s) => {
      inner.style.width = `${s * 100}%`;
    };
    document.getElementById("zoom-out").onclick = () => setScale(1);
    document.getElementById("zoom-mid").onclick = () => setScale(1.6);
    document.getElementById("zoom-in").onclick = () => setScale(2.2);
    document.getElementById("clear-ring").onclick = () => { ring.hidden = true; };
    document.getElementById("modal-close-btn").onclick = closeModal;
    document.getElementById("modal-done-btn").onclick = closeModal;

    inner.addEventListener("click", (ev) => {
      if (ev.target.tagName !== "IMG") return;
      const rect = inner.getBoundingClientRect();
      const xPct = ((ev.clientX - rect.left) / rect.width) * 100;
      const yPct = ((ev.clientY - rect.top) / rect.height) * 100;
      ring.style.left = `${xPct}%`;
      ring.style.top = `${yPct}%`;
      ring.hidden = false;
    });
  }

  function openAncestorPicker() {
    openModal(`
      <div class="stack">
        <div class="row between">
          <div>
            <h3 style="margin:0;">Aiuto Antenato — Scegli una tavola</h3>
            <small class="muted">Il Mentore apre una tavola e indica <strong>un solo elemento</strong> nel dipinto.</small>
          </div>
          <button id="modal-close-anc" class="icon-btn" type="button">✕</button>
        </div>
        <div class="grid-2">
          ${(window.GEN0_CARDS || []).map((c) => `
            <button type="button" class="tavola-card" data-pick-tavola="${escapeHtml(c.id)}" style="padding:0; text-align:left; cursor:pointer; color:inherit;">
              <div class="tavola-img-wrap" style="aspect-ratio:4/3;">
                <img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.alt)}"
                     onerror="window.__creolingoImgFallback(this, '${escapeHtml(c.altImage)}', '${escapeHtml(c.image)}')" />
              </div>
              <div class="tavola-meta">
                <strong>${escapeHtml(c.title)}</strong>
                <small>${escapeHtml(c.subtitle)}</small>
              </div>
            </button>
          `).join("")}
        </div>
      </div>
    `);
    document.getElementById("modal-close-anc").onclick = closeModal;
    document.querySelectorAll("[data-pick-tavola]").forEach((btn) => {
      btn.onclick = () => openTavolaZoom(btn.dataset.pickTavola, true);
    });
  }

  function openQuickSupportModal() {
    const iv = INDEX_VARIANTS[ui.indexVariant] || INDEX_VARIANTS.it;
    openModal(`
      <div class="stack">
        <div class="row between">
          <h3 style="margin:0;">Supporto rapido</h3>
          <button id="modal-close-sup" class="icon-btn" type="button">✕</button>
        </div>
        <div class="callout">
          <strong>Gesti:</strong> ammessi <strong>solo in Gen 1 e Gen 2</strong>. Dalla Gen 3 vietati.
        </div>
        <div class="callout">
          <strong>Segnalini Spiegazione tra round (regola ufficiale):</strong>
          Gen 1: +5 · Gen 2: +4 · Gen 3: +3 · Gen 4: +2 · Gen 5: +1 (max fisico 5 sul tabellone).
        </div>
        <div>
          <label class="field-label">Lettere sulle 10 Tessere Indice (${escapeHtml(iv.label)})</label>
          <div class="tile-grid">
            ${iv.tiles.map((t, i) => `
              <div class="index-tile">
                <small>Tessera ${i + 1}</small>
                <strong>${escapeHtml(t)}</strong>
              </div>
            `).join("")}
          </div>
          <p class="small muted" style="margin:6px 0 0;">${escapeHtml(iv.note)}</p>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Aiuto (1×/round)</th><th>Base</th><th>Esperti</th><th>Effetto</th></tr></thead>
            <tbody>
              <tr><td><strong>Antenato</strong></td><td>1</td><td>1</td><td>Indica 1 elemento in 1 tavola rupestre</td></tr>
              <tr><td><strong>Telepatia</strong></td><td>1</td><td>2</td><td>Scrivi significato Parola di Supporto</td></tr>
              <tr><td><strong>Ispirazione</strong></td><td>1</td><td>3</td><td>Lettera (Base) / Nuova parola subito (Esperti)</td></tr>
            </tbody>
          </table>
        </div>
        ${game ? `<button id="modal-cancel-from-help" class="btn danger-ghost block" type="button">Annulla partita in corso…</button>` : ""}
      </div>
    `);
    document.getElementById("modal-close-sup").onclick = closeModal;
    const cancelBtn = document.getElementById("modal-cancel-from-help");
    if (cancelBtn) cancelBtn.onclick = () => { closeModal(); openCancelGameModal(); };
  }

  // ---------- Rendering helpers ----------
  function renderTokenPills(keys) {
    return (keys || []).map((k) => {
      const m = window.TOKEN_META[k];
      return m ? `<span class="tok-pill tok-${k}">${m.icon} ${m.label}</span>` : "";
    }).join(" ");
  }

  function renderEnlightenBoard(allowManual) {
    const unused = game.enlightenUnused;
    const dots = [];
    for (let i = 0; i < MAX_ENLIGHTEN; i++) {
      if (i < unused) {
        dots.push(`<div class="enlighten-dot unused" title="Inutilizzato">○</div>`);
      } else {
        dots.push(`<div class="enlighten-dot used" title="Usato / Riserva">×</div>`);
      }
    }
    return `
      <div>
        <div class="row between">
          <strong class="small">Segnalini Spiegazione sul tabellone: ${unused} / ${MAX_ENLIGHTEN}</strong>
          ${allowManual ? `
            <div class="stepper">
              <button type="button" id="enl-minus" aria-label="Togli segnalino">−</button>
              <span>${unused}</span>
              <button type="button" id="enl-plus" aria-label="Aggiungi segnalino">+</button>
            </div>
          ` : ""}
        </div>
        <div class="enlighten-dots">${dots.join("")}</div>
      </div>
    `;
  }

  function renderDevTokensPanel() {
    const keys = ["Q", "C", "M", "S", "W"];
    return `
      <div class="card soft stack-sm">
        <div class="row between">
          <h3 style="margin:0;">Segnalini Sviluppo</h3>
          <span class="small muted">Attivi · Usati</span>
        </div>
        ${keys.map((k) => {
          const m = window.TOKEN_META[k];
          return `
            <div class="dev-token-row">
              <div><span class="tok-pill tok-${k}">${m.icon} ${m.label}</span></div>
              <div class="stepper" title="Attivi">
                <button type="button" data-dev="active:${k}:-1">−</button>
                <span>${game.tokens.active[k] || 0}</span>
                <button type="button" data-dev="active:${k}:1">+</button>
              </div>
              <div class="stepper" title="Usati (contano nei punti Esperti)">
                <button type="button" data-dev="used:${k}:-1">−</button>
                <span style="color:var(--text-muted);">${game.tokens.used[k] || 0}</span>
                <button type="button" data-dev="used:${k}:1">+</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  // ---------- Views ----------
  function renderSetupHome() {
    return `
      <section class="card gen-border stack">
        <div>
          <span class="badge gen">Nuova Partita</span>
          <h1 style="margin-top:8px; font-size:22px;">Creolingo Pirata</h1>
          <p class="muted" style="margin:4px 0 0;">
            Gioca con un solo telefono passato di mano in mano, carta e penna. Nessun limite al numero di giocatori.
          </p>
        </div>

        <div>
          <label class="field-label" for="setup-civ">Nome della Civiltà (opzionale)</label>
          <input id="setup-civ" type="text" placeholder="Es. Tribù dell'Onda Rossa" value="${escapeHtml(ui.setupCivName)}" />
        </div>

        <div>
          <label class="field-label">Modalità di gioco</label>
          <div class="segmented">
            <button type="button" class="seg-btn ${ui.setupMode === "base" ? "active" : ""}" data-mode="base">
              Base<br/><small class="muted">Gen 1–3 · 7 carte</small>
            </button>
            <button type="button" class="seg-btn ${ui.setupMode === "expert" ? "active" : ""}" data-mode="expert">
              Esperti<br/><small class="muted">Gen 1–5 · 15 carte</small>
            </button>
          </div>
        </div>

        <div>
          <label class="field-label" for="setup-token-rule">Gestione Segnalini Spiegazione tra i round</label>
          <select id="setup-token-rule">
            <option value="official" ${ui.setupTokenRule === "official" ? "selected" : ""}>Ufficiale Creolingo (Gen 1: +5, Gen 2: +4, Gen 3: +3, Gen 4: +2, Gen 5: +1 — max 5)</option>
            <option value="per_gen" ${ui.setupTokenRule === "per_gen" ? "selected" : ""}>Conservativa (ricarica solo al cambio generazione)</option>
            <option value="pool_once" ${ui.setupTokenRule === "pool_once" ? "selected" : ""}>Riserva unica (5 segnalini totali, nessuna ricarica)</option>
          </select>
          <p class="small muted" style="margin:5px 0 0;">
            Nota: con la regola ufficiale, in <strong>Gen 1</strong> si aggiungono fino a <strong>+5</strong> segnalini a ogni round, quindi anche dopo 4 errori al round 1 il round 2 (ancora Gen 1) riparte da 5/5. Se preferisci una sfida più dura scegli «Conservativa».
          </p>
        </div>

        <div class="callout small">
          Ogni nuova partita inizia dalla <strong>Generazione 0</strong> (4 parole obbligatorie + 14 libere su carta, con le 5 tavole rupestri).
        </div>

        <button id="btn-start-game" class="btn gold block" type="button">Inizia nuova partita</button>
      </section>

      <section class="card soft stack-sm">
        <h3 style="margin:0;">Promemoria rapido</h3>
        <ul class="small muted" style="margin:0; padding-left:18px;">
          <li>Prepara <strong>10 Tessere Indice</strong> e foglietti parola (vedi scheda <strong>Supporto</strong>).</li>
          <li>Nessuna parola da digitare durante la partita: usate carta e penna.</li>
          <li>A fine partita potrai salvare le parole create (nuova e vecchia lingua), i giocatori e le note nell'<strong>Archivio</strong>.</li>
        </ul>
      </section>
    `;
  }

  function renderGen0Phase() {
    const mandatory = game.gen0.mandatory;

    return `
      <section class="card gen-border stack">
        <div class="row between">
          <div>
            <span class="badge gen">Generazione 0</span>
            <h2 style="margin-top:6px;">Le 18 Parole Base (su carta)</h2>
          </div>
          <span class="badge gen">4 + 14</span>
        </div>

        <p class="muted" style="margin:0;">
          Create sui foglietti cartacei <strong>4 parole obbligatorie + 14 altre parole base</strong> (totale <strong>${GEN0_TOTAL_WORDS}</strong>) ispirandovi alle 5 tavole rupestri qui sotto.
          Non serve digitarle qui: potrete registrare tutti i termini nella schermata finale.
        </p>

        <div class="stack-sm">
          <h3 style="margin:2px 0;">4 Parole Obbligatorie (promemoria)</h3>
          ${mandatory.map((m, idx) => `
            <label class="check-item">
              <input type="checkbox" data-gen0-mcheck="${idx}" ${m.done ? "checked" : ""} aria-label="Segna fatta ${escapeHtml(m.meaning)}" />
              <span class="row between" style="flex:1;">
                <strong>${escapeHtml(m.meaning)}</strong>
                <span class="badge gen">Fissa</span>
              </span>
            </label>
          `).join("")}
        </div>

        <div class="callout small">
          Aggiungete su carta altre <strong>${GEN0_MAX_EXTRAS} parole base</strong> rispettando le 3 regole di pronuncia (stile sonoro coerente, nessun duplicato, non simile all'italiano).
        </div>

        <div class="divider"></div>

        <label class="check-item">
          <input id="gen0-ritual" type="checkbox" ${game.gen0.ritualDone ? "checked" : ""} />
          <span><strong>Rituale dell'Incontro completato</strong>: ognuno si è presentato solo nella Nuova Lingua usando «Io» e «Sapere».</span>
        </label>

        <button id="btn-gen0-finish" class="btn gold block" type="button">
          Completa Gen 0 e inizia Round 1
        </button>

        <button id="btn-cancel-inline" class="btn danger-ghost block sm" type="button">
          Annulla partita e torna alla home
        </button>
      </section>

      <section class="card stack-sm">
        <h3 style="margin:0;">5 Tavole Rupestri (tocca per ingrandire)</h3>
        <p class="small muted" style="margin:0;">Il Mentore può indicare <strong>un solo elemento</strong> all'interno dell'immagine durante l'aiuto Antenato.</p>
        <div class="grid-2">
          ${(window.GEN0_CARDS || []).map((c) => `
            <div class="tavola-card">
              <div class="tavola-img-wrap" data-zoom-tavola="${escapeHtml(c.id)}">
                <img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.alt)}"
                     onerror="window.__creolingoImgFallback(this, '${escapeHtml(c.altImage)}', '${escapeHtml(c.image)}')" />
                <span class="tavola-zoom-badge">Ingrandisci</span>
              </div>
              <div class="tavola-meta">
                <strong>${escapeHtml(c.title)}</strong>
                <small>${escapeHtml(c.subtitle)}</small>
              </div>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  function renderHandoffPhase() {
    const slot = currentSlot();
    const gm = window.GEN_META[slot.gen];
    const refillPreview = computeRoundRefill(slot);

    return `
      <section class="card gen-border stack" style="text-align:center;">
        <div class="row between">
          <span class="badge gen">Round ${game.roundIndex + 1} / ${totalRounds()}</span>
          <span class="badge">Gen ${slot.gen} · ${gm.name}</span>
        </div>

        <div style="padding:14px 4px;">
          <h1 style="font-size:24px; margin:0 0 8px;">Passa il telefono al Mentore</h1>
          <p class="muted" style="margin:0; font-size:15px;">
            ${game.roundIndex === 0
              ? "Il primo volontario prende il telefono e inizia come Mentore."
              : "<strong>Il giocatore alla sinistra diventa Mentore.</strong>"}
          </p>
        </div>

        <div class="callout" style="text-align:left;">
          <div><strong>Gesti in Gen ${slot.gen}:</strong> ${gm.gestures ? '<span style="color:var(--success);font-weight:700;">SÌ, ammessi</span>' : '<span style="color:var(--danger);font-weight:700;">NO, vietati</span>'}</div>
          <div style="margin-top:4px;"><strong>Previsione Segnalini Spiegazione:</strong> da <strong>${refillPreview.before}</strong> → +${refillPreview.added} → <strong>${refillPreview.after}/${MAX_ENLIGHTEN}</strong></div>
          <div class="small muted">${escapeHtml(refillPreview.explanation)}</div>
        </div>

        <button id="btn-reveal-prepare" class="btn primary block" type="button">
          Sono il Mentore — Tocca per pescare la carta
        </button>
      </section>

      ${renderDevTokensPanel()}

      <button id="btn-cancel-inline" class="btn danger-ghost block sm" type="button">
        Annulla partita e torna alla schermata principale
      </button>
    `;
  }

  function renderPreparePhase() {
    const slot = currentSlot();
    const gm = window.GEN_META[slot.gen];
    const card = findCardById(game.round.cardId);
    const refillPreview = computeRoundRefill(slot);

    return `
      <section class="card gen-border stack">
        <div class="row between">
          <span class="badge gen">Preparazione · Round ${game.roundIndex + 1}/${totalRounds()}</span>
          <span class="badge">Carta ${escapeHtml(card.id)}</span>
        </div>

        <p class="muted" style="margin:0;">
          Tieni premuto per leggere la carta, poi scegli il numero corrispondente (1–5) nei pulsanti qui sotto.
        </p>

        <div id="secret-prepare-box" class="secret-box ${ui.secretHeld ? "revealed" : ""}">
          <div class="secret-content stack-sm">
            ${card.items.map((item, idx) => `
              <div class="word-option readonly ${ui.selectedWordIdx === idx ? "selected" : ""}" data-word-preview="${idx}">
                <span class="row nowrap" style="gap:9px;">
                  <span class="word-option-num">${idx + 1}</span>
                  <strong>${escapeHtml(item.text)}</strong>
                </span>
                <span class="row" style="gap:4px;">${renderTokenPills(item.tokens)}</span>
              </div>
            `).join("")}
          </div>
          <div class="secret-veil">
            <strong style="font-size:16px;">Contenuto protetto</strong>
            <span class="small muted">Tieni premuto qui sotto per svelare</span>
          </div>
        </div>

        <button id="hold-reveal-btn" class="hold-zone" type="button">
          👁 Tieni premuto qui per leggere la carta
        </button>

        <div class="stack-sm">
          <label class="field-label">Scegli il numero della parola (1–5)</label>
          <div class="word-num-picker" role="group" aria-label="Seleziona il numero della parola">
            ${card.items.map((_, idx) => `
              <button
                type="button"
                class="word-num-btn ${ui.selectedWordIdx === idx ? "active" : ""}"
                data-select-word="${idx}"
                aria-pressed="${ui.selectedWordIdx === idx ? "true" : "false"}"
                aria-label="Seleziona parola numero ${idx + 1}"
              >${idx + 1}</button>
            `).join("")}
          </div>
          <div id="selected-word-status" class="${ui.selectedWordIdx != null ? "callout ok small" : "small muted"}">
            ${ui.selectedWordIdx != null
              ? `Hai selezionato il numero <strong>#${ui.selectedWordIdx + 1}</strong> (la parola resta nascosta finché non tieni premuto).`
              : `Nessun numero selezionato: tocca 1–5 dopo aver letto la carta.`}
          </div>
        </div>

        <div class="callout small">
          <strong>Segnalini al via del round:</strong> rimasti <strong>${refillPreview.before}</strong> + ricarica <strong>${refillPreview.added}</strong> = <strong>${refillPreview.after}/${MAX_ENLIGHTEN}</strong> · Gesti: <strong>${gm.gestures ? "SÌ" : "NO"}</strong>
        </div>

        <div class="row between">
          ${game.mode === "expert" && !game.redrawUsed ? `
            <button id="btn-redraw" class="btn sm" type="button">Ripesca carta (1×)</button>
          ` : `<span></span>`}
          <button id="btn-confirm-word" class="btn gold" type="button" ${ui.selectedWordIdx == null ? "disabled" : ""}>Inizia Spiegazione →</button>
        </div>
      </section>

      <button id="btn-cancel-inline" class="btn danger-ghost block sm" type="button">
        Annulla partita e torna alla schermata principale
      </button>
    `;
  }

  function renderEnlightenPhase() {
    const slot = currentSlot();
    const gm = window.GEN_META[slot.gen];
    const r = game.round;
    const ref = game.lastRefillInfo;

    return `
      <section class="card gen-border stack">
        <div class="row between">
          <span class="badge gen">Spiegazione · Round ${game.roundIndex + 1}/${totalRounds()}</span>
          <span class="badge ${gm.gestures ? "ok" : "bad"}">Gesti: ${gm.gestures ? "SÌ" : "NO"}</span>
        </div>

        ${ref ? `
          <div class="callout small">
            Ricarica avvio round: rimasti <strong>${ref.before}</strong> · aggiunti <strong>+${ref.added}</strong> (${escapeHtml(ref.explanation)}) → <strong>${ref.after}/${MAX_ENLIGHTEN}</strong>.
          </div>
        ` : ""}

        <div class="callout warn small">
          <strong>Vietato parlare in italiano!</strong> Solo Nuova Lingua (tranne per dichiarare una risposta pagando 1 segnalino).
        </div>

        ${renderEnlightenBoard(true)}

        <div class="grid-2">
          <button id="btn-wrong-guess" class="btn danger" type="button" ${game.enlightenUnused < 1 ? "disabled" : ""}>
            ✗ Risposta errata (−1)
          </button>
          <button id="btn-correct-guess" class="btn success" type="button">
            ✓ Indovinata!
          </button>
        </div>

        ${game.enlightenUnused === 0 ? `
          <div class="callout bad stack-sm">
            <strong>Segnalini esauriti!</strong> Gli Studenti non hanno più tentativi disponibili.
            <button id="btn-fail-round" class="btn danger block" type="button">Concludi round come Fallimento</button>
          </div>
        ` : `
          <button id="btn-fail-round" class="btn sm ghost block" type="button">Termina come Fallimento (arresa)</button>
        `}

        <div class="divider"></div>

        <div class="stack-sm">
          <div class="row between">
            <h3 style="margin:0;">Aiuti (1 volta ciascuno per round)</h3>
            <span class="small muted">Errori finora: ${r.wrongGuesses || 0}</span>
          </div>
          <div class="grid-3">
            <button type="button" class="btn sm ${r.hintsUsed.ancestor ? "ghost" : ""}" data-hint="ancestor" ${r.hintsUsed.ancestor ? "disabled" : ""}>
              Antenato<br/><small>(${hintCost("ancestor")} seg.)</small>
            </button>
            <button type="button" class="btn sm ${r.hintsUsed.telepathy ? "ghost" : ""}" data-hint="telepathy" ${r.hintsUsed.telepathy ? "disabled" : ""}>
              Telepatia<br/><small>(${hintCost("telepathy")} seg.)</small>
            </button>
            <button type="button" class="btn sm ${r.hintsUsed.inspiration ? "ghost" : ""}" data-hint="inspiration" ${r.hintsUsed.inspiration ? "disabled" : ""}>
              Ispirazione<br/><small>(${hintCost("inspiration")} seg.)</small>
            </button>
          </div>
          ${r.hintsUsed.ancestor ? `<button id="btn-reopen-ancestor" class="btn sm ghost block" type="button">Riapri Tavole rupestri (Antenato)</button>` : ""}
        </div>

        <div class="divider"></div>

        <div class="stack-sm">
          <label class="field-label">Promemoria segreto del Mentore (tieni premuto)</label>
          <div id="secret-enlighten-box" class="secret-box ${ui.secretHeld ? "revealed" : ""}">
            <div class="secret-content" style="text-align:center; padding:6px;">
              <strong style="font-size:18px; display:block;">${escapeHtml(r.chosenWord.text)}</strong>
              <div style="margin-top:6px;">${renderTokenPills(r.chosenWord.tokens)}</div>
            </div>
            <div class="secret-veil">
              <strong class="small">Parola segreta nascosta</strong>
            </div>
          </div>
          <button id="hold-reveal-btn" class="hold-zone" type="button">
            👁 Tieni premuto per rileggere la parola
          </button>
        </div>

      </section>

      <button id="btn-cancel-inline" class="btn danger-ghost block sm" type="button">
        Annulla partita e torna alla schermata principale
      </button>
    `;
  }

  function renderApplyPhase() {
    const r = game.round;
    const isSuccess = r.outcome === "success";
    const isLast = game.roundIndex + 1 >= totalRounds();

    return `
      <section class="card gen-border stack">
        <div class="row between">
          <span class="badge gen">Applicazione · Round ${r.roundNumber}/${totalRounds()}</span>
          <span class="badge ${isSuccess ? "ok" : "bad"}">${isSuccess ? "Successo!" : "Fallimento"}</span>
        </div>

        <div class="callout ${isSuccess ? "ok" : "bad"}">
          <div class="small muted">La parola era:</div>
          <strong style="font-size:20px; display:block; margin:2px 0;">${escapeHtml(r.chosenWord.text)}</strong>
          <div class="row" style="margin-top:4px;">${renderTokenPills(r.chosenWord.tokens)}</div>
          <p class="small" style="margin:6px 0 0;">
            ${isSuccess
              ? "Segnalini Sviluppo aggiunti automaticamente al lato attivo."
              : "Nessun segnalino Sviluppo ottenuto. Archivia comunque la parola nel dizionario cartaceo!"}
          </p>
        </div>

        <div class="callout small">
          <strong>Segnalini Spiegazione rimasti sul tabellone:</strong> ${game.enlightenUnused}/${MAX_ENLIGHTEN}.
          ${isLast ? " Questo era l'ultimo round!" : " I segnalini usati tornano in riserva."}
          <div class="muted" style="margin-top:3px;">Potrai salvare i termini (nuova e vecchia lingua) nella schermata finale.</div>
        </div>

        <div class="card soft stack-sm">
          <h3 style="margin:0;">Parola Extra (facoltativo)</h3>
          <p class="small muted" style="margin:0;">
            Spendi <strong>2 segnalini dello stesso tipo</strong> oppure <strong>1 ★ Meraviglia</strong> (girati su «usati»: contano ancora nei punti Esperti) per aggiungere subito una parola su carta.
          </p>
          <div class="row">
            ${["Q", "C", "M", "S"].map((k) => `
              <button type="button" class="btn sm" data-extra="${k}" ${(game.tokens.active[k] || 0) < 2 ? "disabled" : ""}>
                2 ${window.TOKEN_META[k].icon} ${window.TOKEN_META[k].short}
              </button>
            `).join("")}
            <button type="button" class="btn sm" data-extra="W" ${(game.tokens.active.W || 0) < 1 ? "disabled" : ""}>
              1 ★ Meraviglia
            </button>
          </div>
        </div>

        <button id="btn-advance-round" class="btn gold block" type="button">
          ${isLast ? "Vai al riepilogo finale e dizionario →" : "Passa al round successivo →"}
        </button>
      </section>

      ${renderDevTokensPanel()}

      <button id="btn-cancel-inline" class="btn danger-ghost block sm" type="button">
        Annulla partita e torna alla schermata principale
      </button>
    `;
  }

  function renderEndgamePhase() {
    const isExpert = game.mode === "expert";
    const score = isExpert ? computeExpertScore(game.tokens) : null;
    const lastHist = game.history[game.history.length - 1];
    const baseWon = !isExpert && lastHist && lastHist.outcome === "success";

    const guessedRows = game.history.filter((h) => h.outcome === "success");
    const failedRows = game.history.filter((h) => h.outcome !== "success");
    const gen0Mand = game.gen0.mandatory || [];
    const gen0Ext = game.gen0.extras || [];
    const customWords = game.customWords || [];

    const totalSavedTerms = countTotalSavedTerms(game);

    return `
      <section class="card gen-border stack">
        <div class="row between">
          <span class="badge gen">Fine Partita</span>
          <span class="badge">${isExpert ? "Esperti" : "Base"}</span>
        </div>

        ${isExpert ? `
          <div class="callout ok" style="text-align:center;">
            <div class="small muted">Potenziale della Civiltà</div>
            <strong style="font-size:34px; display:block; line-height:1.1;">${score.total} punti</strong>
            <div class="badge gen" style="margin-top:6px;">Livello ${score.level}</div>
            <p class="small" style="margin:6px 0 0;">${escapeHtml(score.desc)}</p>
            <div class="small muted" style="margin-top:4px;">
              Base: ${score.basePoints} pt · Set completi: ${score.sets} (+${score.setBonus} pt)
            </div>
          </div>
        ` : `
          <div class="callout ${baseWon ? "ok" : "bad"}" style="text-align:center;">
            <strong style="font-size:24px; display:block;">${baseWon ? "Vittoria!" : "Partita persa"}</strong>
            <p class="small" style="margin:4px 0 0;">
              ${baseWon
                ? "Avete indovinato l'ultima parola di Generazione 3!"
                : "L'ultima parola di Generazione 3 non è stata indovinata, ma il dizionario creato resta vostro."}
            </p>
          </div>
        `}

        ${renderDevTokensPanel()}
      </section>

      <section class="card stack">
        <div class="row between">
          <div>
            <h2 style="margin:0;">Dizionario della Civiltà</h2>
            <small class="muted">Totale termini registrati: <strong id="end-total-terms">${totalSavedTerms}</strong></small>
          </div>
          <button id="btn-export-endgame-csv" class="btn sm" type="button">Esporta CSV</button>
        </div>

        <div>
          <label class="field-label" for="end-civ-name">Nome della Civiltà / Lingua</label>
          <input id="end-civ-name" type="text" placeholder="Es. Popolo del Vento" value="${escapeHtml(game.civName || "")}" />
        </div>

        <div class="card soft stack-sm">
          <h3 style="margin:0;">Parole create nella partita</h3>
          <p class="small muted" style="margin:0;">
            Salva qualsiasi termine creato durante la partita (dalle prime alle ultime) nella <strong>nuova lingua</strong> e nella <strong>vecchia lingua</strong>.
          </p>

          ${customWords.length ? `
            <div class="stack-sm">
              ${customWords.map((cw, i) => `
                <div class="dict-row">
                  <div class="dict-row-head">
                    <span class="small muted"><strong>#${i + 1}</strong></span>
                    <button type="button" class="icon-btn" style="width:28px;height:28px;font-size:12px;" data-del-custom="${i}" title="Elimina" aria-label="Elimina parola">✕</button>
                  </div>
                  <div class="dict-row-fields">
                    <input type="text" data-cw-pron="${i}" value="${escapeHtml(cw.pronunciation || "")}" placeholder="Nuova lingua" />
                    <input type="text" data-cw-mean="${i}" value="${escapeHtml(cw.meaning || "")}" placeholder="Vecchia lingua (IT)" />
                  </div>
                </div>
              `).join("")}
            </div>
          ` : ""}

          <div class="dict-row">
            <div class="dict-row-fields">
              <div>
                <label class="field-label" for="end-custom-pron">Nuova lingua</label>
                <input id="end-custom-pron" type="text" placeholder="Es. Koralto" value="${escapeHtml(ui.endDraftPron || "")}" />
              </div>
              <div>
                <label class="field-label" for="end-custom-mean">Vecchia lingua (IT)</label>
                <input id="end-custom-mean" type="text" placeholder="Es. Acqua" value="${escapeHtml(ui.endDraftMean || "")}" />
              </div>
            </div>
            <button id="btn-add-custom-word" class="btn primary block sm" type="button">+ Aggiungi parola</button>
          </div>
        </div>

        <div class="divider"></div>

        <div class="stack-sm">
          <h3 style="margin:2px 0;">Termini indovinati nei round (${guessedRows.length})</h3>
          ${guessedRows.length ? guessedRows.map((h) => `
            <div class="dict-row">
              <div class="dict-row-head">
                <strong>${escapeHtml(h.word)}</strong>
                <span class="badge gen">Gen ${h.gen} · R${h.roundNumber}</span>
              </div>
              <div class="row">${renderTokenPills(h.tokens)}</div>
              <div>
                <label class="field-label">Nuova lingua (pronuncia)</label>
                <input type="text" data-end-pron="${h.roundNumber}" placeholder="Es. Koralto" value="${escapeHtml(game.wordPronunciations[h.roundNumber] ?? h.pronunciation ?? "")}" />
              </div>
            </div>
          `).join("") : `<p class="small muted">Nessun termine indovinato registrato.</p>`}
        </div>

        ${failedRows.length ? `
          <details>
            <summary>Termini non indovinati (${failedRows.length}) — includili se li avete archiviati</summary>
            <div class="stack-sm" style="margin-top:8px;">
              ${failedRows.map((h) => `
                <div class="dict-row">
                  <div class="dict-row-head">
                    <label class="row" style="cursor:pointer;">
                      <input type="checkbox" data-end-incfail="${h.roundNumber}" ${game.includedFailedRounds[h.roundNumber] ? "checked" : ""} />
                      <strong>${escapeHtml(h.word)}</strong>
                    </label>
                    <span class="badge bad">Fallita · Gen ${h.gen}</span>
                  </div>
                  <input type="text" data-end-pron="${h.roundNumber}" placeholder="Nuova lingua (pronuncia)" value="${escapeHtml(game.wordPronunciations[h.roundNumber] ?? h.pronunciation ?? "")}" />
                </div>
              `).join("")}
            </div>
          </details>
        ` : ""}

        <details>
          <summary>Le 4 Parole Obbligatorie di Generazione 0${gen0Ext.length ? ` (+${gen0Ext.length} precedenti)` : ""}</summary>
          <div class="stack-sm" style="margin-top:8px;">
            ${gen0Mand.map((m, i) => `
              <div class="dict-row-fields">
                <input type="text" value="${escapeHtml(m.meaning)}" disabled />
                <input type="text" data-end-g0m="${i}" placeholder="Nuova lingua" value="${escapeHtml(m.pronunciation || "")}" />
              </div>
            `).join("")}
            ${gen0Ext.map((ex, i) => `
              <div class="dict-row-fields">
                <input type="text" data-end-g0ep="${i}" placeholder="Nuova lingua" value="${escapeHtml(ex.pronunciation || "")}" />
                <input type="text" data-end-g0em="${i}" placeholder="Vecchia lingua (IT)" value="${escapeHtml(ex.meaning || "")}" />
              </div>
            `).join("")}
          </div>
        </details>
      </section>

      <section class="card stack">
        <h2 style="margin:0;">Note & Giocatori</h2>
        <div>
          <label class="field-label" for="end-players">Giocatori che hanno partecipato</label>
          <input id="end-players" type="text" placeholder="Es. Marco, Giulia, Luca, Sara, Elena…" value="${escapeHtml(game.playersText || "")}" />
        </div>
        <div>
          <label class="field-label" for="end-notes">Note della partita</label>
          <textarea id="end-notes" placeholder="Momenti memorabili, parole più divertenti, varianti usate…">${escapeHtml(game.notesText || "")}</textarea>
        </div>

        <button id="btn-save-archive" class="btn gold block" type="button">
          ${game.endgameSaved ? "Aggiorna salvataggio in Archivio" : "Salva partita e dizionario in Archivio"}
        </button>

        <button id="btn-finish-new-game" class="btn primary block" type="button">
          Chiudi e torna alla home per una nuova partita
        </button>
        <button id="btn-cancel-inline" class="btn danger-ghost block sm" type="button">
          Scarta senza salvare / Annulla partita
        </button>
      </section>
    `;
  }

  function renderTavoleTab() {
    return `
      <section class="card gen-border stack">
        <div>
          <span class="badge gen">Generazione 0 & Aiuto Antenato</span>
          <h2 style="margin-top:6px;">Le 5 Tavole Rupestri</h2>
          <p class="muted" style="margin:0;">
            Tocca una tavola per ingrandirla a schermo intero. Il Mentore indica <strong>un solo elemento</strong> all'interno dell'immagine (puoi toccare il punto esatto per evidenziarlo con un cerchio dorato).
          </p>
        </div>
        <div class="stack">
          ${(window.GEN0_CARDS || []).map((c) => `
            <div class="tavola-card">
              <div class="tavola-img-wrap" data-zoom-tavola="${escapeHtml(c.id)}">
                <img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.alt)}"
                     onerror="window.__creolingoImgFallback(this, '${escapeHtml(c.altImage)}', '${escapeHtml(c.image)}')" />
                <span class="tavola-zoom-badge">Tocca per ingrandire / indicare</span>
              </div>
              <div class="tavola-meta">
                <div class="row between">
                  <strong>${escapeHtml(c.title)} — ${escapeHtml(c.subtitle)}</strong>
                  <span class="badge">5 elementi</span>
                </div>
                <small>Il Mentore indica un solo elemento nell'immagine.</small>
              </div>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  function renderSupportTab() {
    const iv = INDEX_VARIANTS[ui.indexVariant] || INDEX_VARIANTS.it;
    return `
      <section class="card gen-border stack">
        <div>
          <span class="badge gen">Riferimenti Setup</span>
          <h2 style="margin-top:6px;">Tessere Indice (10 tessere)</h2>
          <p class="muted" style="margin:0;">
            Scrivi esattamente queste lettere sulle 10 tessere indice di carta per ordinare il dizionario sul tavolo:
          </p>
        </div>

        <div class="segmented">
          <button type="button" class="seg-btn ${ui.indexVariant === "it" ? "active" : ""}" data-idxvar="it">Equilibrata (IT)</button>
          <button type="button" class="seg-btn ${ui.indexVariant === "std" ? "active" : ""}" data-idxvar="std">Uniforme (A–Z)</button>
        </div>

        <div class="tile-grid">
          ${iv.tiles.map((t, i) => `
            <div class="index-tile">
              <small>Tessera ${i + 1}</small>
              <strong>${escapeHtml(t)}</strong>
            </div>
          `).join("")}
        </div>
        <p class="small muted" style="margin:0;">${escapeHtml(iv.note)}</p>
      </section>

      <section class="card stack-sm">
        <h3 style="margin:0;">Checklist preparazione (carta e penna)</h3>
        ${SETUP_CHECKLIST.map((item) => `
          <label class="check-item">
            <input type="checkbox" data-setup-chk="${item.id}" ${ui.setupChecks[item.id] ? "checked" : ""} />
            <span>${escapeHtml(item.text)}</span>
          </label>
        `).join("")}
      </section>

      <section class="card stack-sm">
        <h3 style="margin:0;">Generazioni, carte, ricarica gettoni e gesti</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Gen</th><th>Base</th><th>Esperti</th><th>Ricarica</th><th>Gesti</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>1</strong></td><td>4</td><td>4</td><td>+5 (max 5)</td><td style="color:var(--success);font-weight:700;">SÌ</td></tr>
              <tr><td><strong>2</strong></td><td>2</td><td>5</td><td>+4 (max 5)</td><td style="color:var(--success);font-weight:700;">SÌ</td></tr>
              <tr><td><strong>3</strong></td><td>1</td><td>3</td><td>+3 (max 5)</td><td style="color:var(--danger);font-weight:700;">NO</td></tr>
              <tr><td><strong>4</strong></td><td>—</td><td>2</td><td>+2 (max 5)</td><td style="color:var(--danger);font-weight:700;">NO</td></tr>
              <tr><td><strong>5</strong></td><td>—</td><td>1</td><td>+1 (max 5)</td><td style="color:var(--danger);font-weight:700;">NO</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout small">
          <strong>Perché al Round 2 posso ritrovarmi 5 gettoni?</strong> Per regolamento ufficiale i segnalini spesi tornano nella riserva esterna e ogni round si aggiunge la quota della Generazione (+5 in Gen 1, +4 in Gen 2…). Quindi in Gen 1, anche sbagliando 4 volte al Round 1, al Round 2 (ancora Gen 1) si somma +5 e si torna a 5/5. Puoi cambiare questa regola all'avvio scegliendo <em>Conservativa</em>.
        </div>
      </section>

      <section class="card stack-sm">
        <h3 style="margin:0;">Regole chiave e punteggio Esperti</h3>
        <ul class="small muted" style="margin:0; padding-left:18px;">
          <li><strong>4 Parole obbligatorie in Gen 0:</strong> Sì, No, Io, Sapere / Capire (+ esattamente 14 altre su carta = <strong>18 totali</strong>).</li>
          <li><strong>Parola di Supporto:</strong> temporanea su carta per aiutare il Mentore; <em>non</em> entra nel dizionario in automatico (puoi aggiungerla nella schermata finale).</li>
          <li><strong>Fallimento:</strong> la parola principale si archivia comunque nel dizionario, ma non si ricevono Segnalini Sviluppo.</li>
          <li><strong>Parola Extra:</strong> 2 segnalini uguali oppure 1 ★ girati su «usati» (in Esperti contano comunque per il punteggio!).</li>
          <li><strong>Punteggio Esperti:</strong> Q/C/M/S = 1 pt, ★ = 3 pt, ogni set completo (Q+C+M+S, con ★ jolly) = +4 pt.</li>
          <li><strong>Livelli:</strong> 0–23 Liv. 0 · 24–34 Liv. 1 · 35–66 Liv. 2 · 67+ Liv. 3.</li>
        </ul>
      </section>
    `;
  }

  function renderArchiveTab() {
    return `
      <section class="card gen-border stack">
        <div class="row between">
          <div>
            <span class="badge gen">Storico Locale</span>
            <h2 style="margin-top:6px;">Archivio Partite (${archive.length})</h2>
          </div>
          <div class="row">
            <button id="btn-export-all-json" class="btn sm" type="button">Esporta JSON</button>
            <label class="btn sm" style="margin:0; cursor:pointer;">
              Importa JSON
              <input id="input-import-json" type="file" accept="application/json,.json" hidden />
            </label>
          </div>
        </div>

        ${!archive.length ? `
          <div class="empty-state">
            Nessuna partita salvata ancora.<br/>
            Al termine di una partita salva risultati, dizionario, giocatori e note.
          </div>
        ` : archive.map((a) => {
          const isOpen = ui.archiveOpenId === a.id;
          const dict = a.dictionary || [];
          const dStr = new Date(a.date).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
          return `
            <div class="card soft stack-sm">
              <div class="row between" style="cursor:pointer;" data-toggle-arch="${escapeHtml(a.id)}">
                <div>
                  <strong>${escapeHtml(a.civName || "Civiltà")}</strong>
                  <div class="small muted">${dStr} · ${a.mode === "expert" ? `Esperti · ${a.score} pt (Liv. ${a.level})` : `Base · ${a.outcome === "victory" ? "Vittoria" : "Sconfitta"}`}</div>
                  <div class="small muted">${dict.length} termini${a.players ? ` · ${escapeHtml(a.players)}` : ""}</div>
                </div>
                <span class="badge">${isOpen ? "Chiudi" : "Apri"}</span>
              </div>

              ${isOpen ? `
                <div class="divider"></div>
                ${a.players ? `<div class="small"><strong>Giocatori:</strong> ${escapeHtml(a.players)}</div>` : ""}
                ${a.notes ? `<div class="small"><strong>Note:</strong> ${escapeHtml(a.notes)}</div>` : ""}
                <div class="small muted"><strong>Regola segnalini:</strong> ${escapeHtml(TOKEN_RULE_LABELS[a.tokenRule] || "Ufficiale")}</div>

                ${dict.length ? `
                  <div class="table-wrap" style="margin-top:4px;">
                    <table class="data-table">
                      <thead><tr><th>Nuova lingua</th><th>Vecchia lingua</th><th>Origine</th></tr></thead>
                      <tbody>
                        ${dict.map((w) => `
                          <tr>
                            <td><strong>${escapeHtml(w.pronunciation || "—")}</strong></td>
                            <td>${escapeHtml(w.meaning || "—")}</td>
                            <td>${escapeHtml(ORIGIN_LABELS[w.origin] || w.origin || "")}</td>
                          </tr>
                        `).join("")}
                      </tbody>
                    </table>
                  </div>
                ` : `<div class="small muted">Nessun termine registrato.</div>`}

                <div class="row between" style="margin-top:6px;">
                  <button type="button" class="btn sm" data-arch-csv="${escapeHtml(a.id)}">Esporta dizionario CSV</button>
                  <button type="button" class="btn sm danger-ghost" data-arch-del="${escapeHtml(a.id)}">Elimina</button>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </section>
    `;
  }

  // ---------- Main render ----------
  function render() {
    applyThemeAndGen();

    const sub = document.getElementById("topbar-subtitle");
    const undoBtn = document.getElementById("btn-undo");
    const cancelBtn = document.getElementById("btn-cancel-game");

    if (game) {
      const slot = currentSlot();
      sub.textContent = game.phase === "gen0"
        ? "Generazione 0"
        : game.phase === "endgame"
          ? "Fine partita"
          : `Round ${game.roundIndex + 1}/${totalRounds()} · Gen ${slot.gen}`;
      undoBtn.hidden = false;
      cancelBtn.hidden = false;
    } else {
      sub.textContent = "Tavolo offline";
      undoBtn.hidden = true;
      cancelBtn.hidden = true;
    }

    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === ui.tab);
    });

    const main = document.getElementById("main-view");
    if (ui.tab === "tavole" || ui.tab === "gen0") {
      main.innerHTML = renderTavoleTab();
    } else if (ui.tab === "support") {
      main.innerHTML = renderSupportTab();
    } else if (ui.tab === "archive") {
      main.innerHTML = renderArchiveTab();
    } else {
      // play tab
      if (!game) main.innerHTML = renderSetupHome();
      else if (game.phase === "gen0") main.innerHTML = renderGen0Phase();
      else if (game.phase === "handoff") main.innerHTML = renderHandoffPhase();
      else if (game.phase === "prepare") main.innerHTML = renderPreparePhase();
      else if (game.phase === "enlighten") main.innerHTML = renderEnlightenPhase();
      else if (game.phase === "apply") main.innerHTML = renderApplyPhase();
      else main.innerHTML = renderEndgamePhase();
    }

    bindDynamicEvents();
  }

  // ---------- Event binding ----------
  function bindHoldReveal(boxId) {
    const btn = document.getElementById("hold-reveal-btn");
    const box = document.getElementById(boxId);
    if (!btn || !box) {
      resetHoldReveal = null;
      return;
    }
    const activePointers = new Set();

    const setRevealed = (on) => {
      ui.secretHeld = on;
      box.classList.toggle("revealed", on);
      btn.classList.toggle("active", on);
    };

    resetHoldReveal = () => {
      activePointers.clear();
      setRevealed(false);
    };

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (btn.setPointerCapture) {
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      }
      activePointers.add(e.pointerId);
      setRevealed(true);
    });

    const endPointer = (e) => {
      if (btn.releasePointerCapture) {
        try {
          if (btn.hasPointerCapture && btn.hasPointerCapture(e.pointerId)) {
            btn.releasePointerCapture(e.pointerId);
          }
        } catch (_) {}
      }
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) setRevealed(false);
    };

    btn.addEventListener("pointerup", endPointer);
    btn.addEventListener("pointercancel", endPointer);
    btn.addEventListener("lostpointercapture", endPointer);
    btn.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") endPointer(e);
    });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function bindDynamicEvents() {
    // Cancel inline button
    const cancelInline = document.getElementById("btn-cancel-inline");
    if (cancelInline) cancelInline.onclick = openCancelGameModal;

    // Tavola zoom triggers
    document.querySelectorAll("[data-zoom-tavola]").forEach((el) => {
      el.onclick = () => openTavolaZoom(el.dataset.zoomTavola, false);
    });

    // Dev token steppers
    document.querySelectorAll("[data-dev]").forEach((btn) => {
      btn.onclick = () => {
        const [bucket, key, d] = btn.dataset.dev.split(":");
        adjustDevToken(bucket, key, Number(d));
      };
    });

    // Setup home
    const setupCiv = document.getElementById("setup-civ");
    if (setupCiv) setupCiv.oninput = (e) => { ui.setupCivName = e.target.value; };
    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.onclick = () => { ui.setupMode = b.dataset.mode; render(); };
    });
    const setupRule = document.getElementById("setup-token-rule");
    if (setupRule) setupRule.onchange = (e) => { ui.setupTokenRule = e.target.value; };
    const startBtn = document.getElementById("btn-start-game");
    if (startBtn) startBtn.onclick = startNewGame;

    // Gen 0
    document.querySelectorAll("[data-gen0-mcheck]").forEach((chk) => {
      chk.onchange = (e) => {
        pushUndo();
        game.gen0.mandatory[Number(chk.dataset.gen0Mcheck)].done = e.target.checked;
        persistGame();
      };
    });
    const ritualChk = document.getElementById("gen0-ritual");
    if (ritualChk) ritualChk.onchange = (e) => { pushUndo(); game.gen0.ritualDone = e.target.checked; persistGame(); };
    const gen0Finish = document.getElementById("btn-gen0-finish");
    if (gen0Finish) {
      gen0Finish.onclick = () => {
        pushUndo();
        game.phase = "handoff";
        persistGame();
        render();
      };
    }

    // Handoff
    const revPrep = document.getElementById("btn-reveal-prepare");
    if (revPrep) revPrep.onclick = startPreparePhase;

    // Prepare
    bindHoldReveal("secret-prepare-box");
    const selectWord = (idx) => {
      ui.selectedWordIdx = idx;
      document.querySelectorAll(".word-num-btn").forEach((b) => {
        const active = Number(b.dataset.selectWord) === idx;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      document.querySelectorAll("[data-word-preview]").forEach((el) => {
        el.classList.toggle("selected", Number(el.dataset.wordPreview) === idx);
      });
      const status = document.getElementById("selected-word-status");
      if (status) {
        status.className = "callout ok small";
        status.innerHTML = `Hai selezionato il numero <strong>#${idx + 1}</strong> (la parola resta nascosta finché non tieni premuto).`;
      }
      const confirmBtn = document.getElementById("btn-confirm-word");
      if (confirmBtn) confirmBtn.disabled = false;
    };
    const numTouchStarts = new Map();
    document.querySelectorAll("[data-select-word]").forEach((btn) => {
      const idx = Number(btn.dataset.selectWord);
      btn.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        numTouchStarts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      });
      btn.addEventListener("pointerup", (e) => {
        const start = numTouchStarts.get(e.pointerId);
        numTouchStarts.delete(e.pointerId);
        if (!start) return;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 14) {
          selectWord(idx);
        }
      });
      btn.addEventListener("pointercancel", (e) => {
        numTouchStarts.delete(e.pointerId);
      });
      btn.addEventListener("click", () => selectWord(idx));
    });
    const redrawBtn = document.getElementById("btn-redraw");
    if (redrawBtn) redrawBtn.onclick = expertRedraw;
    const confirmWordBtn = document.getElementById("btn-confirm-word");
    if (confirmWordBtn) confirmWordBtn.onclick = confirmSelectedWord;

    // Enlighten
    bindHoldReveal("secret-enlighten-box");
    const enlMinus = document.getElementById("enl-minus");
    if (enlMinus) enlMinus.onclick = () => adjustEnlightenManual(-1);
    const enlPlus = document.getElementById("enl-plus");
    if (enlPlus) enlPlus.onclick = () => adjustEnlightenManual(1);
    const wrongBtn = document.getElementById("btn-wrong-guess");
    if (wrongBtn) wrongBtn.onclick = wrongGuess;
    const correctBtn = document.getElementById("btn-correct-guess");
    if (correctBtn) correctBtn.onclick = () => finishRound("success");
    const failBtn = document.getElementById("btn-fail-round");
    if (failBtn) failBtn.onclick = () => finishRound("fail");
    document.querySelectorAll("[data-hint]").forEach((btn) => {
      btn.onclick = () => useHint(btn.dataset.hint);
    });
    const reopenAnc = document.getElementById("btn-reopen-ancestor");
    if (reopenAnc) reopenAnc.onclick = openAncestorPicker;

    // Apply
    document.querySelectorAll("[data-extra]").forEach((btn) => {
      btn.onclick = () => spendExtraWord(btn.dataset.extra);
    });
    const advBtn = document.getElementById("btn-advance-round");
    if (advBtn) advBtn.onclick = advanceFromApply;

    // Endgame
    const endCiv = document.getElementById("end-civ-name");
    if (endCiv) endCiv.oninput = (e) => { game.civName = e.target.value; persistGame(); };
    document.querySelectorAll("[data-end-pron]").forEach((inp) => {
      inp.oninput = (e) => {
        const rn = Number(inp.dataset.endPron);
        game.wordPronunciations[rn] = e.target.value;
        const hItem = (game.history || []).find((h) => h.roundNumber === rn);
        if (hItem) hItem.pronunciation = e.target.value;
        persistGame();
      };
    });
    document.querySelectorAll("[data-end-incfail]").forEach((chk) => {
      chk.onchange = (e) => {
        pushUndo();
        game.includedFailedRounds[Number(chk.dataset.endIncfail)] = e.target.checked;
        persistGame();
        render();
      };
    });
    document.querySelectorAll("[data-end-g0m]").forEach((inp) => {
      inp.oninput = (e) => {
        game.gen0.mandatory[Number(inp.dataset.endG0m)].pronunciation = e.target.value;
        persistGame();
      };
    });
    document.querySelectorAll("[data-end-g0em]").forEach((inp) => {
      inp.oninput = (e) => {
        game.gen0.extras[Number(inp.dataset.endG0em)].meaning = e.target.value;
        persistGame();
        syncEndgameCounter();
      };
    });
    document.querySelectorAll("[data-end-g0ep]").forEach((inp) => {
      inp.oninput = (e) => {
        game.gen0.extras[Number(inp.dataset.endG0ep)].pronunciation = e.target.value;
        persistGame();
        syncEndgameCounter();
      };
    });
    const endCustomPron = document.getElementById("end-custom-pron");
    const endCustomMean = document.getElementById("end-custom-mean");
    const addCustomWordAction = () => {
      const p = (endCustomPron?.value || "").trim();
      const m = (endCustomMean?.value || "").trim();
      if (!p && !m) {
        showToast("Inserisci la parola nella nuova o nella vecchia lingua");
        return;
      }
      pushUndo();
      game.customWords.push({ pronunciation: p, meaning: m, origin: "created", gen: null });
      ui.endDraftPron = "";
      ui.endDraftMean = "";
      persistGame();
      render();
      const nextInput = document.getElementById("end-custom-pron");
      if (nextInput) nextInput.focus();
    };
    if (endCustomPron) {
      endCustomPron.oninput = (e) => { ui.endDraftPron = e.target.value; syncEndgameCounter(); };
      endCustomPron.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); addCustomWordAction(); }
      };
    }
    if (endCustomMean) {
      endCustomMean.oninput = (e) => { ui.endDraftMean = e.target.value; syncEndgameCounter(); };
      endCustomMean.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); addCustomWordAction(); }
      };
    }
    const addCustomBtn = document.getElementById("btn-add-custom-word");
    if (addCustomBtn) addCustomBtn.onclick = addCustomWordAction;
    document.querySelectorAll("[data-del-custom]").forEach((btn) => {
      btn.onclick = () => {
        pushUndo();
        game.customWords.splice(Number(btn.dataset.delCustom), 1);
        persistGame();
        render();
      };
    });
    document.querySelectorAll("[data-cw-pron]").forEach((inp) => {
      inp.oninput = (e) => {
        game.customWords[Number(inp.dataset.cwPron)].pronunciation = e.target.value;
        persistGame();
        syncEndgameCounter();
      };
    });
    document.querySelectorAll("[data-cw-mean]").forEach((inp) => {
      inp.oninput = (e) => {
        game.customWords[Number(inp.dataset.cwMean)].meaning = e.target.value;
        persistGame();
        syncEndgameCounter();
      };
    });
    const endPlayers = document.getElementById("end-players");
    if (endPlayers) endPlayers.oninput = (e) => { game.playersText = e.target.value; persistGame(); };
    const endNotes = document.getElementById("end-notes");
    if (endNotes) endNotes.oninput = (e) => { game.notesText = e.target.value; persistGame(); };
    const saveArchBtn = document.getElementById("btn-save-archive");
    if (saveArchBtn) saveArchBtn.onclick = saveCurrentGameToArchive;
    const endCsvBtn = document.getElementById("btn-export-endgame-csv");
    if (endCsvBtn) {
      endCsvBtn.onclick = () => {
        const added = commitPendingCustomWord();
        exportDictionaryCSV(
          game.civName,
          buildDictionarySnapshot(game),
          game.playersText,
          game.notesText
        );
        if (added) render();
      };
    }
    const finishNewBtn = document.getElementById("btn-finish-new-game");
    if (finishNewBtn) {
      finishNewBtn.onclick = () => {
        if (!game.endgameSaved) {
          saveCurrentGameToArchive();
        } else {
          commitPendingCustomWord();
        }
        game = null;
        undoStack = [];
        saveJSON(STORAGE_KEYS.undo, undoStack);
        persistGame();
        ui.tab = "play";
        ui.endDraftPron = "";
        ui.endDraftMean = "";
        render();
      };
    }

    // Support tab
    document.querySelectorAll("[data-idxvar]").forEach((b) => {
      b.onclick = () => {
        ui.indexVariant = b.dataset.idxvar;
        localStorage.setItem(STORAGE_KEYS.indexVariant, ui.indexVariant);
        render();
      };
    });
    document.querySelectorAll("[data-setup-chk]").forEach((chk) => {
      chk.onchange = (e) => {
        ui.setupChecks[chk.dataset.setupChk] = e.target.checked;
        saveJSON(STORAGE_KEYS.setupChecks, ui.setupChecks);
      };
    });

    // Archive tab
    document.querySelectorAll("[data-toggle-arch]").forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.toggleArch;
        ui.archiveOpenId = ui.archiveOpenId === id ? null : id;
        render();
      };
    });
    document.querySelectorAll("[data-arch-csv]").forEach((btn) => {
      btn.onclick = () => {
        const rec = archive.find((a) => a.id === btn.dataset.archCsv);
        if (rec) exportDictionaryCSV(rec.civName, rec.dictionary || [], rec.players, rec.notes);
      };
    });
    document.querySelectorAll("[data-arch-del]").forEach((btn) => {
      btn.onclick = () => {
        archive = archive.filter((a) => a.id !== btn.dataset.archDel);
        saveJSON(STORAGE_KEYS.archive, archive);
        render();
        showToast("Partita eliminata dall'archivio");
      };
    });
    const expAllBtn = document.getElementById("btn-export-all-json");
    if (expAllBtn) {
      expAllBtn.onclick = () => downloadFile(
        "creolingo-pirata-archivio.json",
        JSON.stringify(archive, null, 2),
        "application/json"
      );
    }
    const impInput = document.getElementById("input-import-json");
    if (impInput) {
      impInput.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          if (!Array.isArray(parsed)) throw new Error("Formato non valido");
          const existingIds = new Set(archive.map((x) => x.id));
          let added = 0;
          parsed.forEach((rec) => {
            if (rec && rec.id && !existingIds.has(rec.id)) {
              existingIds.add(rec.id);
              archive.push(rec);
              added++;
            }
          });
          saveJSON(STORAGE_KEYS.archive, archive);
          render();
          showToast(`Importate ${added} partite`);
        } catch (_) {
          showToast("File JSON non valido");
        } finally {
          e.target.value = "";
        }
      };
    }
  }

  // ---------- Global Chrome Events ----------
  function init() {
    document.getElementById("btn-home").onclick = () => { ui.tab = "play"; render(); };
    document.getElementById("btn-undo").onclick = popUndo;
    document.getElementById("btn-cancel-game").onclick = openCancelGameModal;
    document.getElementById("btn-help-quick").onclick = openQuickSupportModal;
    document.getElementById("btn-theme").onclick = () => {
      ui.theme = ui.theme === "dark" ? "light" : "dark";
      localStorage.setItem(STORAGE_KEYS.theme, ui.theme);
      applyThemeAndGen();
    };
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.onclick = () => { ui.tab = btn.dataset.tab; render(); };
    });
    document.getElementById("modal-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "modal-backdrop") closeModal();
    });

    // Oscura automaticamente se si cambia app/scheda o la finestra perde focus
    const forceHideSecret = () => {
      if (resetHoldReveal) {
        resetHoldReveal();
      } else {
        ui.secretHeld = false;
        document.querySelectorAll(".secret-box").forEach((b) => b.classList.remove("revealed"));
        document.querySelectorAll(".hold-zone").forEach((b) => b.classList.remove("active"));
      }
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) forceHideSecret();
    });
    window.addEventListener("blur", forceHideSecret);

    // Service Worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
