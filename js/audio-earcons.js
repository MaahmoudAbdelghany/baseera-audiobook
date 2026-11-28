/**
 * نغمات إرشادية صوتية لطيفة (Accessibility Earcons)
 * تُستخدم لتأكيد الإجراءات الفورية للمستمع الكفيف دون مقاطعة قارئ الشاشة،
 * ويمكن كتمها أو تفعيلها في أي وقت.
 */
window.Earcons = (function () {
  let ctx = null;
  let enabled = true;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, startOffset, duration, gainVal = 0.09) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac) return;

    const now = ac.currentTime + startOffset;
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    setEnabled(val) {
      enabled = Boolean(val);
    },
    isEnabled() {
      return enabled;
    },
    playStart() {
      playTone(440, 0, 0.14, 0.08);
      playTone(554.37, 0.09, 0.18, 0.08);
    },
    playPause() {
      playTone(493.88, 0, 0.14, 0.08);
      playTone(392.0, 0.09, 0.18, 0.08);
    },
    chapterSwitch() {
      playTone(392.0, 0, 0.11, 0.07);
      playTone(523.25, 0.08, 0.16, 0.07);
    },
    bookmarkSaved() {
      playTone(523.25, 0, 0.1, 0.08);
      playTone(659.25, 0.08, 0.1, 0.08);
      playTone(783.99, 0.16, 0.2, 0.08);
    },
    seekTick() {
      playTone(587.33, 0, 0.07, 0.05);
    },
    micOn() {
      playTone(659.25, 0, 0.14, 0.08);
    },
    micOff() {
      playTone(349.23, 0, 0.14, 0.07);
    },
  };
})();
