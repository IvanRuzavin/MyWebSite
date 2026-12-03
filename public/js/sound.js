/* Sound for the site, all synthesised with the Web Audio API (no audio files).
 *
 *   intro effects   plug, touch pad, power-up hum, terminal typing, bus data, Wi-Fi chime, portal whoosh
 *   ambient music   a slow generative pad in D (D - Bm - G - A) with sparse echoing plucks, for the main page
 *
 * One switch for both: the speaker buttons ([data-sound-toggle]); the choice is kept in localStorage "sound".
 * Browsers only allow audio after a click or key press, so the context starts on the first one. */
"use strict";

(function () {
  const KEY = "sound";
  const saved = (() => { try { return localStorage.getItem(KEY); } catch (_) { return null; } })();
  let enabled = saved !== "off";
  let wantAmbient = false; // the main page is showing (intro finished, or skipped by a returning visitor)
  let ctx = null, master, sfxBus, musicBus, verb, echo, noiseBuf;
  let amb = null, hum = null, lastKey = 0, meter = null;

  /* ------------------------------------------------------------ graph */
  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 1 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    meter = ctx.createAnalyser(); // read by Sound.state, for checking that something plays
    comp.connect(meter);
    sfxBus = gain(0.6, master);
    musicBus = gain(0, master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // reverb: a decaying noise impulse
    verb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
    }
    verb.buffer = ir;
    verb.connect(gain(0.4, master));

    // echo with feedback
    echo = ctx.createDelay(1.5);
    echo.delayTime.value = 0.36;
    const fb = gain(0.38, echo);
    echo.connect(fb);
    echo.connect(gain(0.45, master));
    echo.connect(verb);
    return ctx;
  }
  function gain(v, to) {
    const g = ctx.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  }
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const rnd = (a, b) => a + Math.random() * (b - a);

  // one enveloped oscillator; f2 slides the pitch, lp = [from, to] sweeps a low-pass
  function tone({ f, f2, type = "sine", t = 0, a = 0.005, d = 0.2, v = 0.2, out = sfxBus, send, lp, detune = 0 }) {
    const at = ctx.currentTime + t;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + a + d);
    o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
    let node = o;
    if (lp) {
      const fl = ctx.createBiquadFilter();
      fl.type = "lowpass";
      fl.frequency.setValueAtTime(lp[0], at);
      fl.frequency.exponentialRampToValueAtTime(lp[1], at + a + d);
      o.connect(fl);
      node = fl;
    }
    node.connect(g).connect(out);
    if (send) for (const s of [].concat(send)) g.connect(s);
    o.start(at);
    o.stop(at + a + d + 0.05);
  }
  // filtered noise burst; f2 sweeps the filter
  function noise({ t = 0, a = 0.002, d = 0.05, v = 0.2, type = "highpass", f = 2000, f2, q = 0.7, out = sfxBus, send }) {
    const at = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f, at);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, at + a + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
    src.connect(fl).connect(g).connect(out);
    if (send) for (const s of [].concat(send)) g.connect(s);
    src.start(at, Math.random() * 0.5);
    src.stop(at + a + d + 0.05);
  }

  /* ------------------------------------------------------------ intro effects */
  const SFX = {
    slide: () => noise({ type: "bandpass", f: 500, f2: 1600, q: 1.4, a: 0.25, d: 0.6, v: 0.07 }),
    plug() {
      noise({ f: 3200, d: 0.025, v: 0.5 });
      noise({ t: 0.045, f: 4200, d: 0.02, v: 0.3 });
      tone({ f: 140, f2: 55, d: 0.1, v: 0.45 });
    },
    led: () => tone({ f: 2400, type: "square", d: 0.04, v: 0.035 }),
    touch() {
      tone({ f: 1047, d: 0.12, v: 0.22 });
      tone({ f: 1568, t: 0.09, d: 0.3, v: 0.2, send: verb });
    },
    power() {
      tone({ f: 45, f2: 110, type: "sawtooth", a: 0.05, d: 1.3, v: 0.16, lp: [150, 1800] });
      noise({ type: "bandpass", f: 300, f2: 2500, q: 0.9, a: 0.4, d: 0.9, v: 0.05, send: verb });
    },
    chase() {
      for (let i = 0; i < 16; i++) tone({ f: 700 * Math.pow(2, i / 8), type: "square", t: i * 0.045, d: 0.03, v: 0.022 });
    },
    boot() {
      [523.25, 659.25, 783.99, 987.77].forEach((f, i) => tone({ f, t: i * 0.06, a: 0.02, d: 1.6, v: 0.05, send: verb }));
    },
    enter: () => tone({ f: 330, type: "triangle", d: 0.05, v: 0.05 }),
    ok() {
      tone({ f: 659.25, d: 0.14, v: 0.12 });
      tone({ f: 987.77, t: 0.1, d: 0.4, v: 0.11, send: echo });
    },
    // bursts of bus traffic: I2C slower and lower than SPI
    data(bus = "i2c") {
      const spi = bus === "spi", n = spi ? 22 : 14, step = spi ? 0.03 : 0.05;
      for (let i = 0; i < n; i++) tone({ f: spi ? rnd(1800, 3600) : rnd(900, 2000), type: "square", t: i * step, d: step * 0.55, v: 0.025 });
    },
    wifi() {
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone({ f, type: "triangle", t: i * 0.09, d: 0.7, v: 0.1, send: [echo, verb] }));
    },
    portal() {
      noise({ type: "bandpass", f: 250, f2: 5000, q: 1.2, a: 1.2, d: 1.2, v: 0.18, send: verb });
      tone({ f: 160, f2: 1400, a: 1.4, d: 0.8, v: 0.08, send: verb });
      tone({ f: 90, f2: 38, t: 1.9, a: 0.01, d: 1.2, v: 0.3 });
    },
  };

  function sfx(name, ...args) {
    if (!enabled || !init() || !SFX[name]) return;
    SFX[name](...args);
  }
  // one soft tick per terminal character, at most every 30 ms
  function key() {
    if (!enabled || !init()) return;
    const now = performance.now();
    if (now - lastKey < 30) return;
    lastKey = now;
    noise({ f: rnd(2500, 4500), d: 0.012, v: 0.07 });
  }
  // the board's mains hum while it is powered
  function humOn(on) {
    if (!init()) return;
    const t = ctx.currentTime;
    if (on && !hum) {
      const g = gain(0.0001, sfxBus), lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 320;
      lp.connect(g);
      const oscs = [[50, "sine"], [100, "triangle"], [150, "sine"]].map(([f, type]) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        o.connect(lp);
        o.start();
        return o;
      });
      g.gain.exponentialRampToValueAtTime(0.03, t + 1.2);
      hum = { g, oscs };
    } else if (!on && hum) {
      const h = hum;
      hum = null;
      h.g.gain.cancelScheduledValues(t);
      h.g.gain.setValueAtTime(h.g.gain.value, t);
      h.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      h.oscs.forEach((o) => o.stop(t + 0.9));
    }
  }

  /* ------------------------------------------------------------ ambient music */
  const CHORDS = [
    [38, 57, 62, 64, 66, 69], // D  (add9)
    [35, 54, 59, 61, 62, 66], // Bm (add9)
    [31, 55, 59, 62, 64, 66], // G  (maj7, 6)
    [33, 52, 57, 59, 61, 64], // A  (add9)
  ];
  const BAR = 9; // seconds per chord

  function padChord(notes, at) {
    const fl = ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = 650;
    fl.Q.value = 0.6;
    const lfo = ctx.createOscillator(), lfoG = gain(260);
    lfo.frequency.value = 0.08;
    lfo.connect(lfoG).connect(fl.frequency);
    // fades in over the end of the previous chord and out over the start of the next, so there is no gap
    const g = ctx.createGain(), peak = 0.028;
    g.gain.setValueAtTime(0.0001, at - 2);
    g.gain.exponentialRampToValueAtTime(peak, at + 1.5);
    g.gain.setValueAtTime(peak, at + BAR - 1);
    g.gain.exponentialRampToValueAtTime(0.0001, at + BAR + 3.5);
    fl.connect(g);
    g.connect(musicBus);
    g.connect(verb);
    const end = at + BAR + 3.6;
    notes.forEach((m, i) => {
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = i === 0 ? "sine" : "triangle";
        o.frequency.value = hz(m);
        o.detune.value = det;
        o.connect(i === 0 ? gain(1.6, fl) : fl);
        o.start(at - 2);
        o.stop(end);
      }
    });
    lfo.start(at - 2);
    lfo.stop(end);
  }
  function pluck(notes, at) {
    const m = notes[1 + Math.floor(Math.random() * (notes.length - 1))] + (Math.random() < 0.6 ? 12 : 24);
    const t = at - ctx.currentTime;
    tone({ f: hz(m), type: "sine", t, a: 0.01, d: 2.4, v: 0.05, out: musicBus, send: [echo, verb] });
    tone({ f: hz(m) * 2, type: "sine", t, a: 0.01, d: 0.6, v: 0.012, out: musicBus });
  }

  function ambientStart() {
    if (amb || !enabled || !init()) return;
    const t0 = ctx.currentTime + 2.1;
    const now = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setValueAtTime(Math.max(musicBus.gain.value, 0.0001), now);
    musicBus.gain.exponentialRampToValueAtTime(0.6, now + 6);
    const st = { bar: 0, nextBar: t0, nextPluck: t0 + 4 };
    st.timer = setInterval(() => {
      const now = ctx.currentTime;
      if (now + 2.6 >= st.nextBar) {
        padChord(CHORDS[st.bar % CHORDS.length], st.nextBar);
        st.cur = CHORDS[st.bar % CHORDS.length];
        st.bar++;
        st.nextBar += BAR;
      }
      if (st.cur && now + 0.3 >= st.nextPluck) {
        pluck(st.cur, st.nextPluck);
        st.nextPluck += rnd(1.4, 3.6);
      }
    }, 200);
    amb = st;
  }
  function ambientStop() {
    if (!amb || !ctx) return;
    const st = amb, t = ctx.currentTime;
    amb = null;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(Math.max(musicBus.gain.value, 0.0001), t);
    musicBus.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    setTimeout(() => clearInterval(st.timer), 1600);
  }
  function ambient(on) {
    wantAmbient = on;
    if (on) ambientStart(); else ambientStop();
  }

  /* ------------------------------------------------------------ switch */
  function render() {
    document.querySelectorAll("[data-sound-toggle]").forEach((b) => {
      b.setAttribute("aria-pressed", String(enabled));
      b.title = enabled ? "Sound on: click to mute" : "Sound off: click to turn on";
    });
  }
  function set(on) {
    enabled = on;
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (_) { /* private mode */ }
    render();
    if (!init()) return;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), t);
    if (on) {
      ctx.resume();
      master.gain.exponentialRampToValueAtTime(1, t + 0.3);
      if (wantAmbient) ambientStart();
    } else {
      master.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      ambientStop();
      humOn(false);
    }
  }

  // the first click or key press anywhere may start audio
  function unlock() {
    if (!enabled || !init()) return;
    if (ctx.state !== "running") ctx.resume();
    if (wantAmbient) ambientStart();
  }
  addEventListener("pointerdown", unlock, true);
  addEventListener("keydown", unlock, true);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (enabled) ctx.resume();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sound-toggle]");
    if (b) set(!enabled);
  });
  document.addEventListener("DOMContentLoaded", () => {
    render();
    // a returning visitor who skips the intro gets the music only if they switched it on themselves
    if (document.documentElement.classList.contains("skip-boot") && saved === "on") wantAmbient = true;
  });

  function level() {
    if (!meter) return 0;
    const a = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(a);
    return Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  }

  window.Sound = {
    sfx, key, hum: humOn, ambient,
    get on() { return enabled; },
    get state() { return { ctx: ctx ? ctx.state : "none", ambient: !!amb, hum: !!hum, level: +level().toFixed(4) }; },
  };
})();
