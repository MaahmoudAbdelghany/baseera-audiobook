/**
 * المحرك الرئيسي لمنصة الكتاب الصوتي «بصيرة تتحدى الظلام»
 * تجربة استماع قصصي صافية ومريحة، متوافقة تماماً مع قارئات الشاشة ومعايير WCAG 2.1 AAA.
 */
(function () {
  const STORAGE = {
    state: "baseera_player_state_v1",
    bookmarks: "baseera_bookmarks_v1",
  };

  const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

  const config = window.BOOK_CONFIG;
  const chapters = window.BOOK_CHAPTERS || [];

  const audio = document.getElementById("audio-engine");
  const playerCard = document.getElementById("player-card");

  // عناصر المشغّل
  const elChapterLabel = document.getElementById("current-chapter-label");
  const elChapterField = document.getElementById("current-chapter-field");
  const elChapterEra = document.getElementById("current-chapter-era");
  const elPerson = document.getElementById("current-person");
  const elTitle = document.getElementById("current-chapter-title");
  const elSummary = document.getElementById("current-summary");

  const seekSlider = document.getElementById("seek-slider");
  const elTimeCurrent = document.getElementById("time-current");
  const elTimeDuration = document.getElementById("time-duration");

  const btnPlay = document.getElementById("btn-play");
  const btnPrev = document.getElementById("btn-prev");
  const btnNext = document.getElementById("btn-next");
  const btnRewind = document.getElementById("btn-rewind");
  const btnForward = document.getElementById("btn-forward");

  const selectSpeed = document.getElementById("select-speed");
  const selectSleep = document.getElementById("select-sleep");
  const volumeSlider = document.getElementById("volume-slider");
  const btnBookmarkQuick = document.getElementById("btn-bookmark-quick");
  const linkDownloadChapter = document.getElementById("link-download-chapter");

  // عناصر النص والعلامات والقائمة
  const elQuote = document.getElementById("chapter-quote");
  const elTranscript = document.getElementById("transcript-body");
  const elChapterList = document.getElementById("chapter-list");
  const elBookProgressText = document.getElementById("book-progress-text");
  const elBookProgressFill = document.getElementById("book-progress-fill");
  const elBookmarkList = document.getElementById("bookmark-list");
  const elBookmarkCount = document.getElementById("bookmark-count");
  const formBookmark = document.getElementById("bookmark-form");
  const inputBookmarkNote = document.getElementById("bookmark-note-input");

  // شريط الاستئناف
  const resumeBanner = document.getElementById("resume-banner");
  const resumeDetail = document.getElementById("resume-detail");
  const btnResumeNow = document.getElementById("btn-resume-now");
  const btnDismissResume = document.getElementById("btn-dismiss-resume");

  let state = {
    currentIndex: 0,
    positions: {}, // { chapterId: seconds }
    completed: [], // [chapterId]
    speed: 1,
    volume: 1,
  };

  let bookmarks = [];
  let isSeeking = false;
  let sleepMode = "off"; // "off" | "chapter" | timestamp(ms)
  let sleepInterval = null;
  let lastSavedSecond = -1;

  /* ==========================================================================
     أدوات مساعدة للوقت والتخزين
     ========================================================================== */

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  function formatArabicDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m === 0) return `${rem} ثانية`;
    if (rem === 0) return `${m} ${m === 1 ? "دقيقة" : m === 2 ? "دقيقتان" : m <= 10 ? "دقائق" : "دقيقة"}`;
    return `${m} ${m === 1 ? "دقيقة" : m === 2 ? "دقيقتان" : m <= 10 ? "دقائق" : "دقيقة"} و${rem} ثانية`;
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE.state);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = {
          currentIndex: Number.isInteger(parsed.currentIndex)
            ? Math.max(0, Math.min(chapters.length - 1, parsed.currentIndex))
            : 0,
          positions: parsed.positions && typeof parsed.positions === "object" ? parsed.positions : {},
          completed: Array.isArray(parsed.completed) ? parsed.completed : [],
          speed: SPEEDS.includes(parsed.speed) ? parsed.speed : 1,
          volume: typeof parsed.volume === "number" ? Math.max(0, Math.min(1, parsed.volume)) : 1,
        };
      }
    } catch (_) {}

    try {
      const rawBm = localStorage.getItem(STORAGE.bookmarks);
      if (rawBm) {
        const parsedBm = JSON.parse(rawBm);
        if (Array.isArray(parsedBm)) bookmarks = parsedBm;
      }
    } catch (_) {}
  }

  function saveStorage() {
    try {
      localStorage.setItem(STORAGE.state, JSON.stringify(state));
    } catch (_) {}
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(STORAGE.bookmarks, JSON.stringify(bookmarks));
    } catch (_) {}
  }

  /* ==========================================================================
     تحديث واجهة التشغيل وMedia Session API
     ========================================================================== */

  function getCurrentChapter() {
    return chapters[state.currentIndex] || chapters[0];
  }

  function updatePlayButtonUI(playing) {
    playerCard.classList.toggle("is-playing", playing);
    btnPlay.setAttribute("aria-pressed", playing ? "true" : "false");
    btnPlay.setAttribute("aria-label", playing ? "إيقاف التشغيل مؤقتاً (مسافة)" : "تشغيل الفصل الحالي (مسافة)");

    const iconPlay = btnPlay.querySelector(".icon-play");
    const iconPause = btnPlay.querySelector(".icon-pause");
    const labelEl = btnPlay.querySelector(".play-text");
    if (iconPlay) iconPlay.hidden = playing;
    if (iconPause) iconPause.hidden = !playing;
    if (labelEl) labelEl.textContent = playing ? "إيقاف مؤقت" : "تشغيل";
  }

  function updateMediaSession(ch) {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${ch.label}: ${ch.person} — ${ch.title}`,
        artist: config.title,
        album: config.subtitle,
        artwork: [{ src: config.coverImage, sizes: "512x512", type: "image/jpeg" }],
      });

      navigator.mediaSession.setActionHandler("play", () => playAudio());
      navigator.mediaSession.setActionHandler("pause", () => pauseAudio());
      navigator.mediaSession.setActionHandler("previoustrack", () => prevChapter(true));
      navigator.mediaSession.setActionHandler("nexttrack", () => nextChapter(true));
      navigator.mediaSession.setActionHandler("seekbackward", () => seekBy(-15));
      navigator.mediaSession.setActionHandler("seekforward", () => seekBy(15));
    } catch (_) {}
  }

  function renderChapterContent(ch) {
    elChapterLabel.textContent = ch.label;
    elChapterField.textContent = ch.field;
    elChapterEra.textContent = ch.era;
    elPerson.textContent = ch.person;
    elTitle.textContent = ch.title;
    elSummary.textContent = ch.summary;

    elQuote.textContent = `«${ch.quote}»`;
    elTranscript.innerHTML = "";
    ch.paragraphs.forEach((para) => {
      const p = document.createElement("p");
      p.textContent = para;
      elTranscript.appendChild(p);
    });

    linkDownloadChapter.href = ch.audioFile;
    linkDownloadChapter.download = `${ch.id}.mp3`;
    linkDownloadChapter.setAttribute("aria-label", `تحميل ملف الصوت للفصل: ${ch.person} بصيغة MP3`);

    btnPrev.disabled = state.currentIndex <= 0;
    btnNext.disabled = state.currentIndex >= chapters.length - 1;

    updateMediaSession(ch);
  }

  function renderChapterList() {
    elChapterList.innerHTML = "";

    chapters.forEach((ch, idx) => {
      const li = document.createElement("li");
      const isActive = idx === state.currentIndex;
      const isCompleted = state.completed.includes(ch.id);
      li.className = `chapter-row${isActive ? " is-active" : ""}${isCompleted ? " is-completed" : ""}`;

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "chapter-select-btn";
      selectBtn.setAttribute("aria-current", isActive ? "true" : "false");

      const statusText = isCompleted ? "مكتمل" : isActive ? "مختار حالياً" : "";
      selectBtn.setAttribute(
        "aria-label",
        `${ch.label}: ${ch.person}، ${ch.title}، المجال: ${ch.field}، المدة: ${formatArabicDuration(ch.durationSeconds)}${statusText ? `، ${statusText}` : ""}`
      );

      const numBadge = document.createElement("span");
      numBadge.className = "chapter-num";
      numBadge.setAttribute("aria-hidden", "true");
      numBadge.textContent = isCompleted ? "✓" : ch.number === 0 ? "م" : ch.number === 11 ? "خ" : String(ch.number);

      const info = document.createElement("span");
      info.className = "chapter-info";

      const personLine = document.createElement("span");
      personLine.className = "chapter-person-line";
      personLine.textContent = ch.number === 0 || ch.number === 11 ? ch.label : ch.person;

      const subLine = document.createElement("span");
      subLine.className = "chapter-sub-line";
      subLine.innerHTML = `<span>${ch.title}</span><span>•</span><span>${formatClock(ch.durationSeconds)}</span>`;

      info.appendChild(personLine);
      info.appendChild(subLine);
      selectBtn.appendChild(numBadge);
      selectBtn.appendChild(info);

      selectBtn.addEventListener("click", () => {
        loadChapter(idx, { autoplay: true, announceSwitch: true });
      });

      const dlLink = document.createElement("a");
      dlLink.className = "chapter-dl-link";
      dlLink.href = ch.audioFile;
      dlLink.download = `${ch.id}.mp3`;
      dlLink.title = `تحميل ${ch.person} (MP3)`;
      dlLink.setAttribute("aria-label", `تحميل ملف MP3 لفصل ${ch.person}`);
      dlLink.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

      li.appendChild(selectBtn);
      li.appendChild(dlLink);
      elChapterList.appendChild(li);
    });

    // تحديث شريط التقدم العام للكتاب
    const doneCount = state.completed.length;
    const total = chapters.length;
    const pct = Math.round((doneCount / total) * 100);
    elBookProgressText.textContent = `أتممت ${doneCount} من ${total} فصلاً (${pct}%)`;
    elBookProgressFill.style.width = `${pct}%`;
  }

  function renderBookmarks() {
    elBookmarkList.innerHTML = "";
    elBookmarkCount.textContent = String(bookmarks.length);

    if (bookmarks.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "لا توجد علامات مرجعية محفوظة بعد. يمكنك حفظ أي لحظة أثناء الاستماع بالضغط على زر «حفظ علامة» أو مفتاح B.";
      elBookmarkList.appendChild(empty);
      return;
    }

    bookmarks.forEach((bm) => {
      const ch = chapters.find((c) => c.id === bm.chapterId);
      const li = document.createElement("li");
      li.className = "bookmark-item";

      const meta = document.createElement("div");
      meta.className = "bookmark-meta";

      const title = document.createElement("span");
      title.className = "bookmark-title";
      title.textContent = bm.note || `علامة في ${ch ? ch.person : "فصل"}`;

      const sub = document.createElement("span");
      sub.className = "bookmark-sub";
      sub.textContent = `${ch ? `${ch.label}: ${ch.person}` : bm.chapterId} — الدقيقة ${formatClock(bm.time)}`;

      meta.appendChild(title);
      meta.appendChild(sub);

      const actions = document.createElement("div");
      actions.className = "bookmark-actions";

      const btnJump = document.createElement("button");
      btnJump.type = "button";
      btnJump.className = "tool-btn";
      btnJump.textContent = "استماع من هنا";
      btnJump.setAttribute("aria-label", `الانتقال إلى ${title.textContent} عند ${formatArabicDuration(bm.time)}`);
      btnJump.addEventListener("click", () => {
        const idx = chapters.findIndex((c) => c.id === bm.chapterId);
        if (idx >= 0) {
          loadChapter(idx, { autoplay: true, startAt: bm.time, announceSwitch: false });
          window.A11yManager.announce(
            `الاستماع من العلامة المرجعية في ${chapters[idx].person} عند ${formatArabicDuration(bm.time)}`
          );
        }
      });

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "tool-btn";
      btnDel.textContent = "حذف";
      btnDel.setAttribute("aria-label", `حذف العلامة المرجعية ${title.textContent}`);
      btnDel.addEventListener("click", () => {
        bookmarks = bookmarks.filter((item) => item.id !== bm.id);
        saveBookmarks();
        renderBookmarks();
        window.A11yManager.announce("تم حذف العلامة المرجعية.");
      });

      actions.appendChild(btnJump);
      actions.appendChild(btnDel);

      li.appendChild(meta);
      li.appendChild(actions);
      elBookmarkList.appendChild(li);
    });
  }

  /* ==========================================================================
     التحكم في التشغيل الصوتي
     ========================================================================== */

  function loadChapter(index, options = {}) {
    const { autoplay = false, startAt = null, announceSwitch = false } = options;
    if (index < 0 || index >= chapters.length) return;

    state.currentIndex = index;
    const ch = getCurrentChapter();

    renderChapterContent(ch);
    renderChapterList();
    saveStorage();

    const targetTime =
      typeof startAt === "number"
        ? startAt
        : state.positions[ch.id] && state.positions[ch.id] < (ch.durationSeconds || 9999) - 5
          ? state.positions[ch.id]
          : 0;

    audio.src = ch.audioFile;
    audio.playbackRate = state.speed;
    audio.volume = state.volume;

    const applySeekAndPlay = () => {
      const maxDur = Number.isFinite(audio.duration) ? audio.duration : ch.durationSeconds;
      if (targetTime > 0 && targetTime < maxDur - 1) {
        audio.currentTime = targetTime;
      }
      updateTimeUI();
      if (autoplay) {
        playAudio();
      } else {
        updatePlayButtonUI(false);
      }
    };

    audio.addEventListener("loadedmetadata", applySeekAndPlay, { once: true });
    audio.load();

    if (announceSwitch) {
      window.Earcons.chapterSwitch();
      window.A11yManager.announce(`${ch.label}: ${ch.person}، ${ch.title}`);
    }
  }

  function playAudio() {
    if (!audio.src) {
      loadChapter(state.currentIndex, { autoplay: true });
      return;
    }
    audio.playbackRate = state.speed;
    audio
      .play()
      .then(() => {
        updatePlayButtonUI(true);
        window.Earcons.playStart();
        const ch = getCurrentChapter();
        window.A11yManager.announce(`جاري تشغيل ${ch.person}`, "polite", false);
        if (resumeBanner) resumeBanner.hidden = true;
      })
      .catch(() => {
        window.A11yManager.announce("تعذّر بدء التشغيل تلقائياً. اضغط زر التشغيل للمتابعة.", "assertive");
      });
  }

  function pauseAudio(silent = false) {
    audio.pause();
    updatePlayButtonUI(false);
    if (!silent) {
      window.Earcons.playPause();
      window.A11yManager.announce(`تم الإيقاف المؤقت عند ${formatArabicDuration(audio.currentTime)}`);
    }
  }

  function togglePlay() {
    if (audio.paused) playAudio();
    else pauseAudio();
  }

  function seekBy(deltaSeconds) {
    if (!audio.src) return;
    const dur = Number.isFinite(audio.duration) ? audio.duration : getCurrentChapter().durationSeconds;
    const next = Math.max(0, Math.min(dur, (audio.currentTime || 0) + deltaSeconds));
    audio.currentTime = next;
    updateTimeUI();
    window.Earcons.seekTick();
    window.A11yManager.announce(
      `${deltaSeconds > 0 ? "تقديم" : "تراجع"} ${Math.abs(deltaSeconds)} ثانية، الموضع الآن ${formatArabicDuration(next)}`
    );
  }

  function nextChapter(autoplay = true) {
    if (state.currentIndex < chapters.length - 1) {
      loadChapter(state.currentIndex + 1, { autoplay, startAt: 0, announceSwitch: true });
    } else {
      window.A11yManager.announce("أنت في الفصل الأخير من الكتاب.");
    }
  }

  function prevChapter(autoplay = true) {
    if (audio.currentTime > 6) {
      audio.currentTime = 0;
      updateTimeUI();
      window.A11yManager.announce("العودة إلى بداية الفصل الحالي.");
      return;
    }
    if (state.currentIndex > 0) {
      loadChapter(state.currentIndex - 1, { autoplay, startAt: 0, announceSwitch: true });
    } else {
      window.A11yManager.announce("أنت في الفصل الأول من الكتاب.");
    }
  }

  function setSpeed(newSpeed, announceIt = true) {
    const clamped = SPEEDS.reduce((prev, curr) =>
      Math.abs(curr - newSpeed) < Math.abs(prev - newSpeed) ? curr : prev
    );
    state.speed = clamped;
    audio.playbackRate = clamped;
    selectSpeed.value = String(clamped);
    saveStorage();
    if (announceIt) {
      window.A11yManager.announce(`سرعة القراءة الآن ${clamped} ضعف`);
    }
  }

  function adjustSpeedStep(delta) {
    const idx = SPEEDS.indexOf(state.speed);
    const nextIdx = Math.max(0, Math.min(SPEEDS.length - 1, (idx >= 0 ? idx : 1) + (delta > 0 ? 1 : -1)));
    setSpeed(SPEEDS[nextIdx], true);
  }

  function setSleepTimer(mode) {
    if (sleepInterval) {
      clearInterval(sleepInterval);
      sleepInterval = null;
    }

    if (mode === "off") {
      sleepMode = "off";
      window.A11yManager.announce("تم إيقاف مؤقت النوم.");
      return;
    }

    if (mode === "chapter") {
      sleepMode = "chapter";
      window.A11yManager.announce("سيتوقف التشغيل تلقائياً عند نهاية هذا الفصل.");
      return;
    }

    const mins = parseInt(mode, 10);
    if (Number.isFinite(mins) && mins > 0) {
      const targetMs = Date.now() + mins * 60 * 1000;
      sleepMode = targetMs;
      window.A11yManager.announce(`تم ضبط مؤقت النوم على ${mins} دقيقة.`);
      sleepInterval = setInterval(() => {
        if (typeof sleepMode === "number" && Date.now() >= sleepMode) {
          clearInterval(sleepInterval);
          sleepInterval = null;
          sleepMode = "off";
          selectSleep.value = "off";
          if (!audio.paused) {
            pauseAudio(true);
            window.A11yManager.announce("انتهى مؤقت النوم وتم إيقاف التشغيل. أتمنى لك راحة هانئة.", "assertive");
          }
        }
      }, 2000);
    }
  }

  function addBookmark(customNote = "") {
    const ch = getCurrentChapter();
    const sec = Math.floor(audio.currentTime || 0);
    const note = customNote.trim() || `مقتطف ملهم في ${ch.person}`;
    bookmarks.unshift({
      id: `bm-${Date.now()}`,
      chapterId: ch.id,
      time: sec,
      note,
    });
    saveBookmarks();
    renderBookmarks();
    window.Earcons.bookmarkSaved();
    window.A11yManager.announce(
      `تم حفظ علامة مرجعية في ${ch.person} عند ${formatArabicDuration(sec)}`,
      "assertive"
    );
  }

  function updateTimeUI() {
    const ch = getCurrentChapter();
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : ch.durationSeconds || 1;
    const cur = Math.min(dur, audio.currentTime || 0);

    elTimeCurrent.textContent = formatClock(cur);
    elTimeDuration.textContent = formatClock(dur);

    if (!isSeeking) {
      seekSlider.max = String(Math.floor(dur));
      seekSlider.value = String(Math.floor(cur));
      seekSlider.setAttribute(
        "aria-valuetext",
        `${formatArabicDuration(cur)} من أصل ${formatArabicDuration(dur)}`
      );
    }
  }

  /* ==========================================================================
     التبويبات + الأوامر الصوتية + اختصارات لوحة المفاتيح
     ========================================================================== */

  function setupTabs() {
    const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => {
          const selected = t === tab;
          t.setAttribute("aria-selected", selected ? "true" : "false");
          const panelId = t.getAttribute("aria-controls");
          const panel = document.getElementById(panelId);
          if (panel) panel.hidden = !selected;
        });
      });
    });
  }

  function handleVoiceCommand(cmd) {
    switch (cmd.type) {
      case "play":
        playAudio();
        break;
      case "pause":
        pauseAudio();
        break;
      case "next":
        nextChapter(true);
        break;
      case "prev":
        prevChapter(true);
        break;
      case "seek":
        seekBy(cmd.delta);
        break;
      case "speed":
        adjustSpeedStep(cmd.delta);
        break;
      case "bookmark":
        addBookmark("");
        break;
      case "chapterByIndex":
        loadChapter(cmd.index, { autoplay: true, startAt: 0, announceSwitch: true });
        break;
      default:
        break;
    }
  }

  function setupKeyboardShortcuts() {
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        window.A11yManager.closeAllModals();
        return;
      }

      const tag = (e.target && e.target.tagName ? e.target.tagName : "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.code) {
        case "Space":
          if (tag === "button" || tag === "a") return;
          e.preventDefault();
          togglePlay();
          break;
        case "KeyK":
          e.preventDefault();
          togglePlay();
          break;
        case "KeyJ":
          e.preventDefault();
          seekBy(-15);
          break;
        case "KeyL":
          e.preventDefault();
          seekBy(15);
          break;
        case "KeyN":
          e.preventDefault();
          nextChapter(true);
          break;
        case "KeyP":
          e.preventDefault();
          prevChapter(true);
          break;
        case "KeyB":
          e.preventDefault();
          addBookmark("");
          break;
        case "BracketRight":
          e.preventDefault();
          adjustSpeedStep(1);
          break;
        case "BracketLeft":
          e.preventDefault();
          adjustSpeedStep(-1);
          break;
        case "KeyV":
          e.preventDefault();
          window.A11yManager.toggleVoiceGuide();
          break;
        case "KeyM":
          e.preventDefault();
          window.A11yManager.toggleVoiceCommands();
          break;
        case "KeyT":
          e.preventDefault();
          window.A11yManager.cycleTheme();
          break;
        case "Slash":
          if (e.shiftKey) {
            e.preventDefault();
            window.A11yManager.openModal("modal-shortcuts");
          }
          break;
        case "KeyH":
          e.preventDefault();
          window.A11yManager.openModal("modal-shortcuts");
          break;
        default:
          break;
      }
    });
  }

  function populateCreditsAndDownloads() {
    const zipLink = document.getElementById("link-download-zip");
    if (zipLink) {
      zipLink.href = config.zipDownloadUrl;
      zipLink.download = config.zipFilename;
    }

    const creditsList = document.getElementById("credits-list");
    if (creditsList) {
      const items = [
        `عنوان المشروع: ${config.title} — ${config.subtitle}`,
        `نوع المشروع: ${config.credits.projectType}`,
        `التخصص: ${config.credits.department}`,
        config.credits.studentName,
        config.credits.supervisorName,
        config.credits.institution,
        config.credits.academicYear,
        `تقنية الصوت: ${config.voiceInfo.engine} — ${config.voiceInfo.note}`,
      ];
      creditsList.innerHTML = "";
      items.forEach((txt) => {
        const li = document.createElement("li");
        li.textContent = txt;
        creditsList.appendChild(li);
      });
    }
  }

  /* ==========================================================================
     أحداث مشغل الصوت والتهيئة الأولية
     ========================================================================== */

  function bindEvents() {
    btnPlay.addEventListener("click", togglePlay);
    btnPrev.addEventListener("click", () => prevChapter(true));
    btnNext.addEventListener("click", () => nextChapter(true));
    btnRewind.addEventListener("click", () => seekBy(-15));
    btnForward.addEventListener("click", () => seekBy(15));

    selectSpeed.addEventListener("change", () => {
      setSpeed(parseFloat(selectSpeed.value), true);
    });

    selectSleep.addEventListener("change", () => {
      setSleepTimer(selectSleep.value);
    });

    volumeSlider.addEventListener("input", () => {
      state.volume = parseFloat(volumeSlider.value);
      audio.volume = state.volume;
      volumeSlider.setAttribute("aria-valuetext", `${Math.round(state.volume * 100)} بالمائة`);
      saveStorage();
    });

    seekSlider.addEventListener("input", () => {
      isSeeking = true;
      elTimeCurrent.textContent = formatClock(parseFloat(seekSlider.value));
    });

    seekSlider.addEventListener("change", () => {
      const target = parseFloat(seekSlider.value);
      audio.currentTime = target;
      isSeeking = false;
      updateTimeUI();
      window.A11yManager.announce(`تم الانتقال إلى ${formatArabicDuration(target)}`);
    });

    btnBookmarkQuick.addEventListener("click", () => addBookmark(""));

    formBookmark.addEventListener("submit", (e) => {
      e.preventDefault();
      addBookmark(inputBookmarkNote.value);
      inputBookmarkNote.value = "";
    });

    audio.addEventListener("timeupdate", () => {
      updateTimeUI();
      const ch = getCurrentChapter();
      const sec = Math.floor(audio.currentTime || 0);
      if (sec !== lastSavedSecond && sec % 2 === 0) {
        lastSavedSecond = sec;
        state.positions[ch.id] = sec;
        saveStorage();
      }
    });

    audio.addEventListener("ended", () => {
      const ch = getCurrentChapter();
      if (!state.completed.includes(ch.id)) {
        state.completed.push(ch.id);
      }
      state.positions[ch.id] = 0;
      saveStorage();
      renderChapterList();

      if (sleepMode === "chapter") {
        sleepMode = "off";
        selectSleep.value = "off";
        updatePlayButtonUI(false);
        window.A11yManager.announce(`انتهى فصل ${ch.person} وتم إيقاف التشغيل حسب مؤقت النوم.`, "assertive");
        return;
      }

      if (state.currentIndex < chapters.length - 1) {
        window.A11yManager.announce(`انتهى فصل ${ch.person}. جاري الانتقال إلى الفصل التالي.`);
        nextChapter(true);
      } else {
        updatePlayButtonUI(false);
        window.A11yManager.announce("تهانينا، لقد أتممت الاستماع إلى كتاب بصيرة تتحدى الظلام كاملاً!", "assertive");
      }
    });

    btnResumeNow?.addEventListener("click", () => {
      resumeBanner.hidden = true;
      playAudio();
    });

    btnDismissResume?.addEventListener("click", () => {
      resumeBanner.hidden = true;
    });
  }

  function init() {
    loadStorage();
    window.A11yManager.init(handleVoiceCommand);
    populateCreditsAndDownloads();
    setupTabs();
    setupKeyboardShortcuts();
    bindEvents();

    selectSpeed.value = String(state.speed);
    volumeSlider.value = String(state.volume);

    const ch = getCurrentChapter();
    const savedSec = state.positions[ch.id] || 0;
    if (savedSec > 5) {
      resumeDetail.textContent = `${ch.label}: ${ch.person} — عند الدقيقة ${formatClock(savedSec)}`;
      resumeBanner.hidden = false;
    }

    renderBookmarks();
    loadChapter(state.currentIndex, { autoplay: false, startAt: savedSec, announceSwitch: false });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
