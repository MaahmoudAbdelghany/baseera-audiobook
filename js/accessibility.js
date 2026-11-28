/**
 * وحدة إمكانية الوصول (Accessibility Manager)
 * - إعلانات ARIA Live متوافقة مع قارئات الشاشة (NVDA / VoiceOver / TalkBack)
 * - التحكم في المظهر البصري (داكن دافئ / تباين عالٍ AAA / نهاري)
 * - إدارة النوافذ المنبثقة بتركيز واضح
 */
window.A11yManager = (function () {
  const STORAGE_KEYS = {
    theme: "baseera_theme",
  };

  const THEMES = [
    { id: "dark", label: "الوضع الداكن الدافئ" },
    { id: "high-contrast", label: "وضع التباين العالي لضعاف البصر" },
    { id: "light", label: "الوضع النهاري الدافئ" },
  ];

  let livePoliteEl = null;
  let liveAssertiveEl = null;
  let lastFocusedBeforeModal = null;
  let currentThemeIndex = 0;

  function announce(message, priority = "polite") {
    const target = priority === "assertive" ? liveAssertiveEl : livePoliteEl;
    if (target) {
      target.textContent = "";
      window.setTimeout(() => {
        target.textContent = message;
      }, 30);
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

  function openModal(modalId) {
    const backdrop = document.getElementById(modalId);
    if (!backdrop) return;
    lastFocusedBeforeModal = document.activeElement;
    backdrop.hidden = false;

    const closeBtn = backdrop.querySelector("[data-close-modal]");
    if (closeBtn) closeBtn.focus();

    announce("تم فتح نافذة المعلومات.");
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

  function init() {
    livePoliteEl = document.getElementById("a11y-live-polite");
    liveAssertiveEl = document.getElementById("a11y-live-assertive");

    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || "dark";
    applyTheme(savedTheme, true);

    document.getElementById("btn-theme")?.addEventListener("click", cycleTheme);
    document.getElementById("btn-about")?.addEventListener("click", () => openModal("modal-about"));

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

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeAllModals();
      }
    });
  }

  return {
    init,
    announce,
    cycleTheme,
    openModal,
    closeAllModals,
  };
})();
