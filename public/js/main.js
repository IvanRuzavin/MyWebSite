/* Ivan Ruzavin — portfolio. Plain JS, no build step.
 * Content: data/profile.json (hand-edited) + data/vendors.json (generated daily from core_packages). */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Vendors whose logo is only a symbol get their name printed next to it.
const LOGO_WITH_NAME = new Set(["cmsemicon", "espressif", "geehy", "holtek", "microchip", "mindmotion", "nordic", "renesas", "stm", "ti"]);
const ARCH_INFO = {
  ARM: "Cortex-M0, M0+, M3, M4, M7, M23, M33, M55 and M85 cores from most of the vendors on the outer rings.",
  RISCV: "GD32VF, Espressif ESP32-C/H/P and HPMicro parts, built with GCC and Clang.",
  PIC: "8-bit PIC10 to PIC18 with XC8 and mikroC.",
  dsPIC: "16-bit dsPIC30, dsPIC33 and PIC24 with XC16 and mikroC.",
  PIC32: "32-bit MIPS PIC32MX and PIC32MZ with XC32 and mikroC.",
  AVR: "8-bit ATmega, ATtiny, ATxmega and AT90 parts.",
  RX: "Renesas RX 32-bit CISC family with GCC.",
  RL78: "Renesas RL78 16-bit family with LLVM.",
};

/* ------------------------------------------------------------------ data */
async function loadData() {
  const [profile, vendors] = await Promise.all([
    fetch("data/profile.json").then((r) => r.json()),
    fetch("data/vendors.json").then((r) => r.json()),
  ]);
  const [y, m] = profile.careerStart.split("-").map(Number);
  const now = new Date();
  const years = Math.floor(((now.getFullYear() - y) * 12 + now.getMonth() + 1 - m) / 12);
  const nums = {
    vendors: String(vendors.vendors.length),
    arches: String(vendors.arches.length),
    mcus: `${(Math.floor(vendors.total / 100) * 100).toLocaleString("en-US")}+`,
    years: `${years}+`,
  };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => nums[k] ?? `{${k}}`);
  return { profile, vendors, nums, fill };
}

/* ------------------------------------------------------------------ boot intro */
function bootIntro(nums) {
  const boot = $("#boot"), log = $("#boot-log"), power = $("#boot-power"), led = $("#boot-led");
  const lines = [
    ["[ 0.000000] reset vector @ 0x00000000", ""],
    ["[ 0.000412] SystemInit: PLL locked, core clock ready", ""],
    ["[ 0.000977] .data copied, .bss zeroed", ""],
    [`[ 0.001350] CORE packages: ${nums.vendors} vendors · ${nums.arches} architectures · ${nums.mcus} MCUs`, ""],
    ["[ 0.001802] uart0: 115200 8N1 · usb: enumerated · eth: link up", ""],
    ["[ 0.002240] main(): hello, I'm Ivan.", "ok"],
  ];
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    sessionStorage.setItem("booted", "1");
    boot.classList.add("done");
    document.body.classList.remove("booting");
  };
  const run = () => {
    power.classList.add("on");
    power.disabled = true;
    led.classList.add("on");
    let i = 0;
    const next = () => {
      if (finished) return;
      if (i >= lines.length) return setTimeout(finish, 650);
      const [text, cls] = lines[i++];
      const row = document.createElement("div");
      if (cls) row.className = cls;
      log.appendChild(row);
      let c = 0;
      const type = () => {
        row.textContent = text.slice(0, (c += 3));
        if (c < text.length) setTimeout(type, 8);
        else setTimeout(next, 170);
      };
      type();
    };
    setTimeout(next, 250);
  };
  const reset = () => {
    finished = false;
    log.textContent = "";
    power.classList.remove("on");
    power.disabled = false;
    led.classList.remove("on");
    boot.classList.remove("done");
    document.body.classList.add("booting");
    power.focus();
  };
  power.addEventListener("click", run);
  $("#boot-skip").addEventListener("click", finish);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") finish(); });
  $("#replay-boot").addEventListener("click", reset);

  const deepLink = location.hash.length > 1 || new URLSearchParams(location.search).has("skipboot");
  if (sessionStorage.getItem("booted") || reduceMotion || deepLink) {
    boot.classList.add("done"); // seen it this session: go straight to the site
  } else {
    document.body.classList.add("booting");
    power.focus();
  }
}

/* ------------------------------------------------------------------ hero & static sections */
function renderHero({ profile: p, nums, fill }) {
  $("#hero-name").textContent = p.name;
  $("#hero-role").textContent = p.role;
  $("#hero-company").textContent = p.company;
  $("#summary").textContent = fill(p.summary);
  for (const id of ["cta-github", "contact-github"]) $("#" + id).href = p.links.github;
  for (const id of ["cta-linkedin", "contact-linkedin"]) $("#" + id).href = p.links.linkedin;
  $("#contact-email").href = `mailto:${p.links.email}`;
  $("#planet-vendors").textContent = nums.vendors;
  $("#stats").innerHTML = [
    [nums.vendors, "MCU vendors"], [nums.arches, "architectures"], [nums.mcus, "MCUs supported"], [nums.years, "years in embedded"],
  ].map(([n, l]) => `<div class="stat reveal"><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join("");

  // typed tagline
  const el = $("#typed");
  const lines = p.taglines.map(fill);
  if (reduceMotion) { el.textContent = lines[0]; return; }
  let li = 0, ci = 0, deleting = false;
  const tick = () => {
    const s = lines[li];
    ci += deleting ? -1 : 1;
    el.textContent = s.slice(0, ci);
    let delay = deleting ? 28 : 55;
    if (!deleting && ci === s.length) { deleting = true; delay = 1800; }
    else if (deleting && ci === 0) { deleting = false; li = (li + 1) % lines.length; delay = 300; }
    setTimeout(tick, delay);
  };
  tick();
}

function renderSkills({ profile: p }) {
  $("#skill-groups").innerHTML = p.skills.map((g) =>
    `<div class="skill-group"><h4>${esc(g.group)}</h4><div class="tag-row">${g.items.map((i) => `<span class="tag">${esc(i)}</span>`).join("")}</div></div>`
  ).join("");
}

function renderProjects({ profile: p, fill }) {
  const kindLabel = { work: "MikroE", personal: "personal", university: "university" };
  $("#project-grid").innerHTML = p.projects.map((x) => {
    const media = x.media
      ? `<div class="card-media"><img src="${esc(x.media)}" alt="${esc(x.title)} demo" loading="lazy"><span class="card-kind">${kindLabel[x.kind]}</span></div>`
      : `<div class="card-media placeholder"><span class="initials">${esc(x.mono || x.title)}</span><span class="card-kind">${kindLabel[x.kind]}</span></div>`;
    return `<article class="card reveal" data-kind="${esc(x.kind)}" id="project-${esc(x.key)}">${media}
      <div class="card-body"><h3>${esc(x.title)}</h3><p>${esc(fill(x.desc))}</p>
      <div class="tag-row">${x.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>
      <a class="more" href="${esc(x.url)}" target="_blank" rel="noopener">View on GitHub →</a></div></article>`;
  }).join("");
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    document.querySelectorAll("#filters .chip").forEach((c) => c.classList.toggle("active", c === b));
    document.querySelectorAll("#project-grid .card").forEach((c) =>
      c.classList.toggle("hide", b.dataset.kind !== "all" && c.dataset.kind !== b.dataset.kind));
  });
}

function renderJourney({ profile: p, fill, vendors }) {
  $("#timeline").innerHTML = p.timeline.map((s) =>
    `<div class="stage" data-marker="${esc(s.marker)}"><h3>${esc(s.title)}</h3><div class="sub">${esc(s.sub)}</div><p>${esc(s.text)}</p></div>`).join("");
  const fmt = (s) => { const [y, m] = s.split("-"); return `${m}.${y}`; };
  $("#experience").innerHTML = p.experience.map((e) =>
    `<div class="job reveal"><div class="when">${fmt(e.from)} – ${e.to ? fmt(e.to) : "present"}</div><h4>${esc(e.role)}</h4>
     <div class="org">${esc(e.org)} · ${esc(e.place)}</div><ul>${e.bullets.map((b) => `<li>${esc(fill(b))}</li>`).join("")}</ul></div>`).join("");
  $("#education").innerHTML = p.education.map((e) =>
    `<div class="edu-item"><b>${esc(e.school)}</b><span>${esc(e.degree)}</span><span class="mono">${esc(e.years)}</span></div>`).join("");
  $("#languages").innerHTML = p.languages.map((l) => `<div><b>${esc(l.name)}</b><span>${esc(l.level)}</span></div>`).join("");
  $("#fun").innerHTML = p.fun.map((f) => `<span class="tag">${esc(f)}</span>`).join("");
  $("#year").textContent = new Date().getFullYear();
  $("#generated").textContent = vendors.generated;
}

/* ------------------------------------------------------------------ pinout */
function renderPinout({ profile: p }) {
  const { left, right, usedIn } = p.pinout;
  const titles = Object.fromEntries(p.projects.map((x) => [x.key, x.title]));
  const W = 1000, n = Math.max(left.length, right.length), step = 34, top = 30;
  const H = top * 2 + step * (n - 1) + 20;
  const c0 = 390, c1 = 610, pinLen = 110;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="list" aria-label="Skills pinout">`;
  s += `<rect x="${c0}" y="6" width="${c1 - c0}" height="${H - 12}" rx="16" fill="#161B22" style="stroke:var(--accent)" stroke-opacity=".6" stroke-width="2"/>`;
  s += `<circle cx="${c0 + 20}" cy="26" r="6" style="fill:var(--accent)"/>`;
  s += `<path d="M${W / 2 - 20} 6 a20 20 0 0 0 40 0" style="fill:var(--bg2);stroke:var(--accent)" stroke-opacity=".6" stroke-width="2"/>`;
  s += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#F0F6FC" style="font-family:var(--sans)" font-weight="800" font-size="34" letter-spacing="3">SKILLS</text>`;
  s += `<text x="${W / 2}" y="${H / 2 + 26}" text-anchor="middle" fill="#C9D1D9" style="font-family:var(--mono)" font-weight="600" font-size="12" letter-spacing="3">MCU PINOUT</text>`;
  let num = 1;
  for (const [side, list] of [["L", left], ["R", right]]) {
    list.forEach(([name, desc], i) => {
      const y = top + step * i + 10;
      const xa = side === "L" ? c0 : c1, xb = side === "L" ? c0 - pinLen : c1 + pinLen;
      const inner = side === "L"
        ? `<text x="${c0 + 14}" y="${y + 5}" fill="#F0F6FC" style="font-family:var(--mono)" font-weight="700" font-size="14">${esc(name)}</text>`
        : `<text x="${c1 - 14}" y="${y + 5}" fill="#F0F6FC" style="font-family:var(--mono)" font-weight="700" font-size="14" text-anchor="end">${esc(name)}</text>`;
      const descEl = side === "L"
        ? `<text class="pin-desc" x="${xb - 14}" y="${y + 5}" text-anchor="end">${esc(desc)}</text>`
        : `<text class="pin-desc" x="${xb + 14}" y="${y + 5}">${esc(desc)}</text>`;
      const numEl = `<text class="pin-num" x="${side === "L" ? c0 - 8 : c1 + 8}" y="${y - 7}" text-anchor="${side === "L" ? "end" : "start"}">${num}</text>`;
      s += `<g class="pin" tabindex="0" role="listitem" data-pin="${esc(name)}" data-desc="${esc(desc)}">
        <line class="pin-line" x1="${xa}" y1="${y}" x2="${xb}" y2="${y}"/>
        <line class="pin-sig" x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" style="animation-delay:${((i * 0.31 + (side === "R" ? 0.15 : 0)) % 2.4).toFixed(2)}s"/>
        <circle class="pin-end" cx="${xb}" cy="${y}" r="5"/>${numEl}${descEl}${inner}</g>`;
      num++;
    });
  }
  s += "</svg>";
  const host = $("#pinout");
  host.innerHTML = s;
  const info = $("#pin-info");
  const idle = "Hover or focus a pin.";
  info.textContent = idle;
  const show = (g) => {
    host.querySelectorAll(".pin.on").forEach((x) => x.classList.remove("on"));
    if (!g) { info.textContent = idle; return; }
    g.classList.add("on");
    const used = (usedIn[g.dataset.pin] || []).filter((k) => titles[k]);
    const links = used.map((k) => `<a href="#project-${k}">${esc(titles[k])}</a>`).join(" · ");
    info.innerHTML = `<b>${esc(g.dataset.pin)}</b> — ${esc(g.dataset.desc)}${links ? `<br>used in ${links}` : ""}`;
  };
  host.addEventListener("mouseover", (e) => { const g = e.target.closest(".pin"); if (g) show(g); });
  host.addEventListener("focusin", (e) => show(e.target.closest(".pin")));
  host.addEventListener("click", (e) => show(e.target.closest(".pin")));
}

/* ------------------------------------------------------------------ planet */
function planet({ profile: p, vendors }) {
  const canvas = $("#planet-canvas"), info = $("#planet-info"), wrap = canvas.parentElement;
  const ctx = canvas.getContext("2d");
  const total = vendors.total;
  let K = 0.32;
  let W = 0, H = 0, dpr = 1, colors = {}, running = false, last = performance.now(), t = 0;
  let speed = 1, targetSpeed = 1, hover = null, pinned = null, rects = [];

  const logos = {};
  for (const v of vendors.vendors) {
    if (!v.logo) continue;
    const img = new Image();
    img.src = `assets/logos/${v.key}.png`;
    logos[v.key] = img;
  }
  const split = Math.min(10, Math.floor(vendors.vendors.length / 2));
  const rings = [
    { f: 0.205, w: 0.11, color: "accent", items: vendors.arches.map((a) => ({ type: "arch", ...a })) },
    { f: 0.33, w: -0.065, color: "accent2", items: vendors.vendors.slice(0, split).map((v) => ({ type: "vendor", ...v })) },
    { f: 0.455, w: 0.045, color: "accent3", items: vendors.vendors.slice(split).map((v) => ({ type: "vendor", ...v })) },
  ];
  rings.forEach((r, ri) => r.items.forEach((it, i) => { it.phase = (2 * Math.PI * i) / r.items.length + ri * 0.4; it.ring = r; }));

  const stars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.3, p: Math.random() * 6 }));

  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    for (const k of ["accent", "accent2", "accent3", "fg", "muted", "faint", "bg2"]) colors[k] = cs.getPropertyValue(`--${k}`).trim();
    colors.dark = document.documentElement.dataset.theme === "dark";
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = wrap.clientWidth;
    const narrow = W < 640;
    K = narrow ? 0.9 : 0.32;  // phones: nearly round orbit in a square canvas, so pills have room
    H = narrow ? Math.round(W * 1.1) : Math.max(340, Math.round(W * 0.42));
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!running) draw();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function pillSize(it, s) {
    const fs = Math.round(13 * s);
    ctx.font = `600 ${fs}px ${getComputedStyle(document.body).getPropertyValue("--mono") || "monospace"}`;
    const h = 32 * s;
    if (it.type === "arch") return { w: ctx.measureText(it.label).width + 24 * s, h: 26 * s, fs };
    const img = logos[it.key];
    const hasLogo = img && img.complete && img.naturalWidth;
    let lw = 0, lh = 0;
    if (hasLogo) {
      lh = (LOGO_WITH_NAME.has(it.key) ? 20 : it.key === "gigadevice" ? 28 : 22) * s;
      lw = (img.naturalWidth / img.naturalHeight) * lh;
      if (lw > 100 * s) { lw = 100 * s; lh = (img.naturalHeight / img.naturalWidth) * lw; }
    }
    const showName = !hasLogo || LOGO_WITH_NAME.has(it.key);
    const tw = showName ? ctx.measureText(it.name).width : 0;
    const w = (hasLogo ? lw : 10 * s) + (showName ? tw + (hasLogo ? 8 * s : 0) : 0) + 26 * s;
    return { w, h, fs, lw, lh, hasLogo, showName };
  }

  function drawItem(it, x, y, depth) {
    const s = Math.max(0.62, Math.min(1, W / 1100)) * (0.84 + 0.16 * (depth + 1) / 2);
    const m = pillSize(it, s);
    const active = it === hover || it === pinned;
    ctx.globalAlpha = 0.42 + 0.58 * (depth + 1) / 2;
    const x0 = x - m.w / 2, y0 = y - m.h / 2;
    roundRect(x0, y0, m.w, m.h, m.h / 2);
    if (it.type === "arch") {
      ctx.fillStyle = colors.dark ? "#161B22" : "#F6F8FA";
      ctx.fill();
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.strokeStyle = colors.accent;
      ctx.stroke();
      ctx.fillStyle = colors.dark ? colors.accent : "#5C7400";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, x, y + 1);
    } else {
      ctx.fillStyle = "#161B22";
      ctx.fill();
      ctx.lineWidth = active ? 2.5 : 1.3;
      ctx.strokeStyle = active ? colors.accent : colors[it.ring.color];
      ctx.stroke();
      let cx = x0 + 13 * s;
      if (m.hasLogo) {
        ctx.drawImage(logos[it.key], cx, y - m.lh / 2, m.lw, m.lh);
        cx += m.lw + 8 * s;
      } else {
        ctx.fillStyle = colors.accent3;
        ctx.beginPath();
        ctx.arc(cx + 4 * s, y, 4 * s, 0, Math.PI * 2);
        ctx.fill();
        cx += 14 * s;
      }
      if (m.showName) {
        ctx.fillStyle = "#E6EDF3";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(it.name, cx, y + 1);
      }
    }
    if (active) {
      ctx.globalAlpha = 0.25;
      roundRect(x0 - 4, y0 - 4, m.w + 8, m.h + 8, m.h / 2 + 4);
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    rects.push({ it, x0, y0, w: m.w, h: m.h, depth });
  }

  function drawChip(cx, cy, half) {
    const g = ctx.createRadialGradient(cx, cy, half * 0.5, cx, cy, half * 2.2);
    g.addColorStop(0, colors.dark ? "rgba(204,239,0,.22)" : "rgba(155,196,0,.22)");
    g.addColorStop(1, "rgba(204,239,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, half * (2.1 + 0.15 * Math.sin(t * 1.6)), 0, Math.PI * 2);
    ctx.fill();
    const pins = 10, span = half * 2 - half * 0.4, pl = half * 0.16, pw = Math.max(3, half * 0.07);
    for (let side = 0; side < 4; side++) for (let i = 0; i < pins; i++) {
      const o = -span / 2 + (span * i) / (pins - 1);
      const lit = Math.sin(t * 2 + i * 1.7 + side * 2.3) > 0.85;
      ctx.fillStyle = lit ? colors.accent : colors.dark ? "#C9D1D9" : "#8C959F";
      if (side === 0) ctx.fillRect(cx + o - pw / 2, cy - half - pl, pw, pl);
      if (side === 1) ctx.fillRect(cx + half, cy + o - pw / 2, pl, pw);
      if (side === 2) ctx.fillRect(cx + o - pw / 2, cy + half, pw, pl);
      if (side === 3) ctx.fillRect(cx - half - pl, cy + o - pw / 2, pl, pw);
    }
    roundRect(cx - half, cy - half, half * 2, half * 2, half * 0.14);
    const body = ctx.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
    body.addColorStop(0, "#1C2128");
    body.addColorStop(1, "#0B0F14");
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.arc(cx - half * 0.72, cy - half * 0.72, half * 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F0F6FC";
    ctx.font = `800 ${Math.round(half * 0.36)}px ${getComputedStyle(document.body).getPropertyValue("--sans")}`;
    ctx.fillText("IVAN", cx, cy - half * 0.04);
    ctx.fillStyle = "#C9D1D9";
    ctx.font = `600 ${Math.round(half * 0.13)}px ${getComputedStyle(document.body).getPropertyValue("--mono")}`;
    ctx.fillText("R U Z A V I N", cx, cy + half * 0.3);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    rects = [];
    const cx = W / 2, cy = H / 2;
    if (colors.dark) {
      for (const st of stars) {
        ctx.globalAlpha = 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + st.p));
        ctx.fillStyle = colors.fg;
        ctx.beginPath();
        ctx.arc(st.x * W, st.y * H, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const placed = [];
    for (const r of rings) {
      const R = Math.min(r.f * W * (W < 640 ? 0.78 : 1), (H / 2 - 30) / K);
      ctx.setLineDash([3, 7]);
      ctx.strokeStyle = colors[r.color];
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, R, R * K, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      for (const it of r.items) {
        const a = it.phase + r.w * t;
        placed.push({ it, x: cx + R * Math.cos(a), y: cy + R * K * Math.sin(a), depth: Math.sin(a) });
      }
    }
    placed.sort((a, b) => a.depth - b.depth);
    const half = W < 640 ? 34 : Math.max(46, Math.min(W * 0.075, 92));
    let chipDrawn = false;
    for (const pl of placed) {
      if (!chipDrawn && pl.depth >= 0) { drawChip(cx, cy, half); chipDrawn = true; }
      drawItem(pl.it, pl.x, pl.y, pl.depth);
    }
    if (!chipDrawn) drawChip(cx, cy, half);
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    speed += (targetSpeed - speed) * Math.min(1, dt * 4);
    if (!reduceMotion) t += dt * speed;
    draw();
    requestAnimationFrame(frame);
  }

  function hit(e) {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    for (let i = rects.length - 1; i >= 0; i--) {  // front-most first
      const q = rects[i];
      if (x >= q.x0 && x <= q.x0 + q.w && y >= q.y0 && y <= q.y0 + q.h) return q.it;
    }
    return null;
  }

  function showInfo(it) {
    if (!it) {
      info.innerHTML = `<h3>${vendors.vendors.length} vendors · ${vendors.arches.length} cores</h3>
        <div class="big">${total.toLocaleString("en-US")}</div><div class="muted">MCU definitions in the packages I maintain.
        Hover a pill for details.</div>`;
      return;
    }
    const share = (it.mcus / total) * 100;
    if (it.type === "arch") {
      info.innerHTML = `<h3>${esc(it.label)}</h3><div class="big">${it.mcus.toLocaleString("en-US")}</div>
        <div class="muted">MCUs · ${share.toFixed(1)}% of all</div><div class="bar"><i style="width:${share}%"></i></div>
        <div>${esc(ARCH_INFO[it.key] || "")}</div>`;
      return;
    }
    const rank = vendors.vendors.findIndex((v) => v.key === it.key) + 1;
    const logo = logos[it.key] ? `<img src="assets/logos/${it.key}.png" alt="">` : "";
    info.innerHTML = `<h3>${logo}${esc(it.name)}</h3><div class="big">${it.mcus.toLocaleString("en-US")}</div>
      <div class="muted">MCUs · #${rank} of ${vendors.vendors.length} · ${share.toFixed(1)}% of all</div>
      <div class="bar"><i style="width:${Math.max(1, share)}%"></i></div>
      <div>${esc(p.vendorFamilies[it.key] || "")}</div>`;
  }

  canvas.addEventListener("mousemove", (e) => {
    const it = hit(e);
    if (it !== hover) {
      hover = it;
      canvas.style.cursor = it ? "pointer" : "default";
      targetSpeed = it ? 0.12 : pinned ? 0.12 : 1;
      showInfo(hover || pinned);
      if (!running) draw();
    }
  });
  canvas.addEventListener("mouseleave", () => { hover = null; targetSpeed = pinned ? 0.12 : 1; showInfo(pinned); });
  canvas.addEventListener("click", (e) => {
    const it = hit(e);
    pinned = it && it !== pinned ? it : null;
    targetSpeed = pinned ? 0.12 : 1;
    showInfo(pinned);
    if (!running) draw();
  });

  readColors();
  showInfo(null);
  new ResizeObserver(resize).observe(wrap);
  new MutationObserver(() => { readColors(); if (!running) draw(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  new IntersectionObserver(([entry]) => {
    const visible = entry.isIntersecting && !document.hidden;
    if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    if (!visible) running = false;
  }, { threshold: 0.05 }).observe(canvas);
  Object.values(logos).forEach((img) => img.addEventListener("load", () => { if (!running) draw(); }));
}

/* ------------------------------------------------------------------ chrome: nav, theme, reveal */
function chrome() {
  $("#theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  });
  const links = $("#nav-links"), toggle = $("#nav-toggle");
  toggle.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
  });
  links.addEventListener("click", (e) => { if (e.target.closest("a")) links.classList.remove("open"); });

  const navLinks = [...document.querySelectorAll(".nav-links a[href^='#']")];
  const spy = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting)
      navLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + en.target.id));
  }, { rootMargin: "-45% 0px -50% 0px" });
  document.querySelectorAll("main section[id]").forEach((s) => spy.observe(s));

  const rev = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add("in"); rev.unobserve(en.target); }
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach((el) => rev.observe(el));
}

/* ------------------------------------------------------------------ start */
(async function main() {
  let data;
  try {
    data = await loadData();
  } catch (err) {
    console.error(err);
    $("#boot").classList.add("done");
    $("#summary").textContent = "Could not load the site data. If you opened index.html from disk, serve the folder instead (see README).";
    return;
  }
  bootIntro(data.nums);
  renderHero(data);
  renderSkills(data);
  renderProjects(data);
  renderJourney(data);
  renderPinout(data);
  planet(data);
  chrome();
})();
