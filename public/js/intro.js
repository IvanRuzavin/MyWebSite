/* Boot intro: a UNI-DS v8 board lies on the table. Plug in USB-C, press POWER, and the camera follows the
 * copper: power rail -> MCU card (clock and memory init) -> I2C to the EEPROM click on mikroBUS 1 (Wi-Fi
 * credentials) -> back to the MCU -> SPI to the Wi-Fi click on mikroBUS 2 (connect) -> out through the
 * Wi-Fi waves, into the site.
 *
 * Plain SVG. Geometry is in millimetres on the board (origin top-left, y down) and follows the board model
 * from the Computer Graphics project. The board is drawn mirrored left-to-right (#board flips it, every label
 * is flipped back so it stays readable); camera targets are in world coordinates, so their x goes through X().
 * The camera is an SVG transform (pan, zoom, rotate) plus a CSS perspective tilt of the whole <svg>. */
"use strict";

(function () {
  const ABORT = new Error("intro aborted");
  const CLICK_PCB = ["#14803A", "#0B5A27"]; // Click board PCB gradient (light, dark)

  /* ------------------------------------------------------------ geometry (mm) */
  const BOARD = { w: 295, h: 237 };
  const MB = [1, 2, 3, 4, 5].map((i) => ({ i, cx: 140.8 - (i - 1) * 30.4, cy: 52 })); // mikroBUS 1 is next to the debugger
  const MCU = { x: 117.5, y: 159, w: 60, h: 60, cx: 147.5, cy: 189 };
  const RECEPT = { x: 288, y: 18, w: 8, h: 9, cx: 292, cy: 22.5 }; // power USB-C on the right edge
  const PAD = { cx: 277, cy: 22.5 }; // capacitive POWER touch pad, next to the power USB-C
  const EEP = { cx: 140.8, cy: 52, w: 28.6, h: 25.4 }; // S-size click
  const WIFI = { cx: 110.4, cy: 43.5, w: 28.6, h: 42.9 }; // M-size click
  const ANT = { x: 110.4, y: 33.2 };
  const TFT = { x: 96, y: 74, w: 112, h: 69 };
  const LCD = { x: 8, y: 74, w: 72, h: 36 };

  const RAIL = [[291, 27], [291, 31], [286, 36], [272, 36], [268, 40], [268, 128], [250, 146], [182, 146], [172, 156], [172, 162]];
  const I2C = [[152, 162], [152, 122], [146, 116], [146, 72], [150, 68], [150, 58]];
  const SPI = [[128, 162], [128, 115], [103, 90], [103, 58]];

  // the board is mirrored left-to-right: board x -> world x
  const X = (x) => BOARD.w - x;
  const MIR = (pts) => pts.map(([x, y]) => [X(x), y]);
  const W_RAIL = MIR(RAIL), W_I2C = MIR(I2C), W_SPI = MIR(SPI);

  /* ------------------------------------------------------------ small helpers */
  const $ = (s, el = document) => el.querySelector(s);
  const f = (n) => +n.toFixed(2);
  const rect = (x, y, w, h, a = "") => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${a}/>`;
  const circ = (cx, cy, r, a = "") => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" ${a}/>`;
  // Inside the mirrored board every label is flipped back around its anchor so it reads normally. The anchor
  // swaps (start <-> end), so the label covers the mirror image of the area it had. Rotated labels are centred
  // (text-anchor middle) and flip around the middle of their glyph height.
  let flipText = false;
  const text = (x, y, s, a = "") => {
    if (flipText) {
      const fs = +((a.match(/font-size="([\d.]+)"/) || [0, 2])[1]);
      const tr = /transform="([^"]*)"/.exec(a);
      const m = `matrix(-1 0 0 1 ${f(2 * (tr ? x - 0.35 * fs : x))} 0)`;
      if (!tr) {
        const an = /text-anchor="(\w+)"/.exec(a);
        if (!an) a += ` text-anchor="end"`;
        else if (an[1] !== "middle") a = a.replace(an[0], `text-anchor="${an[1] === "end" ? "start" : "end"}"`);
      }
      a = tr ? a.replace(tr[0], `transform="${m} ${tr[1]}"`) : `${a} transform="${m}"`;
    }
    return `<text x="${f(x)}" y="${f(y)}" ${a}>${s}</text>`;
  };
  const pathD = (pts) => "M" + pts.map((p) => `${f(p[0])} ${f(p[1])}`).join("L");
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const easeSine = (k) => -(Math.cos(Math.PI * k) - 1) / 2;
  const easeIn = (k) => k * k * k;

  // seeded random, so the wood grain is the same on every visit
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // parallel copy of a polyline, d mm to the left of the direction of travel
  function offsetLine(pts, d) {
    const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); return [-dy / L, dx / L]; };
    return pts.map((p, i) => {
      let n;
      if (i === 0) n = nrm(pts[0], pts[1]);
      else if (i === pts.length - 1) n = nrm(pts[i - 1], pts[i]);
      else {
        const a = nrm(pts[i - 1], pts[i]), b = nrm(pts[i], pts[i + 1]);
        let mx = a[0] + b[0], my = a[1] + b[1];
        const L = Math.hypot(mx, my); mx /= L; my /= L;
        const c = mx * a[0] + my * a[1];
        n = [mx / c, my / c];
      }
      return [p[0] + n[0] * d, p[1] + n[1] * d];
    });
  }

  // rounded corners for the camera path
  function chaikin(pts, it = 3) {
    for (let k = 0; k < it; k++) {
      const o = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      o.push(pts[pts.length - 1]);
      pts = o;
    }
    return pts;
  }

  function pointAt(pts, t) {
    const seg = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
    let d = t * total;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i] || i === seg.length - 1) {
        const k = seg[i] ? Math.min(1, d / seg[i]) : 0;
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
      }
      d -= seg[i];
    }
    return pts[pts.length - 1];
  }

  /* ------------------------------------------------------------ scene */
  function woodPattern() {
    let s = `<pattern id="p-wood" patternUnits="userSpaceOnUse" width="600" height="280">`;
    s += rect(0, 0, 600, 140, `fill="#3b2819"`) + rect(0, 140, 600, 140, `fill="#33220f"`);
    for (let plank = 0; plank < 2; plank++) {
      for (let i = 0; i < 26; i++) {
        const y = plank * 140 + 3 + rnd() * 134, a = 1 + rnd() * 3, light = rnd() < 0.35;
        s += `<path d="M0 ${f(y)} Q150 ${f(y + a)} 300 ${f(y)} T600 ${f(y)}" fill="none" stroke="${light ? "#6b4a2e" : "#1c120a"}"
          stroke-opacity="${f(0.15 + rnd() * 0.3)}" stroke-width="${f(0.4 + rnd() * 1.6)}"/>`;
      }
    }
    s += rect(0, 138.8, 600, 1.4, `fill="#120b06"`) + rect(0, 278.8, 600, 1.4, `fill="#120b06"`);
    s += rect(0, 0, 1.2, 140, `fill="#1a1008"`) + rect(300, 140, 1.2, 140, `fill="#1a1008"`);
    return s + "</pattern>";
  }

  function defs() {
    return `<defs>
      ${woodPattern()}
      <linearGradient id="g-board" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#151a20"/><stop offset="1" stop-color="#07090b"/></linearGradient>
      <linearGradient id="g-metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".5" stop-color="#b9c0c7"/><stop offset="1" stop-color="#7d858d"/></linearGradient>
      <linearGradient id="g-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2d323a"/><stop offset="1" stop-color="#0f1215"/></linearGradient>
      <linearGradient id="g-mold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3f47"/><stop offset=".45" stop-color="#1c1f24"/><stop offset="1" stop-color="#0d0f12"/></linearGradient>
      <linearGradient id="g-click" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${CLICK_PCB[0]}"/><stop offset="1" stop-color="${CLICK_PCB[1]}"/></linearGradient>
      <radialGradient id="g-glow"><stop offset="0" stop-color="#CCEF00" stop-opacity=".6"/><stop offset="1" stop-color="#CCEF00" stop-opacity="0"/></radialGradient>
      <radialGradient id="g-glow-g"><stop offset="0" stop-color="#5CFF7A" stop-opacity=".9"/><stop offset="1" stop-color="#5CFF7A" stop-opacity="0"/></radialGradient>
      <radialGradient id="g-glow-o"><stop offset="0" stop-color="#FFB020" stop-opacity=".9"/><stop offset="1" stop-color="#FFB020" stop-opacity="0"/></radialGradient>
      <radialGradient id="g-glow-r"><stop offset="0" stop-color="#FF3B3B" stop-opacity=".9"/><stop offset="1" stop-color="#FF3B3B" stop-opacity="0"/></radialGradient>
      <radialGradient id="g-lamp"><stop offset="0" stop-color="#FFE9C7" stop-opacity=".13"/><stop offset="1" stop-color="#FFE9C7" stop-opacity="0"/></radialGradient>
      <radialGradient id="g-wifi"><stop offset="0" stop-color="#22D3EE" stop-opacity=".55"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient>
    </defs>`;
  }

  function usbReceptacle(x, y, w, h) {
    return rect(x, y, w, h, `rx="1.6" fill="url(#g-metal)" stroke="#5c636b" stroke-width=".25"`)
      + rect(x + 0.9, y + 0.9, w - 1.8, h - 1.8, `rx="1.1" fill="none" stroke="#8c949c" stroke-width=".2"`);
  }

  function smd(x, y, w, h, color = "#c8a165") {
    return rect(x, y, w, h, `fill="${color}"`) + rect(x, y, w * 0.22, h, `fill="#d9dde1"`) + rect(x + w * 0.78, y, w * 0.22, h, `fill="#d9dde1"`);
  }

  function chip(x, y, w, h, pinsPerSide, label = "", sub = "", fs = 1.3) {
    let s = "";
    const pl = Math.min(1.3, w * 0.09), pw = Math.min(0.5, (w * 0.8) / pinsPerSide / 2);
    for (let i = 0; i < pinsPerSide; i++) {
      const o = 0.12 + (0.76 * (i + 0.5)) / pinsPerSide;
      s += rect(x + w * o - pw / 2, y - pl, pw, pl, `fill="#c4cad0"`) + rect(x + w * o - pw / 2, y + h, pw, pl, `fill="#c4cad0"`);
      s += rect(x - pl, y + h * o - pw / 2, pl, pw, `fill="#c4cad0"`) + rect(x + w, y + h * o - pw / 2, pl, pw, `fill="#c4cad0"`);
    }
    s += rect(x, y, w, h, `rx=".5" fill="url(#g-chip)" stroke="#3a4048" stroke-width=".15"`);
    s += circ(x + w * 0.14, y + h * 0.14, Math.min(w, h) * 0.04, `fill="#0a0c0e" stroke="#40464e" stroke-width=".1"`);
    const ly = sub ? y + h / 2 : y + h / 2 + fs * 0.35;
    if (label) s += text(x + w / 2, ly, label, `class="chip-txt" font-size="${fs}" text-anchor="middle"`);
    if (sub) s += text(x + w / 2, y + h / 2 + fs * 1.15, sub, `class="chip-txt dim" font-size="${fs * 0.75}" text-anchor="middle"`);
    return s;
  }

  function led(id, x, y, color, r = 0.9) {
    return `<g class="led led-${color}" ${id ? `id="${id}"` : ""}>${circ(x, y, r * 4, `class="led-glow" fill="url(#g-glow-${color})"`)}${rect(x - r, y - r * 0.7, r * 2, r * 1.4, `rx=".25" class="led-body"`)}</g>`;
  }

  function header2xN(x, y, cols, rows, pitch = 2.54) {
    let s = rect(x, y, cols * pitch, rows * pitch, `rx=".2" fill="#15171b" stroke="#2a2e34" stroke-width=".15"`);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++)
      s += rect(x + c * pitch + pitch / 2 - 0.32, y + r * pitch + pitch / 2 - 0.32, 0.64, 0.64, `fill="url(#g-metal)"`);
    return s;
  }

  function socket(m) {
    let s = rect(m.cx - 13.6, m.cy - 12, 27.2, 24, `rx="1" class="silk-line"`);
    for (const hx of [m.cx - 12.7, m.cx + 10.16]) {
      s += rect(hx, m.cy - 10.16, 2.54, 20.32, `rx=".3" fill="#1b1e23" stroke="#30353c" stroke-width=".2"`);
      for (let k = 0; k < 8; k++) s += rect(hx + 0.77, m.cy - 9.39 + k * 2.54, 1, 1, `fill="#030405"`);
    }
    s += text(m.cx, m.cy + 15.2, `mikroBUS ${m.i}`, `class="silk" font-size="1.9" text-anchor="middle"`);
    return s;
  }

  function clickOutline(c) {
    const x = c.cx - c.w / 2, y = c.cy - c.h / 2, w = c.w, h = c.h, r = 1.4, ch = 3.2;
    return `<path d="M${f(x + ch)} ${f(y)} H${f(x + w - r)} Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + r)} V${f(y + h - r)} Q${f(x + w)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)}
      H${f(x + r)} Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - r)} V${f(y + ch)} Z" fill="url(#g-click)" stroke="#06331a" stroke-width=".3"/>`
      + `<path d="M${f(x + ch + 0.6)} ${f(y + 0.8)} H${f(x + w - 0.8)} V${f(y + h - 0.8)} H${f(x + 0.8)} V${f(y + ch + 0.6)} Z" fill="none" stroke="#e9ecef" stroke-opacity=".55" stroke-width=".18"/>`;
  }

  function clickPads(c) {
    let s = "";
    for (const px of [c.cx - 11.43, c.cx + 11.43]) for (let k = 0; k < 8; k++)
      s += circ(px, 43.11 + k * 2.54, 0.62, `fill="#d9b24a" stroke="#8a6d1f" stroke-width=".12"`) + circ(px, 43.11 + k * 2.54, 0.26, `fill="#3a2a08"`);
    return s;
  }

  // A click stands on its mikroBUS headers: soft shadow on the board, then the PCB edge.
  // Board x is mirrored, so a shadow at -x falls to the right in the world.
  function standoff(x, y, w, h) {
    return rect(x - 2.2, y + 4.4, w, h, `rx="2" fill="#000" opacity=".28"`) + rect(x - 1.1, y + 2.2, w, h, `rx="1.6" fill="#000" opacity=".35"`)
      + rect(x, y + 1.1, w, h, `rx="1.4" fill="#06301a"`);
  }

  function eepromClick() {
    const c = EEP, x = c.cx - c.w / 2, y = c.cy - c.h / 2;
    let s = `<g id="click-eeprom">` + standoff(x, y, c.w, c.h) + clickOutline(c) + clickPads(c);
    s += chip(c.cx - 3.4, c.cy - 6.4, 6.8, 5, 4, "24C08", "", 1.25);
    for (let j = 0; j < 3; j++) {
      const jx = c.cx + 4.2 + j * 2.1;
      s += rect(jx, y + 5, 1.2, 3.2, `fill="#1a1d21"`) + rect(jx + 0.15, y + 5.2, 0.9, 1.2, `fill="url(#g-metal)"`);
    }
    s += text(c.cx + 6.3, y + 4.4, "ADDR", `class="silk" font-size=".95" text-anchor="middle"`);
    s += smd(c.cx - 3, c.cy + 1.4, 2, 1) + smd(c.cx + 1, c.cy + 1.4, 2, 1);
    s += led("eep-led", c.cx - 7.5, y + 4.6, "r", 0.55);
    s += text(c.cx, y + c.h - 2.2, "EEPROM click", `class="silk b" font-size="2.15" text-anchor="middle"`);
    return s + "</g>";
  }

  function wifiClick() {
    const c = WIFI, x = c.cx - c.w / 2, y = c.cy - c.h / 2;
    let s = `<g id="click-wifi">` + standoff(x, y, c.w, c.h) + clickOutline(c) + clickPads(c);
    // ESP32-C3 module: PCB antenna on top, shield below
    const mx = c.cx - 9, my = y + 4.5;
    s += rect(mx, my, 18, 24, `rx=".6" fill="#14202c" stroke="#0b1219" stroke-width=".2"`);
    let ant = `M${f(mx + 2)} ${f(my + 4.2)}`;
    for (let i = 0; i < 7; i++) ant += ` v-2.4 h1 v2.4 h1`;
    s += `<path d="${ant} h1.5" fill="none" stroke="#d9b24a" stroke-width=".38"/>`;
    s += rect(mx + 1, my + 6, 16, 17, `rx=".5" fill="url(#g-metal)" stroke="#6d757d" stroke-width=".2"`);
    s += text(c.cx, my + 13.4, "ESP32-C3", `font-size="2" class="etch" text-anchor="middle"`);
    s += text(c.cx, my + 16, "SPI AT", `font-size="1.35" class="etch" text-anchor="middle"`);
    s += text(c.cx, my + 18.4, "Wi-Fi 2.4 GHz", `font-size="1.1" class="etch" text-anchor="middle"`);
    s += circ(ANT.x, ANT.y, 0.01, `id="ant-anchor" fill="none"`);
    s += led("wifi-led", c.cx - 9.2, y + c.h - 6.2, "g", 0.55);
    s += text(c.cx, y + c.h - 2.2, "WiFi click", `class="silk b" font-size="2.15" text-anchor="middle"`);
    return s + "</g>";
  }

  function mcuCard() {
    const m = MCU;
    let s = `<g id="mcu">` + rect(m.x - 2.4, m.y + 4.4, m.w, m.h, `rx="3" fill="#000" opacity=".3"`) + rect(m.x - 1, m.y + 2, m.w, m.h, `rx="2.5" fill="#000" opacity=".45"`)
      + rect(m.x, m.y + 1.2, m.w, m.h, `rx="2.5" fill="#1d2228"`);
    s += rect(m.x, m.y, m.w, m.h, `rx="2.5" fill="#0c0f13" stroke="#2f353d" stroke-width=".4"`);
    s += rect(m.x + 2, m.y + 2, m.w - 4, m.h - 4, `rx="2" fill="none" stroke="#FFD100" stroke-width=".35"`);
    for (let i = 0; i < 20; i++) {
      const y = m.y + 8 + i * 2.2;
      s += rect(m.x + 3.2, y, 1.4, 0.8, `fill="#d9b24a"`) + rect(m.x + m.w - 4.6, y, 1.4, 0.8, `fill="#d9b24a"`);
    }
    s += circ(m.cx, m.cy, 24, `id="mcu-glow" fill="url(#g-glow)"`);
    s += chip(m.cx - 8.5, m.cy - 8.5, 17, 17, 12, "STM32F407", "ZGT6 · Cortex-M4", 2.1);
    s += rect(m.x + 8, m.y + 6, 9, 3.4, `rx="1.7" fill="url(#g-metal)" stroke="#6d757d" stroke-width=".15"`);
    s += text(m.x + 12.5, m.y + 8.2, "25.000", `font-size=".9" class="etch" text-anchor="middle"`);
    s += smd(m.x + 20, m.y + 7, 2.4, 1.2) + smd(m.x + 24, m.y + 7, 2.4, 1.2) + smd(m.x + 40, m.y + 7, 2.4, 1.2);
    s += smd(m.x + 10, m.y + 47, 2.4, 1.2) + smd(m.x + 44, m.y + 47, 2.4, 1.2, "#2b2f35");
    s += led("mcu-led", m.x + m.w - 9, m.y + m.h - 7, "g", 0.7);
    s += text(m.x + 6, m.y + m.h - 6, "MCU CARD", `class="silk b" font-size="2.4"`);
    s += text(m.x + 6, m.y + m.h - 3.6, "8th gen · STM32 Cortex-M4", `class="silk" font-size="1.3"`);
    return s + "</g>";
  }

  function powerSupply() {
    let s = rect(224, 6, 63, 58, `rx="3" fill="#10141a" class="silk-line"`);
    s += text(227.5, 61, "POWER SUPPLY", `class="silk b" font-size="2.1"`);
    s += rect(228, 14, 10, 10, `rx=".8" fill="#2a2e34" stroke="#3a4048" stroke-width=".2"`) + text(233, 20, "100", `class="chip-txt" font-size="2" text-anchor="middle"`);
    s += rect(228, 28, 10, 10, `rx=".8" fill="#2a2e34" stroke="#3a4048" stroke-width=".2"`) + text(233, 34, "4R7", `class="chip-txt" font-size="2" text-anchor="middle"`);
    s += chip(242, 15, 7, 5, 3, "PSU", "", 1.1) + chip(242, 29, 7, 5, 3, "LDO", "", 1.1);
    s += circ(257, 20, 4.2, `fill="url(#g-metal)" stroke="#5c636b" stroke-width=".25"`) + circ(257, 20, 3.1, `fill="none" stroke="#7d858d" stroke-width=".3"`);
    s += smd(252, 30, 2.6, 1.3) + smd(256, 30, 2.6, 1.3) + smd(252, 33, 2.6, 1.3) + smd(229, 48, 2.6, 1.3) + smd(233, 48, 2.6, 1.3);
    s += chip(240, 44, 6, 6, 3, "", "", 1) + smd(250, 45, 2.6, 1.3) + smd(250, 48, 2.6, 1.3);
    // capacitive POWER touch pad: copper ring, solder mask, power symbol
    const { cx, cy } = PAD;
    s += `<g id="sw" class="touch">`;
    s += circ(cx, cy, 10, `id="touch-glow" fill="url(#g-glow)"`);
    s += circ(cx, cy, 4.3, `fill="#0b0f0c" stroke="#d9b24a" stroke-width=".55" id="touch-ring"`);
    s += circ(cx, cy, 3.3, `fill="none" stroke="#d9b24a" stroke-opacity=".35" stroke-width=".2"`);
    s += `<path id="touch-icon" d="M${f(cx - 1.38)} ${f(cy - 1.16)} A1.8 1.8 0 1 0 ${f(cx + 1.38)} ${f(cy - 1.16)} M${f(cx)} ${f(cy - 2.4)} V${f(cy - 0.3)}"
      fill="none" stroke="#E9ECEF" stroke-width=".42" stroke-linecap="round"/>`;
    s += circ(cx, cy, 14, `id="sw-anchor" fill="transparent"`);
    s += `</g>`;
    s += text(cx, cy - 5.6, "POWER", `class="silk b" font-size="1.6" text-anchor="middle"`);
    s += text(cx, cy + 7, "touch", `class="silk" font-size="1.2" text-anchor="middle"`);
    s += led("pwr-led", 256, 47, "g", 0.9) + text(256, 51.2, "PWR", `class="silk" font-size="1.3" text-anchor="middle"`);
    s += led("vbus-led", 283, 10.5, "o", 0.8) + text(280.6, 11, "VBUS", `class="silk" font-size="1.3" text-anchor="end"`);
    s += usbReceptacle(RECEPT.x, RECEPT.y, RECEPT.w, RECEPT.h);
    s += text(296, 16.4, "USB-C PWR", `class="silk" font-size="1.4" text-anchor="end"`);
    return s;
  }

  function codegrip() {
    let s = rect(159, 6, 63, 58, `rx="3" fill="#10141a" class="silk-line"`);
    s += text(162.5, 61, "CODEGRIP", `class="silk b" font-size="2.1"`) + text(184, 61, "debugger · USB-C", `class="silk" font-size="1.4"`);
    s += usbReceptacle(185.5, -1, 9, 8);
    s += chip(180, 22, 12, 12, 9, "CODEGRIP", "", 1.25);
    s += rect(165, 18, 7.5, 3.2, `rx="1.6" fill="url(#g-metal)" stroke="#6d757d" stroke-width=".15"`);
    s += smd(166, 28, 2.4, 1.2) + smd(166, 31, 2.4, 1.2) + smd(200, 24, 2.4, 1.2) + smd(200, 27, 2.4, 1.2) + smd(204, 24, 2.4, 1.2);
    s += chip(200, 34, 7, 7, 5, "", "", 1);
    ["ACT", "LINK", "USB"].forEach((l, i) => {
      s += led(`cg-led-${i}`, 168 + i * 6, 46, i === 2 ? "o" : "g", 0.6) + text(168 + i * 6, 49.5, l, `class="silk" font-size="1.2" text-anchor="middle"`);
    });
    return s;
  }

  function buttonArea() {
    let s = `<g id="buttons">`;
    for (let st = 0; st < 4; st++) {
      const y0 = 150 + st * 20, y1 = y0 + 19;
      s += rect(180, y0, 108, 19, `rx="1.8" class="silk-line"`);
      s += header2xN(183, y0 + 3.15, 2, 5, 2.54);
      s += text(190, y0 + 4, `PORT ${"ABCD"[st]}`, `class="silk" font-size="1.6"`);
      s += rect(207, y1 - 3 - 5.6, 20, 5.6, `rx=".4" fill="#15181c" stroke="#3a4048" stroke-width=".2"`);
      for (let k = 0; k < 8; k++) {
        const bx = 283 - 5 - k * 7;
        s += rect(bx, y1 - 8, 5, 5, `rx=".4" fill="url(#g-metal)" stroke="#6d757d" stroke-width=".15"`) + circ(bx + 2.5, y1 - 5.5, 1.7, `fill="#1b1e22"`);
        s += `<g class="bled" style="--i:${st * 8 + (7 - k)}">${led("", bx + 2.5, y0 + 3.6, "r", 0.7)}</g>`;
      }
    }
    return s + "</g>";
  }

  function pinArea() {
    let s = "";
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const x = 8 + c * 26, y = 150 + r * 20;
      s += rect(x, y, 25, 19, `rx="1.8" class="silk-line"`);
      s += header2xN(x + 12.5 - 6.35, y + 3, 5, 2);
      for (let k = 0; k < 8; k++) s += rect(x + 2.6 + k * 2.6, y + 14.2, 1.6, 1.1, `rx=".2" fill="#3a1212"`);
      s += text(x + 1.8, y + 12, `P${"ABCDEFGHJKLMNPQR"[r * 4 + c]}`, `class="silk" font-size="1.4"`);
    }
    return s;
  }

  function lcd() {
    const m = LCD;
    let s = rect(m.x - 1, m.y + 2.4, m.w, m.h, `rx="1.5" fill="#000" opacity=".35"`) + rect(m.x, m.y + 1.1, m.w, m.h, `rx="1.5" fill="#0b2b18"`);
    s += rect(m.x, m.y, m.w, m.h, `rx="1.5" fill="#14492a" stroke="#0b2b18" stroke-width=".3"`);
    for (let k = 0; k < 16; k++) s += circ(m.x + 4 + k * 2.54, m.y + 2.2, 0.55, `fill="#d9b24a"`);
    s += rect(m.x + 2, m.y + 5, m.w - 4, m.h - 8, `rx=".8" fill="#0b0d0b"`);
    s += rect(m.x + 4.5, m.y + 8, m.w - 9, m.h - 14, `id="lcd-glass" rx=".4"`);
    s += text(m.x + 6, m.y + 15.2, "", `id="lcd1" class="lcd-txt" font-size="5.2" textLength="${m.w - 12}" lengthAdjust="spacingAndGlyphs"`);
    s += text(m.x + 6, m.y + 22.6, "", `id="lcd2" class="lcd-txt" font-size="5.2" textLength="${m.w - 12}" lengthAdjust="spacingAndGlyphs"`);
    s += text(m.x, m.y + m.h + 3, "LCD 2x16", `class="silk" font-size="1.6"`);
    return s;
  }

  function tftFootprint() {
    const t = TFT;
    let s = rect(t.x, t.y, t.w, t.h, `rx="3" class="silk-line"`);
    s += header2xN(t.x + t.w - 9.5, t.y + 3, 2, 20, 2.54);
    s += text(t.x + 3, t.y + 5, "TFT 4.3\" · 480x272", `class="silk" font-size="1.8"`);
    return s;
  }

  function traces() {
    let s = "";
    const bus = (center, offsets, cls, labels, lx, ly) => {
      offsets.forEach((o, i) => {
        const d = pathD(offsetLine(center, o));
        s += `<path d="${d}" class="trace"/>`;
        s += `<path d="${d}" pathLength="100" class="sig ${cls}" data-bus="${cls}"/>`;
      });
      s += text(lx, ly, labels, `class="silk bus-label" font-size="1.7" text-anchor="middle" transform="rotate(-90 ${lx} ${ly})"`);
    };
    s += `<path d="${pathD(RAIL)}" class="trace rail"/>`;
    s += `<path d="${pathD(RAIL)}" pathLength="100" class="sig pwr" data-bus="pwr"/>`;
    bus(I2C, [-1.4, 1.4], "i2c", "I²C · SCL SDA", 143, 103.5);
    bus(SPI, [-3.6, -1.2, 1.2, 3.6], "spi", "SPI · CS SCK MISO MOSI", 98.6, 110);
    return s;
  }

  function rings(id, cx, cy, r, n, cls) {
    let s = `<g id="${id}" class="rings ${cls}">`;
    for (let i = 0; i < n; i++) s += `<g class="ring" style="animation-delay:${f(i * (1.8 / n))}s">${circ(cx, cy, r, `fill="none"`)}</g>`;
    return s + "</g>";
  }

  function wifiWaves() {
    let s = `<g id="waves" class="waves">`;
    s += circ(ANT.x, ANT.y, 26, `id="wifi-halo" fill="url(#g-wifi)"`);
    for (let i = 0; i < 5; i++) {
      const r = 60;
      const a0 = (-140 * Math.PI) / 180, a1 = (-40 * Math.PI) / 180;
      const p0 = [ANT.x + r * Math.cos(a0), ANT.y + r * Math.sin(a0)], p1 = [ANT.x + r * Math.cos(a1), ANT.y + r * Math.sin(a1)];
      s += `<g class="wv" style="animation-delay:${f(i * 0.42)}s">${circ(ANT.x, ANT.y, r, `fill="none"`)}
        <path d="M${f(p0[0])} ${f(p0[1])} A${r} ${r} 0 0 1 ${f(p1[0])} ${f(p1[1])}" fill="none" stroke="#22D3EE" stroke-width="2.2" stroke-linecap="round"/></g>`;
    }
    return s + "</g>";
  }

  function plug() {
    return `<g id="usb-guide" class="usb-guide"><path id="usb-guide-line" d="" fill="none"/></g>
      <path id="cable-sh" d="" fill="none" stroke="#000" stroke-opacity=".38" stroke-width="5.6" stroke-linecap="round" transform="translate(1.6 2.4)"/>
      <path id="cable" d="" fill="none" stroke="#17191d" stroke-width="4.4" stroke-linecap="round"/>
      <path id="cable-hi" d="" fill="none" stroke="#4a5059" stroke-opacity=".55" stroke-width="1.1" stroke-linecap="round" transform="translate(-.5 -.9)"/>
      <g id="plug">
        ${rect(-6.5, -3.4, 31, 12.2, `rx="2.4" fill="#000" opacity=".35"`)}
        ${rect(-7.6, -4.1, 8.6, 8.2, `rx="2" fill="url(#g-metal)" stroke="#5c636b" stroke-width=".25"`)}
        ${rect(-6.8, -2.2, 5.5, 4.4, `rx="1.4" fill="#2a2e34"`)}
        ${rect(0, -5.6, 18.5, 11.2, `rx="2.4" fill="url(#g-mold)" stroke="#050607" stroke-width=".3"`)}
        ${rect(2, -4.6, 14, 1.2, `rx=".6" fill="#ffffff" opacity=".12"`)}
        ${text(9.2, 0.9, "USB-C", `font-size="2.3" class="plug-txt" text-anchor="middle"`)}
        ${rect(18, -3.3, 6.5, 6.6, `rx="1.4" fill="#16181c"`)}
        ${[19.6, 21.2, 22.8].map((x) => rect(x, -3.3, 0.35, 6.6, `fill="#2c3036"`)).join("")}
      </g>`;
  }

  function buildScene() {
    seed = 7;
    const b = BOARD;
    let s = defs();
    s += `<g id="world">`;
    s += rect(-3000, -3000, 6400, 6400, `fill="url(#p-wood)"`);
    s += circ(170, 120, 520, `fill="url(#g-lamp)"`);
    // board shadow, PCB edge (seen on the near side), then the mirrored board
    for (const [o, op] of [[9, 0.12], [6, 0.16], [3.5, 0.22], [1.8, 0.3]]) s += rect(-o * 0.4, o * 0.2 + 2, b.w + o * 0.8, b.h + o * 1.2, `rx="${6 + o}" fill="#000" opacity="${op}"`);
    s += rect(0, 2.2, b.w, b.h, `rx="6" fill="#20262d"`) + rect(0, 1.2, b.w, b.h, `rx="6" fill="#0d1014"`);
    s += `<g id="board" transform="matrix(-1 0 0 1 ${b.w} 0)">`;
    flipText = true;
    s += rect(0, 0, b.w, b.h, `rx="6" fill="url(#g-board)" stroke="#2a2f36" stroke-width=".7"`);
    s += rect(5, 5, 285, 227, `rx="6" fill="none" stroke="#FFD100" stroke-width=".7"`);
    s += text(10, 19, "UNI-DS v8", `class="silk b" font-size="8.4"`);
    s += text(10.4, 25, "universal development system", `class="silk" font-size="2.2"`);
    s += text(MCU.cx, 228.8, "REV 2026 · ivan.ruzavin()", `class="silk" font-size="1.9" text-anchor="middle"`);
    s += powerSupply() + codegrip() + tftFootprint() + traces();
    s += MB.map(socket).join("");
    s += lcd() + buttonArea() + pinArea();
    s += mcuCard() + eepromClick() + wifiClick();
    s += rings("pwr-rings", PAD.cx, PAD.cy, 10, 3, "r-pwr") + rings("usb-rings", RECEPT.cx, RECEPT.cy, 8, 3, "r-usb");
    s += wifiWaves() + plug();
    flipText = false;
    s += `</g>`;
    s += `</g>`;
    return s;
  }

  /* ------------------------------------------------------------ the intro */
  let boot, svg, world, term, termBody, termTitle, cta, callout, stageEl, opts;
  let run = null; // { dead, cancels[] } for the running sequence
  const cam = { x: 0, y: 0, span: 400, tilt: 0, rot: 0, ox: 0, oy: 0 };
  const look = { rot: 0, tilt: 0 }; // extra angle from dragging / the mouse on the start screen
  let W = 0, H = 0, svgBox = "", hint;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let plugPose = { x: 0, y: 0, a: 0 };

  // The table is tilted away from the viewer with a real CSS perspective (rotateX around the screen centre).
  // A tilted plane no longer covers the screen, so the <svg> grows upwards and sideways with the tilt;
  // whatever is left above the far edge fades into the dark room.
  function applyCam() {
    const tilt = clamp(cam.tilt + look.tilt, 0, 72), rot = cam.rot + look.rot;
    const s = Math.sin((tilt * Math.PI) / 180), P = 1.4 * Math.max(W, H);
    const above = (H / 2) * (1 + 2.4 * s), below = (H / 2) * (1 + 0.6 * s);
    const EW = Math.ceil((W * 1.04 * (P + above * s)) / P), EH = Math.ceil(above + below);
    // Chrome draws a 3D-transformed layer once at its own size and then stretches it, so small silkscreen
    // text goes soft. While tilted, the <svg> is drawn K times larger and scaled back down inside the
    // transform (supersampling). K is capped by a pixel budget so phones and high-DPI screens stay light.
    const dpr = devicePixelRatio || 1;
    const K = tilt > 0.05 ? Math.round(clamp(Math.sqrt(24e6 / (EW * EH * dpr * dpr)), 1, 2) * 4) / 4 : 1;
    const box = `${EW} ${EH} ${f(above)} ${K}`;
    if (box !== svgBox) {
      svgBox = box;
      Object.assign(svg.style, { left: `${f(W / 2 - (EW * K) / 2)}px`, top: `${f(H / 2 - above * K)}px`,
        width: `${EW * K}px`, height: `${EH * K}px`, transformOrigin: `${f((EW * K) / 2)}px ${f(above * K)}px` });
      svg.setAttribute("viewBox", `0 0 ${EW} ${EH}`);
    }
    svg.style.transform = tilt > 0.05 ? `perspective(${Math.round(P)}px) rotateX(${f(tilt)}deg) scale(${1 / K})` : "none";
    const p = Math.min(W, H) / cam.span;
    world.setAttribute("transform", `translate(${f(EW / 2 + cam.ox)} ${f(above + cam.oy)}) rotate(${f(rot)}) scale(${p.toFixed(4)}) translate(${f(-cam.x)} ${f(-cam.y)})`);
  }

  // Start screen: drag to tilt and turn the table, the mouse alone moves it a little.
  function lookAround() {
    const R = run, ac = new AbortController(), o = { signal: ac.signal };
    const base = { rot: 0, tilt: 0 }, hover = { rot: 0, tilt: 0 };
    let drag = null, moved = false, live = true;
    const loop = () => {
      if (!live) return;
      look.rot += (base.rot + hover.rot - look.rot) * 0.1;
      look.tilt += (base.tilt + hover.tilt - look.tilt) * 0.1;
      applyCam();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    boot.classList.add("looking");
    hint.hidden = false;
    boot.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      drag = { x: e.clientX, y: e.clientY, rot: base.rot, tilt: base.tilt };
      moved = false;
      boot.classList.add("grabbing");
    }, o);
    boot.addEventListener("pointermove", (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 6) moved = true;
        base.rot = clamp(drag.rot + dx * 0.12, -40, 40);
        base.tilt = clamp(drag.tilt - dy * 0.12, 10 - cam.tilt, 70 - cam.tilt);
      } else if (e.pointerType === "mouse") {
        hover.rot = (e.clientX / W - 0.5) * 5;
        hover.tilt = (e.clientY / H - 0.5) * -5;
      }
    }, o);
    const up = () => { drag = null; boot.classList.remove("grabbing"); };
    boot.addEventListener("pointerup", up, o);
    boot.addEventListener("pointercancel", up, o);
    // a drag that ends on the plug is not a click on it
    boot.addEventListener("click", (e) => { if (moved) { moved = false; e.stopPropagation(); } }, { capture: true, signal: ac.signal });
    const stop = () => {
      live = false;
      ac.abort();
      boot.classList.remove("looking", "grabbing");
      hint.hidden = true;
      // keep the angle the visitor chose: the intro carries on from it
      cam.rot += look.rot; cam.tilt += look.tilt;
      look.rot = look.tilt = 0;
    };
    R.cancels.push(stop);
    return stop;
  }

  function resize() {
    W = innerWidth; H = innerHeight;
    svgBox = "";
    applyCam();
    if (callout && !callout.hidden) placeCallout();
  }

  function setPlug(x, y, a) {
    plugPose = { x, y, a };
    $("#plug", svg).setAttribute("transform", `translate(${f(x)} ${f(y)}) rotate(${f(a)})`);
    const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    const tx = x + 24 * c, ty = y + 24 * s;
    const d = `M${f(tx)} ${f(ty)} C${f(tx + 45 * c)} ${f(ty + 45 * s)} 420 300 640 360`;
    for (const id of ["cable", "cable-hi", "cable-sh"]) $("#" + id, svg).setAttribute("d", d);
    const tip = [x - 7.6 * c, y - 7.6 * s];
    $("#usb-guide-line", svg).setAttribute("d", `M${f(tip[0])} ${f(tip[1])} L${RECEPT.x + RECEPT.w} ${RECEPT.cy}`);
  }

  // abortable primitives: each rejects with ABORT once the run is finished or skipped
  function sleep(ms) {
    const R = run;
    return new Promise((res, rej) => setTimeout(() => (R.dead ? rej(ABORT) : res()), ms));
  }
  function tween(dur, fn, ez = ease) {
    const R = run;
    return new Promise((res, rej) => {
      const t0 = performance.now();
      const step = (now) => {
        if (R.dead) return rej(ABORT);
        const k = Math.min(1, (now - t0) / dur);
        fn(ez(k), k);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }
  function camTo(target, dur, ez = ease) {
    const from = { ...cam };
    return tween(dur, (e) => { for (const k in target) cam[k] = from[k] + (target[k] - from[k]) * e; applyCam(); }, ez);
  }
  function camAlong(points, dur, extra = {}) {
    const from = { ...cam };
    const pts = chaikin([[cam.x, cam.y], ...points]);
    return tween(dur, (e) => {
      [cam.x, cam.y] = pointAt(pts, e);
      for (const k in extra) cam[k] = from[k] + (extra[k] - from[k]) * e;
      applyCam();
    }, easeSine);
  }
  function waitClick(...els) {
    const R = run;
    return new Promise((res, rej) => {
      const h = () => { els.forEach((e) => e.removeEventListener("click", h)); res(); };
      els.forEach((e) => e.addEventListener("click", h));
      R.cancels.push(() => { els.forEach((e) => e.removeEventListener("click", h)); rej(ABORT); });
    });
  }

  // sound (js/sound.js), silently absent if that script is missing
  const snd = (name, ...a) => window.Sound && window.Sound.sfx(name, ...a);
  const sndCall = (fn, ...a) => window.Sound && window.Sound[fn](...a);

  const on = (sel, cls = "on", v = true) => svg.querySelectorAll(sel).forEach((e) => e.classList.toggle(cls, v));
  const bus = (name, state) => svg.querySelectorAll(`.sig[data-bus="${name}"]`).forEach((e) => {
    e.classList.toggle("on", !!state);
    e.classList.toggle("rev", state === "rev");
  });
  const lcdText = (a, b) => {
    if (a != null) $("#lcd1", svg).textContent = a.padEnd(16).slice(0, 16);
    if (b != null) $("#lcd2", svg).textContent = b.padEnd(16).slice(0, 16);
  };
  const stage = (n, label) => { stageEl.innerHTML = `<b>0${n}</b>/05 · ${label}`; };

  function termOffset() {
    if (W > 760) return { ox: -(term.offsetWidth + 28) / 2, oy: 0 };
    return { ox: 0, oy: -(term.offsetHeight + 12) / 2 };
  }

  async function typeLines(lines) {
    for (const [txt, cls] of lines) {
      const row = document.createElement("div");
      if (cls) row.className = cls;
      termBody.appendChild(row);
      let c = 0;
      await tween(Math.max(60, txt.length * 9), (e, k) => {
        const n = Math.ceil(txt.length * k);
        if (n !== c) { c = n; row.textContent = txt.slice(0, n); termBody.scrollTop = termBody.scrollHeight; sndCall("key"); }
      }, (k) => k);
      if (/WIFI CONNECTED/.test(txt)) snd("wifi");
      else if (cls === "t-ok") snd("ok");
      else if (cls === "t-cmd") snd("enter");
      await sleep(cls === "t-cmd" ? 260 : 110);
    }
  }
  function termSection(title, label) {
    termTitle.textContent = title;
    if (termBody.childElementCount) {
      const sep = document.createElement("div");
      sep.className = "t-sec";
      sep.textContent = `── ${label} ──`;
      termBody.appendChild(sep);
    }
  }

  function placeCallout() {
    const r = $("#sw-anchor", svg).getBoundingClientRect();
    callout.style.left = `${Math.max(90, Math.min(W - 90, r.left + r.width / 2))}px`;
    callout.style.top = `${Math.min(H - 70, r.bottom + 10)}px`;
  }

  function hex(str, len) {
    const bytes = [...str].map((ch) => ch.charCodeAt(0));
    while (bytes.length < len) bytes.push(0);
    return bytes;
  }
  function dumpRows(bytes, base) {
    const rows = [];
    for (let i = 0; i < bytes.length; i += 8) {
      const chunk = bytes.slice(i, i + 8);
      const h = chunk.map((b) => b.toString(16).padStart(2, "0")).join(" ");
      const a = chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
      rows.push([`  ${(base + i).toString(16).padStart(3, "0")}: ${h}  ${a}`, "t-hex"]);
    }
    return rows;
  }

  async function sequence() {
    const { nums, profile } = opts;
    const SSID = "Ivan-Lab", PASS = "hello-world";
    const mobile = W <= 760;

    // 1 · on the table
    stage(1, "power");
    Object.assign(cam, { x: X(mobile ? 150 : 200), y: mobile ? 125 : 118, span: mobile ? 370 : 390, tilt: mobile ? 46 : 52, rot: 14, ox: 0, oy: 0 });
    setPlug(342, 70, 26);
    applyCam();
    svg.classList.add("idle");
    cta.hidden = false;
    cta.focus({ preventScroll: true });
    const stopLook = lookAround();
    await waitClick(cta, $("#plug", svg));
    stopLook();
    cta.hidden = true;
    svg.classList.remove("idle");

    // plug it in: lift towards the edge, then slide straight into the receptacle
    const p0 = { ...plugPose }, mid = { x: 312, y: 23.5, a: 3 };
    snd("slide");
    camTo({ x: X(262), y: 48, span: mobile ? 240 : 190, tilt: 44, rot: 8 }, 1500);
    await tween(850, (e) => setPlug(p0.x + (mid.x - p0.x) * e, p0.y + (mid.y - p0.y) * e, p0.a + (mid.a - p0.a) * e));
    await tween(380, (e) => setPlug(mid.x + (296 - mid.x) * e, mid.y + (22.5 - mid.y) * e, mid.a * (1 - e)), easeIn);
    snd("plug");
    on("#vbus-led");
    on("#cg-led-2");
    setTimeout(() => snd("led"), 120);
    svg.classList.add("plugged");
    await sleep(350);

    // 2 · POWER touch pad
    await camTo({ x: X(PAD.cx - 10), y: PAD.cy + 6, span: mobile ? 130 : 105, tilt: 34, rot: 5 }, 1300);
    on("#pwr-rings", "show");
    callout.hidden = false;
    placeCallout();
    callout.focus({ preventScroll: true });
    await waitClick(callout, $("#sw", svg));
    callout.hidden = true;
    on("#pwr-rings", "show", false);
    on("#sw", "on");
    snd("touch");
    await sleep(220);
    snd("power");
    sndCall("hum", true);
    on("#pwr-led");
    bus("pwr", "on");
    on("#lcd-glass", "on");
    lcdText("UNI-DS v8", "booting...");
    await sleep(350);

    // 3 · follow the power rail to the MCU, boot it
    stage(2, "boot · MCU");
    await camAlong([...W_RAIL.slice(1, -1), [X(MCU.cx), MCU.cy]], 2800, { span: mobile ? 95 : 88, tilt: 0, rot: 0, ...termOffset() });
    on("#mcu", "running");
    on("#mcu-led");
    on("#buttons", "chase");
    snd("boot");
    snd("chase");
    term.classList.add("open");
    termSection(`uart0 · MCU card · STM32F407ZG`, "");
    await typeLines([
      ["[ 0.000000] reset vector @ 0x08000000, SP = 0x20020000", "t-dim"],
      ["[ 0.000018] HSE 25 MHz crystal ready", ""],
      ["[ 0.000162] PLL locked: 25/25 x 336 / 2 -> SYSCLK 168 MHz", ""],
      ["[ 0.000171] flash: 5 wait states, ART accelerator on", ""],
      ["[ 0.000402] .data copied, .bss zeroed, heap ready", ""],
      [`[ 0.000915] mikroSDK CORE: ${nums.vendors} vendors · ${nums.arches} arches · ${nums.mcus} MCUs`, ""],
      ["[ 0.001240] i2c1 400 kHz · spi2 20 MHz · uart0 115200 8N1", ""],
      ["[ 0.001302] main(): Wi-Fi credentials? -> EEPROM on mikroBUS 1", "t-ok"],
    ]);
    lcdText("Hello, I'm Ivan!", "MCU 168MHz  OK");
    await sleep(450);

    // 4 · I2C to the EEPROM click, read SSID and password
    stage(3, "I²C · EEPROM");
    bus("i2c", "on");
    snd("data", "i2c");
    await camAlong([...W_I2C, [X(EEP.cx), EEP.cy + 2]], 2300, { span: mobile ? 70 : 62 });
    on("#eep-led");
    snd("led");
    termSection("i2c1 · mikroBUS 1 · EEPROM click", "i2c1 → mikroBUS 1");
    const mem = [...hex(SSID, 16), ...hex(PASS, 16)];
    await typeLines([
      ["$ i2c scan i2c1", "t-cmd"],
      ["  0x50  24C08 EEPROM (8 Kbit)", "t-i2c"],
      ["$ eeprom read 0x50 0x000 32", "t-cmd"],
      ...dumpRows(mem, 0),
      [`  ssid = "${SSID}"`, "t-ok"],
      [`  pass = "${"*".repeat(PASS.length)}"  (${PASS.length} chars)`, "t-ok"],
    ]);
    lcdText(null, "EEPROM: creds OK");
    await sleep(400);

    // 5 · back to the MCU, then SPI to the Wi-Fi click
    bus("i2c", "rev");
    snd("data", "i2c");
    await camAlong([...W_I2C.slice().reverse(), [X(MCU.cx), MCU.cy - 6]], 1900, { span: mobile ? 110 : 96 });
    bus("i2c", false);
    stage(4, "SPI · Wi-Fi");
    bus("spi", "on");
    snd("data", "spi");
    await camAlong([...W_SPI, [X(WIFI.cx), WIFI.cy]], 2200, { span: mobile ? 80 : 70 });
    on("#wifi-led");
    snd("led");
    termSection("spi2 · mikroBUS 2 · WiFi click (ESP32-C3)", "spi2 → mikroBUS 2");
    await typeLines([
      ["$ spi2 init mode 0, 20 MHz · handshake on INT", "t-cmd"],
      ["> AT", "t-spi"],
      ["  OK", ""],
      ["> AT+CWMODE=1", "t-spi"],
      ["  OK", ""],
      [`> AT+CWJAP="${SSID}","${"*".repeat(PASS.length)}"`, "t-spi"],
      ["  WIFI CONNECTED", ""],
      ["  WIFI GOT IP", ""],
      ["  OK", "t-ok"],
      [`$ open ${profile.links.website.replace(/^https?:\/\//, "")}`, "t-cmd"],
    ]);
    lcdText(null, "WiFi: connected");

    // 6 · out through the waves
    stage(5, "online");
    bus("spi", false);
    on("#waves");
    term.classList.remove("open");
    await camTo({ x: X(ANT.x), y: ANT.y, span: mobile ? 150 : 135, ox: 0, oy: 0 }, 1500);
    await sleep(900);
    boot.classList.add("portal");
    snd("portal");
    sndCall("hum", false);
    const a = $("#ant-anchor", svg).getBoundingClientRect();
    const hx = a.left, hy = a.top, R = Math.hypot(Math.max(hx, W - hx), Math.max(hy, H - hy)) + 40;
    boot.style.setProperty("--hx", `${f(hx)}px`);
    boot.style.setProperty("--hy", `${f(hy)}px`);
    camTo({ span: 5 }, 1900, easeIn);
    await sleep(500);
    await tween(1400, (e) => boot.style.setProperty("--hr", `${f(e * R)}px`), easeIn);
    finish();
  }

  function reset() {
    boot.classList.remove("done", "portal");
    boot.style.removeProperty("--hr");
    document.documentElement.classList.remove("skip-boot");
    svg.innerHTML = buildScene();
    world = $("#world", svg);
    svg.classList.remove("idle", "plugged");
    term.classList.remove("open");
    termBody.textContent = "";
    termTitle.textContent = "";
    cta.hidden = true;
    callout.hidden = true;
    hint.hidden = true;
    look.rot = look.tilt = 0;
    lcdText("", "");
    resize();
  }

  function finish() {
    if (run) {
      run.dead = true;
      run.cancels.forEach((c) => c());
    }
    try { sessionStorage.setItem("booted", "1"); } catch (_) { /* private mode */ }
    boot.classList.add("done");
    document.body.classList.remove("booting");
    sndCall("hum", false);
    sndCall("ambient", true); // the main page has music, if sound is on
  }

  function start() {
    if (run) { run.dead = true; run.cancels.forEach((c) => c()); }
    reset();
    sndCall("ambient", false);
    sndCall("hum", false);
    run = { dead: false, cancels: [] };
    document.body.classList.add("booting");
    sequence().catch((e) => { if (e !== ABORT) { console.error(e); finish(); } });
  }

  function init(o) {
    opts = o;
    boot = $("#boot");
    svg = $("#boot-svg");
    term = $("#boot-term");
    termBody = $("#boot-term-body");
    termTitle = $("#boot-term-title");
    cta = $("#boot-cta");
    callout = $("#boot-callout");
    stageEl = $("#boot-stage");
    hint = document.createElement("div");
    hint.className = "boot-hint";
    hint.hidden = true;
    hint.textContent = "drag to tilt and turn the table";
    boot.appendChild(hint);
    $("#boot-skip").addEventListener("click", finish);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !boot.classList.contains("done")) finish(); });
    $("#replay-boot").addEventListener("click", () => { scrollTo(0, 0); start(); });
    addEventListener("resize", () => { if (!boot.classList.contains("done")) resize(); });

    if (document.documentElement.classList.contains("skip-boot")) {
      boot.classList.add("done");
      return;
    }
    start();
  }

  window.BootIntro = { init, finish };
})();
