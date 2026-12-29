/*
 * WNT Bot: Homepage corner guide.
 * - Never filters the homepage grid while typing; only runs when submitted or when an example prompt is clicked.
 * - Queries live server-side Gemini (/api/wnt-bot) when hosted on the Node server,
 *   or uses the baked-in offline archive matcher over data/wnt-catalog.json on static deployments.
 */
(() => {
  const STOPWORDS = new Set([
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by",
    "can", "could", "day", "do", "does", "feel", "feels", "feeling", "find",
    "for", "from", "get", "give", "have", "i", "in", "into", "is", "it", "its",
    "just", "like", "me", "middle", "more", "most", "music", "my", "of", "on",
    "one", "or", "play", "please", "recommend", "rec", "show", "some", "something",
    "song", "songs", "suggest", "that", "the", "their", "them", "there", "these",
    "this", "to", "track", "tracks", "want", "what", "which", "with", "would", "you",
  ]);

  const MOOD_LEXICON = {
    christmas: ["winter", "snow", "holiday", "warm", "bells", "cozy", "nostalgic", "sparkle", "glow", "december", "magic", "bright", "festive", "sweet", "waltz", "strings"],
    holiday: ["christmas", "winter", "warm", "cozy", "nostalgic", "bright", "festive"],
    fall: ["autumn", "october", "november", "cloudy", "overcast", "melancholy", "nostalgic", "warm", "sweater", "leaves", "bittersweet", "rain", "soft", "muted", "cozy", "yearning"],
    autumn: ["fall", "october", "cloudy", "overcast", "melancholy", "nostalgic", "bittersweet", "warm", "acoustic", "rain"],
    cloudy: ["overcast", "grey", "gray", "rain", "mist", "hazy", "fog", "muted", "melancholy", "somber", "quiet", "dreamy", "soft", "gloomy", "ambient"],
    overcast: ["cloudy", "grey", "gray", "rain", "muted", "melancholy", "hazy", "somber"],
    rain: ["rainy", "storm", "cloudy", "wet", "melancholy", "quiet", "night", "window", "tears", "lonely", "slow", "ambient"],
    rainy: ["rain", "cloudy", "storm", "melancholy", "quiet", "night", "slow"],
    winter: ["cold", "snow", "frost", "ice", "bleak", "quiet", "lonely", "dark", "crisp", "stark", "midnight", "christmas", "december"],
    december: ["winter", "snow", "christmas", "cold", "frost", "warm", "cozy", "nostalgic", "midnight", "quiet", "holiday", "sparkle"],
    snow: ["winter", "december", "cold", "frost", "quiet", "soft", "hazy", "dreamy", "midnight", "christmas"],
    freezing: ["winter", "cold", "frost", "crisp", "night", "walk", "warm", "quiet", "december"],
    frosted: ["winter", "frost", "cold", "window", "night", "midnight", "quiet", "dreamy", "hazy", "static"],
    cozy: ["warm", "soft", "nostalgic", "dreamy", "winter", "christmas", "home", "quiet", "gentle"],
    summer: ["sunny", "sun", "warm", "bright", "golden", "beach", "upbeat", "pop", "dance", "driving", "euphoric", "radiant", "breezy"],
    spring: ["bloom", "fresh", "bright", "hopeful", "light", "morning", "breeze", "sweet", "warm"],
    night: ["midnight", "late", "dark", "neon", "drive", "driving", "shadow", "nocturnal", "club", "synth", "hypnotic", "quiet", "lonely"],
    midnight: ["night", "dark", "late", "neon", "drive", "quiet", "dreamy", "nocturnal"],
    sad: ["melancholy", "heartbreak", "breakup", "lonely", "grief", "cry", "tears", "somber", "ache", "yearning", "hurt", "loss", "heavy", "blue"],
    melancholy: ["sad", "bittersweet", "nostalgic", "longing", "ache", "quiet", "cloudy", "somber", "reflective"],
    heartbreak: ["breakup", "sad", "loss", "hurt", "ache", "miss", "love", "pain", "bittersweet", "emotional"],
    happy: ["joy", "upbeat", "bright", "pop", "dance", "fun", "euphoric", "sunny", "warm", "energetic", "smile"],
    chill: ["calm", "relaxed", "soft", "smooth", "dreamy", "mellow", "warm", "float", "gentle", "slow", "quiet"],
    dreamy: ["hazy", "ethereal", "floating", "shoegaze", "reverb", "soft", "cloud", "sleepy", "shimmer", "surreal"],
    angry: ["rage", "heavy", "intense", "distortion", "loud", "raw", "cathartic", "aggressive", "sharp", "punch", "guitar", "hard"],
    energetic: ["upbeat", "fast", "pump", "dance", "driving", "electric", "bass", "groove", "punchy", "hype", "high", "bounce"],
    groove: ["bass", "bassline", "funk", "rhythm", "dance", "pocket", "bounce", "smooth", "disco"],
    bass: ["bassline", "low", "sub", "groove", "heavy", "pulse", "thump", "deep", "funk", "hook"],
    bassline: ["bass", "groove", "funk", "pocket", "rhythm", "hook", "pulse", "catchy", "riff", "bounce"],
    sticks: ["catchy", "hook", "earworm", "memorable", "infectious", "groove", "riff", "sticky", "loop"],
    nostalgic: ["memory", "past", "childhood", "old", "retro", "warm", "bittersweet", "remember", "years", "home"],
    lonely: ["alone", "solitude", "quiet", "night", "empty", "echo", "hollow", "sad", "isolated"],
    epic: ["cinematic", "soaring", "grand", "massive", "climax", "anthemic", "dramatic", "sweeping", "crescendo"],
    study: ["focus", "calm", "instrumental", "ambient", "steady", "quiet", "smooth", "gentle", "late"],
    drive: ["driving", "road", "highway", "night", "car", "cruising", "motion", "pulse", "neon"],
  };

  function tokenize(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s'-]/g, " ")
      .split(/\s+/)
      .map(t => t.replace(/^['-]+|['-]+$/g, ""))
      .filter(t => t.length >= 2);
  }

  function isLikelyStaticHost() {
    const loc = typeof location !== "undefined" ? location : (typeof window !== "undefined" ? window.location : null);
    if (!loc) return false;
    const proto = String(loc.protocol || "").toLowerCase();
    const host = String(loc.hostname || "").toLowerCase();
    return proto === "file:" || host.endsWith("github.io");
  }

  function create({ contextHref }) {
    const dock = document.getElementById("wnt-dock");
    const fab = document.getElementById("wnt-fab");
    const botSvg = document.getElementById("wnt-bot-svg");
    const popover = document.getElementById("wnt-popover");
    const closeBtn = document.getElementById("wnt-close-btn");
    const form = document.getElementById("wnt-bar-form");
    const input = document.getElementById("wnt-search-input");
    const askBtn = document.getElementById("wnt-ask-btn");
    const promptsWrap = document.getElementById("wnt-prompts");
    const tray = document.getElementById("wnt-result-tray");

    if (!dock || !fab || !popover || !form || !input || !askBtn || !tray) {
      return Object.freeze({ askWntBot: () => {} });
    }

    let catalogCache = null;
    let catalogPromise = null;
    let staticModeDetected = isLikelyStaticHost();
    let activeRequestId = 0;

    function setBotState(mode) {
      if (!botSvg) return;
      const next = mode === "generating" ? "generating" : "idle";
      botSvg.setAttribute("data-state", next);
      botSvg.classList.toggle("is-generating", next === "generating");
      botSvg.classList.toggle("is-idle", next === "idle");
    }

    function openPopover() {
      try {
        window.dispatchEvent(new CustomEvent("gsi-wnt-open"));
      } catch {
        /* event dispatch optional */
      }
      if (window.GSIMotion && typeof window.GSIMotion.showDiscrete === "function") {
        window.GSIMotion.showDiscrete(popover);
      } else {
        popover.hidden = false;
      }
      fab.setAttribute("aria-expanded", "true");
      if (tray.hidden && !input.value.trim()) {
        loadCatalog().then((cat) => {
          if (!popover.hidden && tray.hidden && !input.value.trim()) {
            renderHomebotWelcome(cat);
          }
        });
      }
    }

    function renderHomebotWelcome(catalog) {
      const count = Array.isArray(catalog?.entries) ? catalog.entries.length : 0;
      const p53Slug = String(catalog?.currentP53Slug || "");
      const p53Entry = (catalog?.entries || []).find((e) => e.slug === p53Slug) || (catalog?.entries || []).find((e) => e.isP53);
      let greet = popover.querySelector(".wnt-homebot-greeting");
      if (!greet) {
        greet = document.createElement("p");
        greet.className = "wnt-homebot-greeting";
        if (promptsWrap && promptsWrap.parentNode) {
          promptsWrap.parentNode.insertBefore(greet, promptsWrap);
        } else {
          tray.parentNode?.insertBefore(greet, tray);
        }
      }
      if (count > 0 && p53Entry) {
        greet.textContent = `${count} songs in the archive — Radio P53 is currently spinning ${p53Entry.track}. Ask for a mood, artist, year, or say "surprise me".`;
      } else if (count > 0) {
        greet.textContent = `${count} songs in the archive. Ask for a mood, artist, lyric vibe, or say "surprise me".`;
      } else {
        greet.textContent = "Ask for a mood, artist, year, or say \"surprise me\".";
      }
    }

    function closePopover() {
      fab.setAttribute("aria-expanded", "false");
      if (window.GSIMotion && typeof window.GSIMotion.hideDiscrete === "function") {
        window.GSIMotion.hideDiscrete(popover);
      } else {
        popover.hidden = true;
      }
    }

    function togglePopover() {
      if (popover.hidden || popover.hasAttribute("data-closing")) openPopover();
      else closePopover();
    }

    async function loadCatalog() {
      if (catalogCache) return catalogCache;
      if (catalogPromise) return catalogPromise;
      catalogPromise = fetch("data/wnt-catalog.json")
        .then(res => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then(data => {
          catalogCache = data && Array.isArray(data.entries) ? data : { entries: [], filters: [] };
          return catalogCache;
        })
        .catch(() => {
          catalogPromise = null;
          return { entries: [], filters: [] };
        });
      return catalogPromise;
    }

    function findMatchingRooms(query, catalog) {
      const q = String(query || "").trim().toLowerCase();
      if (q.length < 2) return [];
      const rooms = [];
      for (const a of (catalog?.artists || [])) {
        if (String(a.name || "").toLowerCase().includes(q)) {
          rooms.push({ kind: "Artist", label: a.name, url: a.url });
          if (rooms.length >= 2) break;
        }
      }
      for (const al of (catalog?.albums || [])) {
        if (String(al.album || "").toLowerCase().includes(q) || String(al.artist || "").toLowerCase().includes(q)) {
          rooms.push({ kind: "Album", label: al.album, url: al.url });
          if (rooms.length >= 4) break;
        }
      }
      for (const f of (catalog?.filters || [])) {
        if (String(f.key || "").toLowerCase() === q || String(f.label || "").toLowerCase().includes(q)) {
          rooms.push({ kind: "Tag", label: f.label, url: `index.html?filter=${encodeURIComponent(f.key)}` });
          if (rooms.length >= 5) break;
        }
      }
      return rooms.slice(0, 4);
    }

    function offlineMatchArchive(query, catalog) {
      const entries = Array.isArray(catalog?.entries) ? catalog.entries : [];
      if (!entries.length) {
        return { error: "Archive catalog is empty." };
      }

      const qTrim = String(query || "").trim();
      const qLow = qTrim.toLowerCase();
      const relatedRooms = findMatchingRooms(qTrim, catalog);

      // 1. Greeting / Welcome / Help intent
      if (/^(hi|hey|hello|yo|sup|help|what is this|what is chaperone|who are you)\b/i.test(qLow)) {
        const p53Slug = String(catalog?.currentP53Slug || "");
        const p53 = entries.find((e) => e.slug === p53Slug) || entries.find((e) => e.isP53) || entries[0];
        return {
          engine: "homebot",
          botNote: `Welcome to Chaperone — ${entries.length} hand-picked signals. Start with Radio P53, ask for a vibe, or wrap a song as a gift.`,
          primary: {
            ...p53,
            reason: p53.p53Note || `Currently on Radio P53 — ${p53.artist}.`,
          },
          runnersUp: [],
          relatedRooms: [
            { kind: "Radio", label: "Radio P53 Archive", url: "p53/index.html" },
            { kind: "Gift", label: "Wrap a song", url: "recommend.html?mode=gift" },
            { kind: "Rec", label: "Send a rec", url: "recommend.html?mode=recommend" },
          ],
        };
      }

      // 2. Radio P53 intent
      if (/\b(radio\s*p53|p53|current transmission|what'?s playing|on air)\b/i.test(qLow)) {
        const p53Slug = String(catalog?.currentP53Slug || "");
        const p53 = entries.find((e) => e.slug === p53Slug) || entries.find((e) => e.isP53) || entries[0];
        const otherP53 = entries.filter((e) => e.isP53 && e.slug !== p53.slug).slice(0, 2);
        return {
          engine: "homebot",
          botNote: "Currently spinning on Radio P53:",
          primary: {
            ...p53,
            reason: p53.p53Note || "Active Radio P53 transmission.",
          },
          runnersUp: otherP53.map((e) => ({ ...e, reason: e.p53Note || "Previous Radio P53 transmission." })),
          relatedRooms: [{ kind: "Radio", label: "All Radio P53", url: "p53/index.html" }],
        };
      }

      // 3. Surprise / Random intent
      if (/\b(surprise|random|pick one|anything|dealers choice|dealer's choice)\b/i.test(qLow)) {
        const pick = entries[Math.floor(Math.random() * entries.length)];
        const snippet = pick.p53Note || pick.sections?.[0]?.text || `Filed under ${(pick.tagLabels || []).slice(0, 3).join(", ") || "Chaperone"}.`;
        return {
          engine: "homebot",
          botNote: "Pulled this one off the shelf for you:",
          primary: {
            ...pick,
            reason: snippet.length > 140 ? `${snippet.slice(0, 137).trim()}...` : snippet,
          },
          runnersUp: [],
          relatedRooms: [],
        };
      }

      // 4. Gift / Recommend intent
      if (/\b(gift|wrap|send a song|recommend|submit)\b/i.test(qLow)) {
        const isGift = /\b(gift|wrap)\b/i.test(qLow);
        return {
          engine: "homebot",
          botNote: isGift
            ? "You can wrap any archived song with a personal note and tactile wrapper:"
            : "Want to put a song on ulaş's radar? Send a recommendation link directly:",
          primary: null,
          runnersUp: [],
          relatedRooms: [
            { kind: "Gift", label: "Wrap a song as a gift", url: "recommend.html?mode=gift" },
            { kind: "Rec", label: "Recommend a song", url: "recommend.html?mode=recommend" },
          ],
        };
      }

      // Year / Decade boost detection
      const yearMatch = qLow.match(/\b(19\d{2}|20\d{2})\b/);
      const decadeMatch = qLow.match(/\b(19|20)?(\d0)s\b/);
      const targetYear = yearMatch ? Number(yearMatch[1]) : null;
      const targetDecade = decadeMatch
        ? Number((decadeMatch[1] || (Number(decadeMatch[2]) >= 50 ? "19" : "20")) + decadeMatch[2])
        : null;

      const rawTokens = tokenize(query);
      const coreTokens = rawTokens.filter(t => !STOPWORDS.has(t));
      const queryTokens = coreTokens.length ? coreTokens : rawTokens;
      const expandedWeights = new Map();
      for (const token of queryTokens) {
        expandedWeights.set(token, Math.max(expandedWeights.get(token) || 0, 3.0));
        const syns = MOOD_LEXICON[token];
        if (syns) {
          for (const s of syns) {
            expandedWeights.set(s, Math.max(expandedWeights.get(s) || 0, 1.35));
          }
        }
      }

      const docTokens = entries.map(entry => {
        const titleToks = tokenize(`${entry.track} ${entry.artist} ${entry.album}`);
        const tagToks = tokenize([...(entry.tags || []), ...(entry.tagLabels || [])].join(" "));
        const prose = [
          ...(entry.sections || []).map(s => `${s.title} ${s.text}`),
          entry.p53Note || "",
          entry.albumNote || "",
          entry.artistNote || "",
        ].join(" ");
        const proseToks = tokenize(prose);
        const allSet = new Set([...titleToks, ...tagToks, ...proseToks]);
        return { entry, titleToks, tagToks, proseToks, allSet };
      });

      const df = new Map();
      for (const doc of docTokens) {
        for (const tok of doc.allSet) {
          df.set(tok, (df.get(tok) || 0) + 1);
        }
      }
      const totalDocs = Math.max(1, docTokens.length);
      const qLower = query.toLowerCase();

      const scored = docTokens.map(doc => {
        let score = 0;

        if (doc.entry.track.toLowerCase().includes(qLower) || doc.entry.artist.toLowerCase().includes(qLower)) {
          score += 18;
        }

        const titleSet = new Set(doc.titleToks);
        const tagSet = new Set(doc.tagToks);
        const proseCounts = new Map();
        for (const t of doc.proseToks) {
          proseCounts.set(t, (proseCounts.get(t) || 0) + 1);
        }

        for (const [term, qWeight] of expandedWeights.entries()) {
          const idf = Math.log(1 + totalDocs / ((df.get(term) || 0) + 1)) + 0.5;
          let termHit = 0;
          if (titleSet.has(term)) termHit += 4.5;
          if (tagSet.has(term)) termHit += 3.8;
          const proseFreq = proseCounts.get(term) || 0;
          if (proseFreq > 0) {
            termHit += (1 + Math.log(proseFreq)) * 2.1;
          } else if (term.length >= 4) {
            const stem = term.slice(0, Math.min(term.length, 5));
            for (const pt of proseCounts.keys()) {
              if (pt.startsWith(stem)) {
                termHit += 1.4;
                break;
              }
            }
          }
          if (termHit > 0) {
            score += termHit * qWeight * idf;
          }
        }

        if (targetYear && Number(doc.entry.year) === targetYear) {
          score += 14;
        } else if (targetDecade && Number(doc.entry.year) >= targetDecade && Number(doc.entry.year) < targetDecade + 10) {
          score += 9;
        }

        const proseBonus = Math.min(0.6, (doc.entry.sections?.length || 0) * 0.12 + (doc.entry.p53Note ? 0.15 : 0));
        return { entry: doc.entry, score: score + proseBonus };
      });

      scored.sort((a, b) => b.score - a.score);

      function buildOfflineReason(item) {
        const e = item.entry;
        const snippets = [
          ...(e.sections || []).map(s => ({ label: s.title, text: s.text })),
          ...(e.p53Note ? [{ label: "Radio P53", text: e.p53Note }] : []),
          ...(e.albumNote ? [{ label: "Album note", text: e.albumNote }] : []),
        ].filter(s => s.text);

        let bestSentence = "";
        let bestSentenceScore = -1;
        for (const snip of snippets) {
          const sentences = snip.text.split(/(?<=[.!?])\s+/).filter(Boolean);
          for (const sent of sentences) {
            const toks = new Set(tokenize(sent));
            let sScore = 0;
            for (const [term, weight] of expandedWeights.entries()) {
              if (toks.has(term)) sScore += weight;
            }
            if (sScore > bestSentenceScore && sent.length >= 24) {
              bestSentenceScore = sScore;
              bestSentence = sent.length > 140 ? `${sent.slice(0, 137).trim()}...` : sent;
            }
          }
        }
        if (bestSentence && bestSentenceScore > 0) {
          return bestSentence;
        }
        const tagList = (e.tagLabels || []).slice(0, 3).join(", ");
        if (tagList) {
          return `Filed under ${tagList}.`;
        }
        return `Closest match in the archive.`;
      }

      const top = scored.slice(0, 3);
      return {
        engine: "offline",
        primary: {
          ...top[0].entry,
          reason: buildOfflineReason(top[0]),
        },
        runnersUp: top.slice(1).filter(x => x.score > 0.8).map(item => ({
          ...item.entry,
          reason: buildOfflineReason(item),
        })),
        relatedRooms,
      };
    }

    function renderRecommendation(payload) {
      tray.replaceChildren();
      if (promptsWrap) promptsWrap.hidden = true;

      if (payload.botNote) {
        const noteEl = document.createElement("p");
        noteEl.className = "wnt-bot-note";
        noteEl.textContent = payload.botNote;
        tray.append(noteEl);
      }

      const rooms = Array.isArray(payload.relatedRooms) ? payload.relatedRooms : [];
      if (rooms.length) {
        const roomsRow = document.createElement("div");
        roomsRow.className = "wnt-room-chips";
        for (const room of rooms) {
          const chip = document.createElement("a");
          chip.className = "wnt-room-chip";
          chip.dataset.baseHref = room.url;
          chip.href = contextHref(room.url);
          chip.textContent = `${room.kind}: ${room.label} ↗`;
          roomsRow.append(chip);
        }
        tray.append(roomsRow);
      }

      const p = payload.primary;
      if (p) {
        const card = document.createElement("a");
        card.className = "wnt-pick-card";
        card.style.setProperty("--wnt-accent", p.accent || "#8c5de8");
        card.dataset.baseHref = p.url;
        card.href = contextHref(p.url);

        if (p.cover) {
          const img = document.createElement("img");
          img.className = "wnt-pick-cover";
          img.src = p.cover;
          img.alt = `${p.album || p.track} cover`;
          img.loading = "lazy";
          img.decoding = "async";
          card.append(img);
        }

        const body = document.createElement("div");
        body.className = "wnt-pick-body";

        const title = document.createElement("h3");
        title.className = "wnt-pick-title";
        title.textContent = p.track || "";

        const meta = document.createElement("div");
        meta.className = "wnt-pick-meta";
        meta.textContent = [p.artist, p.year].filter(Boolean).join(" · ");

        const reason = document.createElement("p");
        reason.className = "wnt-pick-reason";
        reason.textContent = p.reason || "";

        body.append(title, meta, reason);

        const cta = document.createElement("span");
        cta.className = "wnt-pick-cta";
        cta.setAttribute("aria-hidden", "true");
        cta.textContent = "↗";

        card.append(body, cta);
        tray.append(card);
      }

      const runners = Array.isArray(payload.runnersUp) ? payload.runnersUp.slice(0, 2) : [];
      if (runners.length) {
        const runnersWrap = document.createElement("div");
        runnersWrap.className = "wnt-runners";

        for (const r of runners) {
          const rCard = document.createElement("a");
          rCard.className = "wnt-runner-card";
          rCard.style.setProperty("--wnt-accent", r.accent || "#8c5de8");
          rCard.dataset.baseHref = r.url;
          rCard.href = contextHref(r.url);

          if (r.cover) {
            const img = document.createElement("img");
            img.className = "wnt-runner-cover";
            img.src = r.cover;
            img.alt = `${r.album || r.track} cover`;
            img.loading = "lazy";
            img.decoding = "async";
            rCard.append(img);
          }

          const rBody = document.createElement("div");
          const rTitle = document.createElement("span");
          rTitle.className = "wnt-runner-title";
          rTitle.textContent = r.track || "";

          const rMeta = document.createElement("span");
          rMeta.className = "wnt-runner-meta";
          rMeta.textContent = [r.artist, r.year].filter(Boolean).join(" · ");

          rBody.append(rTitle, rMeta);

          const rArrow = document.createElement("span");
          rArrow.setAttribute("aria-hidden", "true");
          rArrow.textContent = "↗";

          rCard.append(rBody, rArrow);
          runnersWrap.append(rCard);
        }
        tray.append(runnersWrap);
      }

      tray.hidden = false;
    }

    function renderError(message, query) {
      tray.replaceChildren();
      if (promptsWrap) promptsWrap.hidden = true;
      const box = document.createElement("div");
      box.className = "wnt-error-box";

      const msg = document.createElement("span");
      msg.textContent = message;

      const offlineBtn = document.createElement("button");
      offlineBtn.type = "button";
      offlineBtn.className = "wnt-offline-fallback-btn";
      offlineBtn.textContent = "Search offline archive";
      offlineBtn.addEventListener("click", async () => {
        const catalog = await loadCatalog();
        const offlineRes = offlineMatchArchive(query, catalog);
        if (offlineRes.error) {
          msg.textContent = offlineRes.error;
        } else {
          renderRecommendation(offlineRes);
        }
      });

      box.append(msg, offlineBtn);
      tray.append(box);
      tray.hidden = false;
    }

    async function askWntBot(rawQuery) {
      const query = String(rawQuery || "").trim();
      if (!query) {
        input.focus();
        return;
      }
      const reqId = ++activeRequestId;
      askBtn.disabled = true;
      setBotState("generating");
      if (promptsWrap) promptsWrap.hidden = true;

      tray.replaceChildren();
      const loadingLine = document.createElement("p");
      loadingLine.className = "wnt-loading-text";
      loadingLine.textContent = "Searching the archive...";
      tray.append(loadingLine);
      tray.hidden = false;

      const catalog = await loadCatalog();
      if (reqId !== activeRequestId) return;

      const useOfflineDirectly = staticModeDetected || (typeof navigator !== "undefined" && navigator.onLine === false);
      if (useOfflineDirectly) {
        if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
          await new Promise((resolve) => window.setTimeout(resolve, 850));
          if (reqId !== activeRequestId) return;
        }
        setBotState("idle");
        askBtn.disabled = false;
        const offlineResult = offlineMatchArchive(query, catalog);
        if (offlineResult.error) {
          renderError(offlineResult.error, query);
        } else {
          renderRecommendation(offlineResult);
        }
        return;
      }

      try {
        const res = await fetch("/api/wnt-bot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
        });
        if (reqId !== activeRequestId) return;

        if (res.status === 404 || res.status === 405) {
          staticModeDetected = true;
          const offlineResult = offlineMatchArchive(query, catalog);
          if (offlineResult.error) renderError(offlineResult.error, query);
          else renderRecommendation(offlineResult);
          return;
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          renderError(data.error || `Request failed (HTTP ${res.status}).`, query);
          return;
        }
        renderRecommendation({ ...data, engine: "gemini" });
      } catch {
        if (reqId !== activeRequestId) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          const offlineResult = offlineMatchArchive(query, catalog);
          if (offlineResult.error) renderError(offlineResult.error, query);
          else renderRecommendation(offlineResult);
        } else {
          renderError("Could not reach WNT Bot right now.", query);
        }
      } finally {
        if (reqId === activeRequestId) {
          setBotState("idle");
          askBtn.disabled = false;
        }
      }
    }

    fab.addEventListener("click", () => togglePopover());

    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        closePopover();
        fab.focus();
      });
    }

    const handleCommandOpen = () => {
      if (dock.isConnected === false) {
        if (typeof window.removeEventListener === "function") {
          window.removeEventListener("gsi-command-open", handleCommandOpen);
        }
        return;
      }
      if (!popover.hidden || popover.hasAttribute("data-closing")) {
        closePopover();
      }
    };
    if (typeof window.addEventListener === "function") {
      window.addEventListener("gsi-command-open", handleCommandOpen);
    }

    const handleDocumentClick = e => {
      if (dock.isConnected === false) {
        if (typeof document.removeEventListener === "function") {
          document.removeEventListener("click", handleDocumentClick);
        }
        return;
      }
      if (!popover.hidden && !dock.contains(e.target)) {
        closePopover();
      }
    };
    document.addEventListener("click", handleDocumentClick);

    const handleDocumentKeydown = e => {
      if (dock.isConnected === false) {
        if (typeof document.removeEventListener === "function") {
          document.removeEventListener("keydown", handleDocumentKeydown);
        }
        return;
      }
      if (e.key === "Escape" && !popover.hidden) {
        e.preventDefault();
        closePopover();
        fab.focus();
      }
    };
    document.addEventListener("keydown", handleDocumentKeydown);

    input.addEventListener("input", () => {
      if (!input.value.trim() && tray.hidden && promptsWrap) {
        promptsWrap.hidden = false;
      }
    });

    form.addEventListener("submit", e => {
      e.preventDefault();
      askWntBot(input.value);
    });

    if (promptsWrap) {
      promptsWrap.querySelectorAll("[data-wnt-prompt]").forEach(btn => {
        btn.addEventListener("click", () => {
          const prompt = btn.getAttribute("data-wnt-prompt") || "";
          input.value = prompt;
          askWntBot(prompt);
        });
      });
    }

    return Object.freeze({
      askWntBot,
      offlineMatchArchive,
    });
  }

  window.GSIWntBot = Object.freeze({ create });
})();
