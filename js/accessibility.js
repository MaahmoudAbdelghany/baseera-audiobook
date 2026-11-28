/**
 * وحدة إمكانية الوصول (Accessibility Manager)
 * - إعلانات ARIA Live متوافقة مع قارئات الشاشة (NVDA / VoiceOver / TalkBack)
 * - وضع «المرشد الصوتي» الاختياري (معطّل افتراضياً حتى لا يتعارض مع قارئات الشاشة)
 * - وضع «الأوامر الصوتية بالعربية» الاختياري عبر Web Speech API
 * - التحكم في المظهر البصري (داكن دافئ / تباين عالٍ AAA / نهاري) وحجم الخط
 * - إدارة النوافذ المنبثقة بتركيز محصور (Focus Trap)
 */
window.A11yManager = (function () {
  const STORAGE_KEYS = {
    theme: "baseera_theme",
    scale: "baseera_font_scale",
    voiceGuide: "baseera_voice_guide",
    earcons: "baseera_earcons",
  };

  const THEMES = [
    { id: "dark", label: "الوضع الداكن الدافئ" },
    { id: "high-contrast", label: "وضع التباين العالي لضعاف البصر" },
    { id: "light", label: "الوضع النهاري الدافئ" },
  ];

  let livePoliteEl = null;
  let liveAssertiveEl = null;
  let voiceGuideEnabled = false;
  let voiceCmdActive = false;
  let recognition = null;
  let commandHandler = null;
  let lastFocusedBeforeModal = null;

  let currentThemeIndex = 0;
  let currentScale = 1.0;

  function announce(message, priority = "polite", speakIfGuideOn = true) {
    const target = priority === "assertive" ? liveAssertiveEl : livePoliteEl;
    if (target) {
      target.textContent = "";
      window.setTimeout(() => {
        target.textContent = message;
      }, 30);
    }
    if (speakIfGuideOn && voiceGuideEnabled) {
      speakArabic(message);
    }
  }

  function speakArabic(text) {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ar-EG";
      utter.rate = 1.02;
      const voices = window.speechSynthesis.getVoices();
      const arVoice =
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ar-eg")) ||
        voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ar"));
      if (arVoice) utter.voice = arVoice;
      window.speechSynthesis.speak(utter);
    } catch (_) {
      // Ignore synthesis errors gracefully
    }
  }

  function applyTheme(themeId, silent = false) {
    const idx = THEMES.findIndex((t) => t.id === themeId);
    currentThemeIndex = idx >= 0 ? idx : 0;
    const theme = THEMES[currentThemeIndex];

    if (theme.id === "dark") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.setAttribute("data-theme", theme.id);
    }

    localStorage.setItem(STORAGE_KEYS.theme, theme.id);

    const btn = document.getElementById("btn-theme");
    if (btn) {
      const labelSpan = btn.querySelector(".btn-label");
      if (labelSpan) {
        labelSpan.textContent =
          theme.id === "dark"
            ? "المظهر: داكن"
            : theme.id === "high-contrast"
              ? "المظهر: تباين عالٍ"
              : "المظهر: نهاري";
      }
      btn.setAttribute("aria-label", `تبديل المظهر البصري، الحالي: ${theme.label}`);
    }

    if (!silent) {
      announce(`تم التبديل إلى ${theme.label}`);
    }
  }

  function cycleTheme() {
    const next = THEMES[(currentThemeIndex + 1) % THEMES.length];
    applyTheme(next.id, false);
  }

  function applyFontScale(scale, silent = false) {
    currentScale = Math.max(0.9, Math.min(1.5, Math.round(scale * 100) / 100));
    document.documentElement.style.setProperty("--base-scale", String(currentScale));
    localStorage.setItem(STORAGE_KEYS.scale, String(currentScale));

    const pct = Math.round(currentScale * 100);
    if (!silent) {
      announce(`حجم الخط الآن ${pct} بالمائة`);
    }
  }

  function setVoiceGuide(enabled, silent = false) {
    voiceGuideEnabled = Boolean(enabled);
    localStorage.setItem(STORAGE_KEYS.voiceGuide, voiceGuideEnabled ? "1" : "0");

    const btn = document.getElementById("btn-voice-guide");
    if (btn) {
      btn.setAttribute("aria-pressed", voiceGuideEnabled ? "true" : "false");
    }

    if (!silent) {
      if (voiceGuideEnabled) {
        announce(
          "تم تفعيل المرشد الصوتي المدمج. سأعلن لك عن كل إجراء تقوم به داخل المنصة.",
          "assertive",
          true
        );
      } else {
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        announce("تم إيقاف المرشد الصوتي المدمج.", "polite", false);
      }
    }
  }

  function setEarconsEnabled(enabled, silent = false) {
    const isOn = Boolean(enabled);
    window.Earcons.setEnabled(isOn);
    localStorage.setItem(STORAGE_KEYS.earcons, isOn ? "1" : "0");
    const btn = document.getElementById("btn-earcons");
    if (btn) {
      btn.setAttribute("aria-pressed", isOn ? "true" : "false");
    }
    if (!silent) {
      announce(isOn ? "تم تفعيل النغمات الإرشادية اللطيفة" : "تم كتم النغمات الإرشادية");
    }
  }

  function updateVoiceStatusBar(visible, text, listening = false) {
    const bar = document.getElementById("voice-status-bar");
    const textEl = document.getElementById("voice-status-text");
    if (!bar || !textEl) return;
    bar.hidden = !visible;
    bar.classList.toggle("listening", listening);
    if (text) textEl.textContent = text;
  }

  function normalizeArabic(str) {
    return str
      .trim()
      .toLowerCase()
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[\u064B-\u065F]/g, "");
  }

  function processVoiceTranscript(rawTranscript) {
    const text = normalizeArabic(rawTranscript);
    updateVoiceStatusBar(true, `سمعت الأمر: «${rawTranscript}»`, true);

    if (!commandHandler) return;

    if (/(شغل|ابدا|استمع|تشغيل|استئناف|كمل)/.test(text)) {
      commandHandler({ type: "play" });
    } else if (/(توقف|ايقاف|وقف|اسكت|صمت|توقف مؤقت)/.test(text)) {
      commandHandler({ type: "pause" });
    } else if (/(التالي|بعده|القصة التالية|الفصل التالي|الجاي)/.test(text)) {
      commandHandler({ type: "next" });
    } else if (/(السابق|قبله|القصة السابقة|الفصل السابق)/.test(text)) {
      commandHandler({ type: "prev" });
    } else if (/(قدم|تقديم|قدام)/.test(text)) {
      commandHandler({ type: "seek", delta: 15 });
    } else if (/(رجع|ارجع|تراجع|وراء)/.test(text)) {
      commandHandler({ type: "seek", delta: -15 });
    } else if (/(اسرع|زود السرعه|سرع)/.test(text)) {
      commandHandler({ type: "speed", delta: 0.25 });
    } else if (/(ابطا|بطئ|قلل السرعه|ابطأ)/.test(text)) {
      commandHandler({ type: "speed", delta: -0.25 });
    } else if (/(علامه|احفظ|مرجعيه)/.test(text)) {
      commandHandler({ type: "bookmark" });
    } else if (/(مقدمه)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 0 });
    } else if (/(خاتمه)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 11 });
    } else if (/(طه حسين)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 1 });
    } else if (/(برايل|لويس)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 2 });
    } else if (/(هيلين|كيلر)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 3 });
    } else if (/(عمار|الشريعي)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 4 });
    } else if (/(رفعت|محمد رفعت)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 5 });
    } else if (/(المعري|ابو العلاء)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 6 });
    } else if (/(ايفرست|اريك|فاينماير)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 7 });
    } else if (/(ستيفي|وندر)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 8 });
    } else if (/(كريستين|الطاهيه)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 9 });
    } else if (/(هابن|جيرما|هارفارد)/.test(text)) {
      commandHandler({ type: "chapterByIndex", index: 10 });
    } else {
      announce(`لم أتعرّف على الأمر «${rawTranscript}». جرب قول: شغّل، توقف، التالي، السابق، أسرع، أو اسم الشخصية.`);
    }
  }

  function toggleVoiceCommands() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = document.getElementById("btn-voice-cmd");

    if (!SpeechRec) {
      announce(
        "ميزة الأوامر الصوتية تحتاج متصفح كروم أو إيدج حديث مع سماح الميكروفون. يمكنك استخدام اختصارات لوحة المفاتيح بدلاً منها.",
        "assertive"
      );
      updateVoiceStatusBar(
        true,
        "المتصفح الحالي لا يدعم الأوامر الصوتية تلقائياً — يمكنك استخدام اختصارات لوحة المفاتيح (اضغط ؟ لعرض الدليل).",
        false
      );
      return;
    }

    if (voiceCmdActive) {
      voiceCmdActive = false;
      if (recognition) {
        try {
          recognition.stop();
        } catch (_) {}
      }
      if (btn) btn.setAttribute("aria-pressed", "false");
      window.Earcons.micOff();
      updateVoiceStatusBar(false, "", false);
      announce("تم إيقاف الاستماع للأوامر الصوتية.");
      return;
    }

    recognition = new SpeechRec();
    recognition.lang = "ar-EG";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      voiceCmdActive = true;
      if (btn) btn.setAttribute("aria-pressed", "true");
      window.Earcons.micOn();
      updateVoiceStatusBar(
        true,
        "الأوامر الصوتية مفعّلة — قل: «شغّل»، «توقف»، «التالي»، «السابق»، «قدّم»، «ارجع»، «علامة»، أو اسم الشخصية.",
        true
      );
      announce("الأوامر الصوتية العربية مفعّلة الآن. يمكنك قول شغّل أو توقف أو التالي أو اسم أي شخصية.", "assertive");
    };

    recognition.onresult = (event) => {
      const latest = event.results[event.results.length - 1];
      if (latest && latest[0] && latest[0].transcript) {
        processVoiceTranscript(latest[0].transcript);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        voiceCmdActive = false;
        if (btn) btn.setAttribute("aria-pressed", "false");
        updateVoiceStatusBar(true, "يرجى السماح بالوصول إلى الميكروفون لتفعيل الأوامر الصوتية.", false);
        announce("تعذّر الوصول إلى الميكروفون. يرجى منح الإذن من المتصفح.", "assertive");
      }
    };

    recognition.onend = () => {
      if (voiceCmdActive) {
        try {
          recognition.start();
        } catch (_) {
          voiceCmdActive = false;
          if (btn) btn.setAttribute("aria-pressed", "false");
          updateVoiceStatusBar(false, "", false);
        }
      }
    };

    try {
      recognition.start();
    } catch (_) {
      announce("تعذّر تشغيل الأوامر الصوتية حالياً.", "assertive");
    }
  }

  function openModal(modalId) {
    const backdrop = document.getElementById(modalId);
    if (!backdrop) return;
    lastFocusedBeforeModal = document.activeElement;
    backdrop.hidden = false;

    const closeBtn = backdrop.querySelector("[data-close-modal]");
    if (closeBtn) closeBtn.focus();

    announce("تم فتح نافذة الحوار. اضغط مفتاح Escape للإغلاق.");
  }

  function closeModal(modalId) {
    const backdrop = document.getElementById(modalId);
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
    }
    announce("تم إغلاق النافذة.");
  }

  function closeAllModals() {
    document.querySelectorAll(".modal-backdrop:not([hidden])").forEach((el) => {
      closeModal(el.id);
    });
  }

  function init(onVoiceCommand) {
    commandHandler = onVoiceCommand;
    livePoliteEl = document.getElementById("a11y-live-polite");
    liveAssertiveEl = document.getElementById("a11y-live-assertive");

    // استعادة التفضيلات المحفوظة
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || "dark";
    applyTheme(savedTheme, true);

    const savedScale = parseFloat(localStorage.getItem(STORAGE_KEYS.scale) || "1");
    applyFontScale(Number.isFinite(savedScale) ? savedScale : 1, true);

    const savedGuide = localStorage.getItem(STORAGE_KEYS.voiceGuide) === "1";
    setVoiceGuide(savedGuide, true);

    const savedEarcons = localStorage.getItem(STORAGE_KEYS.earcons);
    setEarconsEnabled(savedEarcons === null ? true : savedEarcons === "1", true);

    // ربط الأزرار
    document.getElementById("btn-theme")?.addEventListener("click", cycleTheme);
    document.getElementById("btn-font-inc")?.addEventListener("click", () => applyFontScale(currentScale + 0.1));
    document.getElementById("btn-font-dec")?.addEventListener("click", () => applyFontScale(currentScale - 0.1));
    document.getElementById("btn-voice-guide")?.addEventListener("click", () => setVoiceGuide(!voiceGuideEnabled));
    document.getElementById("btn-voice-cmd")?.addEventListener("click", toggleVoiceCommands);
    document.getElementById("btn-stop-voice-cmd")?.addEventListener("click", () => {
      if (voiceCmdActive) toggleVoiceCommands();
      else updateVoiceStatusBar(false, "", false);
    });
    document.getElementById("btn-earcons")?.addEventListener("click", () => {
      setEarconsEnabled(!window.Earcons.isEnabled());
    });
    document.getElementById("btn-shortcuts")?.addEventListener("click", () => openModal("modal-shortcuts"));
    document.getElementById("btn-about")?.addEventListener("click", () => openModal("modal-about"));

    // إغلاق النوافذ
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modal = btn.closest(".modal-backdrop");
        if (modal) closeModal(modal.id);
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });
  }

  return {
    init,
    announce,
    cycleTheme,
    toggleVoiceGuide: () => setVoiceGuide(!voiceGuideEnabled),
    toggleVoiceCommands,
    openModal,
    closeAllModals,
  };
})();
