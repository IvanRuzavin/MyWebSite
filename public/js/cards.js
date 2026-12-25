/* Animated project cards, drawn on <canvas>. Plain JS, no build step.
 *
 *   sdk    mikroSDK v2: one API call travels APP -> DRV -> HAL -> HAL_LL -> register, on a different MCU each time
 *   core   CORE packages: reset -> vector table -> clock tree -> .data/.bss -> stack -> main()
 *   watch  ADI SmartWatch: the MAX32690 dashboard, ported from ui/clock_ui.c + ui/gfx.c (240x240, RGB565)
 *
 *   sova   SoVa App: a phone switching between the five tabs of the app
 *
 * Each animation draws into a fixed 560 x 315 design box that is scaled to the card.
 * Keep the top left corner (about 150 x 58) free: the .card-kind badge sits there. */
"use strict";

(function () {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MONO = 'ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, monospace';
  const SANS = '"Segoe UI", -apple-system, BlinkMacSystemFont, Arial, sans-serif';
  const DW = 560, DH = 315;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1); // 0..1 progress of t inside [a, b]

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function txt(ctx, s, x, y, o = {}) {
    ctx.font = `${o.weight || 500} ${o.size || 11}px ${o.font || MONO}`;
    ctx.fillStyle = o.color || "#C9D1D9";
    ctx.textAlign = o.align || "left";
    ctx.textBaseline = o.base || "middle";
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  }
  function glow(ctx, x, y, r, color, a = 1) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = a;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  function bg(ctx, tint) {
    const g = ctx.createLinearGradient(0, 0, DW, DH);
    g.addColorStop(0, "#0F141B");
    g.addColorStop(1, "#090C10");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, DW, DH);
    glow(ctx, DW * 0.78, -20, 260, tint, 0.18);
    ctx.fillStyle = "rgba(255,255,255,.035)";
    for (let x = 14; x < DW; x += 20) for (let y = 14; y < DH; y += 20) ctx.fillRect(x, y, 1, 1);
  }

  /* ================================================================ mikroSDK v2 */
  const SDK_TARGETS = [
    { mcu: "STM32F407", arch: "ARM Cortex-M4", dir: "arm/mikroe/stm32", gpio: "GPIOB->BSRR = 1u << 8", uart: "USART1->DR = 'h'" },
    { mcu: "R7FA6M5", arch: "ARM Cortex-M33", dir: "arm/mikroe/renesas", gpio: "R_PORT1->PCNTR3 = 1u << 8", uart: "R_SCI0->TDR = 'h'" },
    { mcu: "GD32VF103", arch: "RISC-V", dir: "riscv/mikroe/gigadevice", gpio: "GPIO_BOP(GPIOB) = BIT(8)", uart: "USART_DATA(USART0) = 'h'" },
    { mcu: "PIC18F97J94", arch: "PIC 8-bit", dir: "pic_8bit/mikroe/pic18", gpio: "LATB |= 1 << 4", uart: "TX1REG = 'h'" },
    { mcu: "ATmega328P", arch: "AVR 8-bit", dir: "avr_8bit/mikroe/avr", gpio: "PORTB |= 1 << PB5", uart: "UDR0 = 'h'" },
    { mcu: "PIC32MZ2048", arch: "PIC32 MIPS", dir: "pic_32bit/mikroe/pic32", gpio: "LATBSET = 1 << 8", uart: "U1TXREG = 'h'" },
  ];
  const SDK_LAYERS = [
    { tag: "APP", color: "#CCEF00" },
    { tag: "DRV", color: "#22D3EE" },
    { tag: "HAL", color: "#4FC6C0" },
    { tag: "HAL_LL", color: "#AB93F2" },
    { tag: "REG", color: "#F0708B" },
  ];
  function sdkRows(api, tg) {
    if (api === "gpio") return [
      ["digital_out_high( &led );", "main.c"],
      ["digital_out_high()", "drv/lib/src/lib_drv_digital_out/drv_digital_out.c"],
      ["hal_gpio_set_pin_output()", "hal/lib/src/lib_hal_gpio/hal_gpio.c"],
      ["hal_ll_gpio_set_pin_output()", `targets/${tg.dir}/src/gpio/hal_ll_gpio.c`],
      [tg.gpio, `${tg.mcu} · ${tg.arch}`],
    ];
    return [
      ['uart_write( &uart, "h", 1 );', "main.c"],
      ["uart_write()", "drv/lib/src/lib_drv_uart/drv_uart.c"],
      ["hal_uart_write()  -> ring buffer", "hal/lib/src/lib_hal_uart/hal_uart.c"],
      ["hal_ll_uart_write()", `targets/${tg.dir}/src/uart/hal_ll_uart.c`],
      [tg.uart, `${tg.mcu} · ${tg.arch}`],
    ];
  }

  function drawSdk(ctx, t) {
    bg(ctx, "#22D3EE");
    const CYCLE = 4.6;
    const n = Math.floor(t / CYCLE), k = t - n * CYCLE;
    const tg = SDK_TARGETS[n % SDK_TARGETS.length];
    const api = n % 2 ? "uart" : "gpio";
    const rows = sdkRows(api, tg);

    txt(ctx, "mikroSDK v2 · one API, every MCU", 145, 34, { size: 12, weight: 700, color: "#E6EDF3" });
    rr(ctx, 384, 24, 156, 20, 10);
    ctx.fillStyle = "#161B22";
    ctx.fill();
    ctx.strokeStyle = "#30363D";
    ctx.stroke();
    txt(ctx, `target  ${tg.mcu}`, 462, 34.5, { size: 11, weight: 700, color: "#CCEF00", align: "center" });

    const x0 = 92, w = 448, h = 34, gap = 10, top = 64;
    const STEP = 0.42, START = 0.25;
    const wireX = 70;
    // wire between the layer tags
    ctx.strokeStyle = "#30363D";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wireX, top + h / 2);
    ctx.lineTo(wireX, top + 4 * (h + gap) + h / 2 + 30);
    ctx.stroke();

    const hitAt = START + 4 * STEP + 0.25;
    rows.forEach(([code, file], i) => {
      const L = SDK_LAYERS[i], y = top + i * (h + gap);
      const on = k > START + i * STEP;
      const now = on && k < START + (i + 1) * STEP + 0.1;
      const fade = k > CYCLE - 0.45 ? 1 - seg(k, CYCLE - 0.45, CYCLE) : 1;
      // tag pill
      rr(ctx, 12, y + 7, 48, 20, 10);
      ctx.fillStyle = on ? L.color : "#161B22";
      ctx.globalAlpha = on ? fade : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = L.color;
      ctx.lineWidth = 1;
      ctx.stroke();
      txt(ctx, L.tag, 36, y + 17.5, { size: 9.5, weight: 700, align: "center", color: on && fade > 0.5 ? "#0D1117" : L.color });
      // node
      rr(ctx, x0, y, w, h, 10);
      ctx.fillStyle = now ? "rgba(255,255,255,.07)" : "#11161D";
      ctx.fill();
      ctx.strokeStyle = on ? L.color : "#262D36";
      ctx.globalAlpha = on ? 0.35 + 0.65 * fade : 1;
      ctx.lineWidth = now ? 2 : 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      txt(ctx, code, x0 + 14, y + 12, { size: 12.5, weight: 600, color: on ? "#F0F6FC" : "#6E7681", alpha: on ? 0.4 + 0.6 * fade : 1 });
      txt(ctx, file, x0 + 14, y + 26, { size: 9, color: on ? L.color : "#484F58", alpha: on ? 0.4 + 0.6 * fade : 1 });
      // branch from the wire
      ctx.strokeStyle = on ? L.color : "#30363D";
      ctx.lineWidth = 2;
      ctx.globalAlpha = on ? fade : 1;
      ctx.beginPath();
      ctx.moveTo(wireX, y + h / 2);
      ctx.lineTo(x0, y + h / 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    // the signal: one dot sliding down the wire
    if (k > START && k < hitAt) {
      const p = clamp((k - START) / (hitAt - START), 0, 1);
      const yTop = top + h / 2, yBot = top + 4 * (h + gap) + h / 2 + 30;
      const y = yTop + (yBot - yTop) * p;
      const L = SDK_LAYERS[Math.min(4, Math.floor(p * 4.4))];
      glow(ctx, wireX, y, 16, L.color, 0.8);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(wireX, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // hardware at the bottom: LED or a UART frame
    const hy = top + 5 * (h + gap) + 8;
    const hw = k > hitAt && k < CYCLE - 0.2 ? 1 : 0;
    txt(ctx, "PIN", 36, hy, { size: 9.5, weight: 700, align: "center", color: "#8B949E" });
    if (api === "gpio") {
      if (hw) glow(ctx, x0 + 26, hy, 26, "#FF4D4D", 0.9);
      ctx.fillStyle = hw ? "#FF4D4D" : "#3A1515";
      ctx.beginPath();
      ctx.arc(x0 + 26, hy, 7, 0, Math.PI * 2);
      ctx.fill();
      txt(ctx, hw ? "LED on" : "LED", x0 + 44, hy, { size: 11, color: hw ? "#FF8A8A" : "#6E7681" });
    } else {
      // 'h' = 0x68, LSB first, with start and stop bits
      const bits = [1, 1, 0, 0, 0, 1, 0, 1, 1, 0, 1, 1];
      const bw = 22, sx = x0 + 10;
      const p = hw ? seg(k, hitAt, hitAt + 1.2) : 0;
      ctx.strokeStyle = "#7EE787";
      ctx.lineWidth = 2;
      ctx.beginPath();
      let px = sx, py = hy - 8;
      ctx.moveTo(px, py);
      bits.forEach((b, i) => {
        if (i / bits.length > p) return;
        const y = b ? hy - 8 : hy + 8;
        ctx.lineTo(px, y);
        ctx.lineTo(px + bw, y);
        px += bw;
      });
      ctx.stroke();
      txt(ctx, "TX  0x68 'h'  8N1", sx + bits.length * bw + 14, hy, { size: 11, color: hw ? "#7EE787" : "#6E7681" });
    }
  }

  /* ================================================================ CORE packages */
  const CORE_TARGETS = [
    { mcu: "STM32F407 · Cortex-M4", osc: "HSE 25 MHz", pll: "PLL ×336 /2", sys: "168 MHz", bus: ["AHB 168", "APB1 42", "APB2 84"], flash: "FLASH 1 MB", ram: "SRAM 128 KB", vec: "0x0800_0000" },
    { mcu: "RA6M5 · Cortex-M33", osc: "MOSC 24 MHz", pll: "PLL ×25 /3", sys: "200 MHz", bus: ["ICLK 200", "PCLKA 100", "PCLKB 50"], flash: "FLASH 2 MB", ram: "SRAM 512 KB", vec: "0x0000_0000" },
    { mcu: "GD32VF103 · RISC-V", osc: "HXTAL 8 MHz", pll: "PLL ×27 /2", sys: "108 MHz", bus: ["AHB 108", "APB1 54", "APB2 108"], flash: "FLASH 128 KB", ram: "SRAM 32 KB", vec: "0x0800_0000" },
    { mcu: "PIC18F97J94 · 8-bit", osc: "HS 16 MHz", pll: "PLL ×4", sys: "64 MHz", bus: ["Fosc 64", "Fcy 16 MIPS", "TMR0 Fcy"], flash: "FLASH 128 KB", ram: "RAM 4 KB", vec: "0x0000 reset" },
  ];
  const CORE_STEPS = [
    [0.0, "Reset_Handler: SP, PC <- vector table", "#F0708B"],
    [1.1, "SystemInit(): oscillator -> PLL -> buses", "#22D3EE"],
    [2.9, "copy .data FLASH -> RAM, zero .bss", "#E2B04D"],
    [4.3, "heap and stack ready", "#AB93F2"],
    [5.0, "main();", "#CCEF00"],
  ];

  function drawCore(ctx, t) {
    bg(ctx, "#E2B04D");
    const CYCLE = 6.4;
    const n = Math.floor(t / CYCLE), k = t - n * CYCLE;
    const tg = CORE_TARGETS[n % CORE_TARGETS.length];
    const step = CORE_STEPS.filter((s) => k >= s[0]).pop();

    txt(ctx, "CORE · from reset to main()", 145, 34, { size: 12, weight: 700, color: "#E6EDF3" });
    txt(ctx, tg.mcu, 540, 34, { size: 11, weight: 700, color: "#E2B04D", align: "right" });

    // everything below the header
    ctx.save();
    ctx.translate(22, 36);
    ctx.scale(0.92, 0.92);

    // memory maps
    const mem = (x, label, parts, cap) => {
      const y0 = 44, H = 222, w = 74;
      txt(ctx, label, x + w / 2, y0 - 8, { size: 9.5, weight: 700, color: "#8B949E", align: "center" });
      rr(ctx, x, y0, w, H, 6);
      ctx.fillStyle = "#0D1117";
      ctx.fill();
      ctx.strokeStyle = "#30363D";
      ctx.stroke();
      let y = y0;
      for (const [name, frac, color, fill] of parts) {
        const hh = H * frac;
        if (fill > 0) {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = color;
          ctx.fillRect(x + 3, y + 1, (w - 6) * fill, hh - 2);
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = "#21262D";
        ctx.strokeRect(x + 3, y + 1, w - 6, hh - 2);
        if (hh > 13) txt(ctx, name, x + w / 2, y + hh / 2, { size: 9, weight: 600, align: "center", color: fill > 0.5 ? "#0D1117" : "#8B949E" });
        y += hh;
      }
      txt(ctx, cap, x + w / 2, y0 + H + 12, { size: 9, color: "#6E7681", align: "center" });
    };
    const vecOn = k > 0.1 ? 1 : 0;
    const textOn = 1;
    const copy = ease(seg(k, 2.9, 3.7)), zero = ease(seg(k, 3.6, 4.2)), stack = ease(seg(k, 4.3, 4.9));
    mem(20, "FLASH", [
      ["vectors", 0.1, "#F0708B", vecOn],
      [".text", 0.42, "#4FC6C0", textOn * 0.9],
      [".rodata", 0.14, "#4FC6C0", textOn],
      [".data LMA", 0.1, "#E2B04D", 1],
      ["", 0.24, "#000", 0],
    ], tg.flash);
    mem(112, "RAM", [
      [".data", 0.14, "#E2B04D", copy],
      [".bss = 0", 0.18, "#AB93F2", zero],
      ["heap", 0.2, "#30363D", stack * 0.6],
      ["", 0.28, "#000", 0],
      ["stack", 0.2, "#CCEF00", stack],
    ], tg.ram);

    // moving .data words FLASH -> RAM
    if (k > 2.9 && k < 3.8) {
      for (let i = 0; i < 4; i++) {
        const p = clamp((k - 2.9 - i * 0.12) / 0.55, 0, 1);
        if (p <= 0 || p >= 1) continue;
        const x = 57 + (149 - 57) * ease(p), y = 44 + 222 * 0.71 + (44 + 222 * 0.07 - (44 + 222 * 0.71)) * ease(p);
        glow(ctx, x, y, 10, "#E2B04D", 0.8);
        ctx.fillStyle = "#FFD58A";
        ctx.fillRect(x - 4, y - 3, 8, 6);
      }
    }
    // reset vector -> CPU
    const cpu = { x: 226, y: 196, w: 92, h: 56 };
    if (k < 1.3) {
      const p = ease(seg(k, 0.15, 0.9));
      ctx.strokeStyle = "#F0708B";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(94, 55);
      ctx.lineTo(94 + (cpu.x - 94) * p, 55 + (cpu.y + 14 - 55) * p);
      ctx.stroke();
      ctx.setLineDash([]);
      txt(ctx, tg.vec, 100, 47, { size: 9, color: "#F0708B" });
    }
    rr(ctx, cpu.x, cpu.y, cpu.w, cpu.h, 8);
    ctx.fillStyle = "#161B22";
    ctx.fill();
    ctx.strokeStyle = k > 0.8 ? "#F0708B" : "#30363D";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    txt(ctx, "CPU", cpu.x + cpu.w / 2, cpu.y + 20, { size: 13, weight: 800, color: "#F0F6FC", align: "center", font: SANS });
    txt(ctx, k > 0.8 ? "PC = Reset_Handler" : "reset", cpu.x + cpu.w / 2, cpu.y + 38, { size: 8.5, color: "#8B949E", align: "center" });

    // clock tree
    const node = (x, y, w, label, sub, p, color) => {
      rr(ctx, x, y, w, 40, 8);
      ctx.fillStyle = p > 0 ? "rgba(34,211,238,.10)" : "#11161D";
      ctx.fill();
      ctx.strokeStyle = p > 0 ? color : "#262D36";
      ctx.lineWidth = p > 0 ? 1.6 : 1;
      ctx.stroke();
      txt(ctx, label, x + w / 2, y + 15, { size: 10.5, weight: 700, color: p > 0 ? "#F0F6FC" : "#6E7681", align: "center" });
      txt(ctx, sub, x + w / 2, y + 29, { size: 9, color: p > 0 ? color : "#484F58", align: "center" });
    };
    const link = (x1, y1, x2, y2, p, color) => {
      ctx.strokeStyle = "#262D36";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (p <= 0) return;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p);
      ctx.stroke();
    };
    const pO = seg(k, 1.15, 1.5), pL1 = seg(k, 1.4, 1.75), pP = seg(k, 1.7, 2.0), pL2 = seg(k, 1.95, 2.3), pS = seg(k, 2.25, 2.5), pB = seg(k, 2.45, 2.9);
    const C = "#22D3EE";
    node(226, 48, 92, "OSC", tg.osc, pO, C);
    link(318, 68, 338, 68, pL1, C);
    node(338, 48, 92, "PLL", tg.pll, pP, C);
    link(430, 68, 448, 68, pL2, C);
    node(448, 48, 92, "SYSCLK", tg.sys, pS, "#CCEF00");
    tg.bus.forEach((b, i) => {
      const bx = 338 + i * 70, by = 122;
      link(494, 88, bx + 31, by, pB, C);
      rr(ctx, bx, by, 62, 26, 6);
      ctx.fillStyle = pB > 0.9 ? "rgba(34,211,238,.10)" : "#11161D";
      ctx.fill();
      ctx.strokeStyle = pB > 0.9 ? C : "#262D36";
      ctx.lineWidth = 1;
      ctx.stroke();
      txt(ctx, b, bx + 31, by + 13, { size: 8.5, weight: 600, color: pB > 0.9 ? "#E6EDF3" : "#6E7681", align: "center" });
    });
    // clock edges flowing once locked
    if (pS >= 1) {
      const ph = (k * 3) % 1;
      glow(ctx, 318 + 20 * ph, 68, 6, C, 0.9);
      glow(ctx, 430 + 18 * ph, 68, 6, C, 0.9);
    }

    // main()
    const mainOn = seg(k, 5.0, 5.4);
    rr(ctx, 338, 196, 202, 56, 10);
    ctx.fillStyle = mainOn ? `rgba(204,239,0,${0.12 * mainOn})` : "#11161D";
    ctx.fill();
    ctx.strokeStyle = mainOn ? "#CCEF00" : "#262D36";
    ctx.lineWidth = mainOn ? 2 : 1;
    ctx.stroke();
    txt(ctx, "int main(void)", 439, 216, { size: 13, weight: 700, color: mainOn ? "#CCEF00" : "#484F58", align: "center" });
    txt(ctx, "linker script · startup · CMake", 439, 236, { size: 8.5, color: mainOn ? "#8B949E" : "#30363D", align: "center" });
    if (mainOn) glow(ctx, 439, 224, 90, "#CCEF00", 0.15 * mainOn);
    link(318, 224, 338, 224, mainOn, "#CCEF00");

    // current step
    rr(ctx, 226, 272, 314, 26, 6);
    ctx.fillStyle = "#0A0D12";
    ctx.fill();
    ctx.strokeStyle = "#21262D";
    ctx.stroke();
    txt(ctx, "> " + step[1], 236, 285, { size: 10.5, weight: 600, color: step[2] });
    ctx.restore();
  }

  /* ================================================================ ADI SmartWatch (MAX32690) */
  // ui/gfx.c: GFX_RGB565 keeps 5/6/5 bits of each channel.
  const q = (r, g, b) => `rgb(${r & 0xf8},${g & 0xfc},${b & 0xf8})`;
  const W_ = {
    BG: q(8, 16, 30), CARD: q(18, 34, 56), CARD2: q(22, 43, 68), TEXT: q(242, 247, 252), MUTED: q(132, 158, 184),
    ACCENT: q(45, 212, 230), GREEN: q(65, 209, 122), YELLOW: q(247, 190, 65), ORANGE: q(247, 132, 65), RED: q(235, 71, 111),
    BLUE: q(59, 130, 246), DISABLED: q(65, 80, 99), PURPLE: q(142, 96, 246),
  };
  // ui/gfx.c glyph_rows(): 5x7 font
  const FONT = {
    "0": [14, 17, 19, 21, 25, 17, 14], "1": [4, 12, 4, 4, 4, 4, 14], "2": [14, 17, 1, 2, 4, 8, 31], "3": [30, 1, 1, 14, 1, 1, 30],
    "4": [2, 6, 10, 18, 31, 2, 2], "5": [31, 16, 16, 30, 1, 1, 30], "6": [14, 16, 16, 30, 17, 17, 14], "7": [31, 1, 2, 4, 8, 8, 8],
    "8": [14, 17, 17, 14, 17, 17, 14], "9": [14, 17, 17, 15, 1, 1, 14], A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
    C: [15, 16, 16, 16, 16, 16, 15], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
    G: [15, 16, 16, 19, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 18, 18, 12],
    K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17],
    O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
    S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
    W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
    ":": [0, 4, 4, 0, 4, 4, 0], ".": [0, 0, 0, 0, 0, 12, 12], "%": [25, 25, 2, 4, 8, 19, 19], "+": [0, 4, 4, 31, 4, 4, 0],
    "-": [0, 0, 0, 31, 0, 0, 0], "/": [1, 2, 2, 4, 8, 8, 16],
  };
  const SEG = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
  const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

  function makeLcd() {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 240;
    const g = c.getContext("2d");
    const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const chamfer = (x, y, w, h, r, col) => {
      if (!r || w <= 2 * r || h <= 2 * r) return rect(x, y, w, h, col);
      rect(x + r, y, w - 2 * r, h, col);
      rect(x, y + r, w, h - 2 * r, col);
    };
    const char = (x, y, ch, s, fg, bgc) => {
      const rows = FONT[ch] || [0, 0, 0, 0, 0, 0, 0];
      rect(x, y, 5 * s, 7 * s, bgc);
      g.fillStyle = fg;
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (rows[r] & (1 << (4 - b))) g.fillRect(x + b * s, y + r * s, s, s);
    };
    const text = (x, y, s, sc, fg, bgc) => { for (const ch of s) { char(x, y, ch, sc, fg, bgc); x += 6 * sc; } };
    const width = (s, sc) => (s.length ? s.length * 6 * sc - sc : 0);
    const center = (x, y, w, s, sc, fg, bgc) => { const tw = width(s, sc); text(tw < w ? x + Math.floor((w - tw) / 2) : x, y, s, sc, fg, bgc); };
    const digit = (x, y, d, fg, bgc) => {
      const m = SEG[d], w = 22, h = 42, t = 4;
      rect(x, y, w, h, bgc);
      if (m & 1) chamfer(x + t, y, w - 2 * t, t, 1, fg);
      if (m & 2) chamfer(x + w - t, y + t, t, h / 2 - t, 1, fg);
      if (m & 4) chamfer(x + w - t, y + h / 2, t, h / 2 - t, 1, fg);
      if (m & 8) chamfer(x + t, y + h - t, w - 2 * t, t, 1, fg);
      if (m & 16) chamfer(x, y + h / 2, t, h / 2 - t, 1, fg);
      if (m & 32) chamfer(x, y + t, t, h / 2 - t, 1, fg);
      if (m & 64) chamfer(x + t, y + h / 2 - t / 2, w - 2 * t, t, 1, fg);
    };
    const colon = (x, y, fg, bgc) => { rect(x, y, 8, 42, bgc); chamfer(x + 2, y + 11, 4, 4, 1, fg); chamfer(x + 2, y + 27, 4, 4, 1, fg); };
    const chip = (x, y, w, s, fill, fg) => { chamfer(x, y, w, 17, 3, fill); center(x, y + 5, w, s, 1, fg, fill); };
    const C = W_;
    const p2 = (v) => String(v).padStart(2, "0");
    const fmtT = (d) => `${(d / 10) | 0}.${d % 10}C`;
    const thermoColor = (d) => (d < 290 ? C.BLUE : d < 330 ? C.ACCENT : d < 370 ? C.GREEN : d < 400 ? C.ORANGE : C.RED);

    function main(now, d, b6) {
      rect(0, 0, 240, 240, C.BG);
      chip(10, 10, 48, DAYS[now.getDay()], C.BLUE, C.TEXT);
      text(70, 15, `${p2(now.getMonth() + 1)}.${p2(now.getDate())}.${now.getFullYear()}`, 2, C.TEXT, C.BG);
      chamfer(10, 48, 220, 78, 6, C.CARD);
      const h12 = now.getHours() % 12 || 12;
      const v = [(h12 / 10) | 0, h12 % 10, (now.getMinutes() / 10) | 0, now.getMinutes() % 10, (now.getSeconds() / 10) | 0, now.getSeconds() % 10];
      [26, 52, 90, 116, 154, 180].forEach((x, i) => digit(x, 73, v[i], C.TEXT, C.CARD));
      colon(77, 73, C.ACCENT, C.CARD);
      colon(141, 73, C.ACCENT, C.CARD);
      chip(172, 53, 46, now.getHours() >= 12 ? "PM" : "AM", C.BLUE, C.TEXT);
      chamfer(10, 137, 105, 43, 5, C.CARD2);
      text(18, 143, "TEMP", 1, C.MUTED, C.CARD2);
      center(12, 158, 101, fmtT(d.temp), 2, C.ACCENT, C.CARD2);
      chamfer(125, 137, 105, 43, 5, C.CARD2);
      text(133, 143, "SPO2", 1, C.MUTED, C.CARD2);
      center(127, 158, 101, d.spo2 ? `${d.spo2}%` : "--%", 2, d.spo2 ? C.PURPLE : C.DISABLED, C.CARD2);
      rect(0, 190, 240, 50, C.BG);
      chip(8, 193, 72, "B1 SET", C.ACCENT, C.TEXT);
      chip(85, 193, 66, "B2 --", C.DISABLED, C.MUTED);
      chip(156, 193, 76, "B3 --", C.DISABLED, C.MUTED);
      chip(8, 216, 66, "B4 --", C.DISABLED, C.MUTED);
      chip(79, 216, 66, "B5 --", C.DISABLED, C.MUTED);
      chip(150, 216, 82, "B6 NEXT", b6 ? C.TEXT : C.BLUE, b6 ? C.BLUE : C.TEXT);
    }
    function climate(d, b6) {
      rect(0, 0, 240, 240, C.BG);
      center(0, 12, 240, "TEMPERATURE", 2, C.TEXT, C.BG);
      const col = thermoColor(d.temp);
      const t = clamp(d.temp, 250, 430), fh = Math.floor(((t - 250) * 104) / 180);
      text(47, 43, "43", 1, C.MUTED, C.BG);
      text(47, 93, "34", 1, C.MUTED, C.BG);
      text(47, 143, "25", 1, C.MUTED, C.BG);
      [49, 99, 149].forEach((y) => rect(69, y, 8, 1, C.DISABLED));
      chamfer(94, 42, 48, 126, 12, C.CARD2);
      chamfer(108, 52, 20, 105, 6, C.BG);
      chamfer(86, 151, 64, 50, 16, C.CARD2);
      chamfer(97, 162, 42, 29, 10, col);
      if (fh) chamfer(112, 156 - fh, 12, fh, 4, col);
      text(151, 81, "THERMO 21", 1, C.MUTED, C.BG);
      center(145, 105, 87, fmtT(d.temp), 2, col, C.BG);
      text(151, 133, "GRAPH 25-43C", 1, C.MUTED, C.BG);
      chip(75, 216, 90, "B6 NEXT", b6 ? C.TEXT : C.BLUE, b6 ? C.BLUE : C.TEXT);
    }
    function oximeter(d, b6) {
      rect(0, 0, 240, 240, C.BG);
      center(0, 12, 240, "OXIMETER 5", 2, C.TEXT, C.BG);
      chamfer(10, 42, 105, 66, 6, C.CARD2);
      text(18, 50, "SPO2", 1, C.MUTED, C.CARD2);
      center(10, 69, 85, d.spo2 ? String(d.spo2) : "--", 3, d.spo2 ? C.PURPLE : C.DISABLED, C.CARD2);
      text(91, 81, "%", 1, C.MUTED, C.CARD2);
      chamfer(125, 42, 105, 66, 6, C.CARD2);
      text(133, 50, "HEART RATE", 1, C.MUTED, C.CARD2);
      center(125, 69, 105, String(d.hr), 3, C.RED, C.CARD2);
      center(125, 94, 105, "BPM", 1, C.MUTED, C.CARD2);
      for (const [x, label, v, col] of [[10, "IR ADC", d.ir, C.ACCENT], [125, "RED ADC", d.red, C.RED]]) {
        chamfer(x, 117, 105, 38, 5, C.CARD);
        text(x + 8, 123, label, 1, C.MUTED, C.CARD);
        center(x, 137, 105, String(v), 1, col, C.CARD);
      }
      chamfer(10, 164, 105, 38, 5, C.CARD);
      text(18, 170, "SENSOR TEMP", 1, C.MUTED, C.CARD);
      center(10, 184, 105, fmtT(d.stemp), 1, C.ACCENT, C.CARD);
      chamfer(125, 164, 105, 38, 5, C.CARD);
      text(133, 170, "STATUS", 1, C.MUTED, C.CARD);
      center(125, 184, 105, "FINGER ON", 1, C.GREEN, C.CARD);
      chip(75, 216, 90, "B6 NEXT", b6 ? C.TEXT : C.BLUE, b6 ? C.BLUE : C.TEXT);
    }
    return { canvas: c, main, climate, oximeter };
  }

  function watchAnim() {
    const lcd = makeLcd();
    return function drawWatch(ctx, t) {
      bg(ctx, "#2DD4E6");
      // screens: clock 10 s, temperature 4 s, oximeter 4 s, like pressing B6
      const CYCLE = 18, k = t % CYCLE;
      const screen = k < 10 ? 0 : k < 14 ? 1 : 2;
      const b6 = (k > 9.7 && k < 10) || (k > 13.7 && k < 14) || k > 17.7;
      const s = Math.floor(t * 2);
      const wob = (a) => Math.round(Math.sin(t * 0.7 + a) * 2);
      const d = {
        temp: 366 + wob(0), stemp: 312 + wob(1),
        spo2: t > 9 ? 98 - (Math.floor(t / 7) % 2) : 0, // the README: SpO2 needs about 10 s of samples
        hr: 72 + Math.round(Math.sin(t * 0.5) * 3),
        ir: 104200 + ((s * 7919) % 900), red: 87300 + ((s * 6007) % 700),
      };
      if (screen === 0) lcd.main(new Date(), d, b6);
      else if (screen === 1) lcd.climate(d, b6);
      else lcd.oximeter(d, b6);

      // the Click board around the display, then the display itself, pixel-exact
      const S = 1.04, size = 240 * S, x = (DW - size) / 2, y = (DH - size) / 2 + 6;
      rr(ctx, x - 22, y - 24, size + 44, size + 40, 12);
      ctx.fillStyle = "#121417";
      ctx.fill();
      ctx.strokeStyle = "#2A2F36";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        for (const px of [x - 13, x + size + 13]) {
          ctx.fillStyle = "#D9B24A";
          ctx.beginPath();
          ctx.arc(px, y + 16 + i * (size - 32) / 7, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      txt(ctx, "IPS DISPLAY 2", x + size / 2, y - 12, { size: 9, weight: 700, color: "#E9ECEF", align: "center", alpha: 0.8 });
      ctx.fillStyle = "#000";
      ctx.fillRect(x - 4, y - 4, size + 8, size + 8);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(lcd.canvas, x, y, size, size);
      ctx.imageSmoothingEnabled = true;
      txt(ctx, "MAX32690", 30, DH - 22, { size: 10, weight: 700, color: "#8B949E" });
      txt(ctx, "RTC 24 · Thermo 21 · Oximeter 5", DW - 30, DH - 22, { size: 9.5, color: "#6E7681", align: "right" });
      txt(ctx, "bare metal", 30, DH - 38, { size: 9, color: "#484F58" });
    };
  }

  /* ================================================================ SoVa DigiFrame (64x64 LED matrix) */
  // A pixel-for-pixel port of the clock screen in SoVa_DigiFrame firmware/src/digiframe64.c:
  // the same RGB565 palette, 5x7 font, owl sprites, moon phase, stars, sun, rain and footer.
  function digiAnim() {
    const C = {
      BLACK: 0x0000, GRAY: 0x8410, DIM: 0x318c, WHITE: 0xffff, PINK: 0xfc5d, PURPLE: 0xa2fd, DARK_PURPLE: 0x40ab,
      CYAN: 0x7e7f, BLUE: 0x349f, DARK_BLUE: 0x096e, GREEN: 0x77ec, LEAF: 0x2b69, YELLOW: 0xffe0, ORANGE: 0xfc80,
      RED: 0xf980, BARK: 0x8b63, BARK_DARK: 0x5142, RAIN_BLUE: 0x2c5f, STAR_DIM: 0x630e, OWL_BROWN: 0x8ac5,
      OWL_DARK: 0x59a3, OWL_TAN: 0xc4ac, OWL_FACE: 0xee73, MOON_LIGHT: 0xffb9, MOON_MID: 0xc5d2,
      MOON_SHADOW: 0x2126, LEAF_LIGHT: 0x6dea,
    };
    const F = {
      " ": [0, 0, 0, 0, 0, 0, 0], "0": [14, 17, 19, 21, 25, 17, 14], "1": [4, 12, 4, 4, 4, 4, 14], "2": [14, 17, 1, 2, 4, 8, 31],
      "3": [30, 1, 1, 14, 1, 1, 30], "4": [2, 6, 10, 18, 31, 2, 2], "5": [31, 16, 16, 30, 1, 1, 30], "6": [14, 16, 16, 30, 17, 17, 14],
      "7": [31, 1, 2, 4, 8, 8, 8], "8": [14, 17, 17, 14, 17, 17, 14], "9": [14, 17, 17, 15, 1, 1, 14], A: [14, 17, 17, 31, 17, 17, 17],
      B: [30, 17, 17, 30, 17, 17, 30], C: [15, 16, 16, 16, 16, 16, 15], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
      F: [31, 16, 16, 30, 16, 16, 16], G: [15, 16, 16, 19, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
      J: [7, 2, 2, 2, 18, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17],
      N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13],
      R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
      V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4],
      Z: [31, 1, 2, 4, 8, 16, 31], "!": [4, 4, 4, 4, 4, 0, 4], "?": [14, 17, 1, 2, 4, 0, 4], ":": [0, 4, 4, 0, 4, 4, 0],
      ".": [0, 0, 0, 0, 0, 12, 12], "-": [0, 0, 0, 31, 0, 0, 0],
    };
    const fb = new Uint16Array(64 * 64);
    const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < 64 && y < 64) fb[y * 64 + x] = c; };
    const box = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
    const hline = (x, y, w, c) => box(x, y, w, 1, c);
    const char = (ch, x, y, s, c) => {
      const rows = F[ch] || F[" "];
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (rows[r] & (1 << (4 - b))) box(x + b * s, y + r * s, s, s, c);
    };
    const text = (s, x, y, sc, c) => { for (const ch of s) { char(ch, x, y, sc, c); x += sc * 6; } };
    const center = (s, y, sc, c) => text(s, Math.trunc((64 - (s.length * 6 - 1) * sc) / 2), y, sc, c);
    const right = (s, y, c) => text(s, 64 - (s.length * 6 - 1), y, 1, c);
    const sprite = (rows, x, y, pal) => rows.forEach((row, r) => [...row].forEach((k, c) => { if (pal[k] !== undefined) put(x + c, y + r, pal[k]); }));
    const shade = (c) => (c >> 1) & 0x7bef;
    let frame = 0;
    const slow = (n) => Math.floor(frame / n);

    const cloud = (x, y, c) => sprite(["......HHHH.......", "...HHHHHHHH.HHH..", ".HHHHHHHHHHHHHHH.", "HHHHHHHHHHHHHHHHH",
      "SSSSSSSSSSSSSSSSS", ".SSSSSSSSSSSSSSS."], x, y, { H: c, S: shade(c) });
    function sun(x, y) {
      const cx = x + 6, cy = y + 5;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = dx * dx + dy * dy;
        if (d <= 17) put(cx + dx, cy + dy, d >= 13 ? C.ORANGE : C.YELLOW);
      }
      if ((slow(12) & 1) === 0) [[0, -6], [0, 6], [-6, 0], [6, 0]].forEach(([a, b]) => put(cx + a, cy + b, C.YELLOW));
      else [[-5, -5], [5, -5], [-5, 5], [5, 5]].forEach(([a, b]) => put(cx + a, cy + b, C.ORANGE));
    }
    const civil = (y, m, d) => { // days_from_civil()
      y -= m <= 2 ? 1 : 0;
      const era = Math.floor(y / 400), yoe = y - era * 400;
      const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
      return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
    };
    function moon(cx, cy, date) {
      const COS = [100, 98, 91, 80, 66, 49, 29, 8, -13, -34, -53, -70, -83, -93, -99, -100, -97, -89, -77, -62, -44, -24, -3, 18, 38, 57, 73, 86, 95, 99];
      let h = ((civil(date.getFullYear(), date.getMonth() + 1, date.getDate()) - civil(2000, 1, 6)) * 100) % 2953;
      if (h < 0) h += 2953;
      const age = Math.floor(h / 100), k = COS[age], waxing = age < 15;
      const half = (yy) => { let w = 0; const rem = (25 - yy * yy) * 100; while ((w + 1) * (w + 1) <= rem) w++; return w; };
      const lit = (dx, w) => (waxing ? dx * 1000 >= k * w : -dx * 1000 >= k * w);
      for (let dy = -5; dy <= 5; dy++) {
        const w = half(dy);
        for (let dx = -5; dx <= 5; dx++) {
          const d = dx * dx + dy * dy;
          if (d > 27) continue;
          put(cx + dx, cy + dy, !lit(dx, w) ? C.MOON_SHADOW : d >= 21 ? C.MOON_MID : C.MOON_LIGHT);
        }
      }
      [[-2, -1], [1, 2], [2, -2]].forEach(([x, yy]) => { if (lit(x, half(yy))) put(cx + x, cy + yy, C.MOON_MID); });
    }
    function stars() {
      const st = [[34, 22], [41, 31], [29, 34], [59, 39], [37, 40], [61, 22], [26, 25]], beat = slow(12);
      st.forEach(([x, y], i) => put(x, y, (beat + i) % 3 === 0 ? C.WHITE : i & 1 ? C.STAR_DIM : C.GRAY));
      const [x, y] = st[beat % 7];
      put(x - 1, y, C.STAR_DIM); put(x + 1, y, C.STAR_DIM); put(x, y - 1, C.STAR_DIM); put(x, y + 1, C.STAR_DIM);
    }
    function rain() {
      const beat = slow(10) % 4;
      for (let i = 0; i < 7; i++) {
        const x = 33 + i * 4, y = 30 + ((i * 5 + beat * 3) % 13);
        put(x, y, C.RAIN_BLUE); put(x - 1, y + 1, C.DARK_BLUE);
      }
    }
    const OWL = { D: C.OWL_DARK, B: C.OWL_BROWN, L: C.OWL_TAN, F: C.OWL_FACE, O: C.ORANGE };
    const HEAD = [".D..........D.", ".DD........DD.", ".BDBBBBBBBBDB.", "BBFFFFBBFFFFBB", "BF....FF....FB", "BF....FF....FB",
      "BF....OO....FB", "BFFFFFOOFFFFFB", ".BBFFFFFFFFBB.", "..BBBBBBBBBB.."];
    const BODY = ["..BBBBBBBBBBBB..", ".DBBLLLLLLLLBBD.", "DDBLLBLLBLLLLBDD", "DDBLLLLLLLLLLBDD", "DDBLBLLBLLBLLBDD",
      "DDBLLLLLLLLLLBDD", ".DBLLBLLBLLBLBD.", ".DDBLLLLLLLLBDD.", "..DDBBBBBBBBDD..", "...DD.O..O.DD..."];
    function eye(x, y, look, night, closed) {
      if (closed) { hline(x, y + 1, 4, C.OWL_DARK); hline(x, y + 2, 4, C.OWL_FACE); return; }
      if (night) { box(x, y, 4, 3, C.YELLOW); box(x + 1 + look, y, 2, 2, C.BLACK); put(x + 1 + look, y, C.WHITE); }
      else { hline(x, y, 4, C.OWL_BROWN); hline(x, y + 1, 4, C.YELLOW); box(x + 1, y + 1, 2, 1, C.BLACK); hline(x, y + 2, 4, C.OWL_FACE); }
    }
    function owl(x, y, night, umbrella) {
      const beat = slow(8) % 8;
      const look = night ? (beat === 1 || beat === 2 ? -1 : beat === 4 || beat === 5 ? 1 : 0) : 0;
      const blink = night ? beat === 7 : beat === 3, hx = x + 1 + look;
      box(0, y + 20, 31, 2, C.BARK); hline(0, y + 22, 28, C.BARK_DARK);
      hline(24, y + 19, 3, C.BARK); put(27, y + 18, C.BARK);
      box(27, y + 16, 3, 2, C.LEAF); put(30, y + 16, C.LEAF_LIGHT);
      box(1, y + 18, 3, 2, C.LEAF); put(2, y + 17, C.LEAF_LIGHT);
      sprite(BODY, x, y + 10, OWL);
      sprite(HEAD, hx, y + 1, OWL);
      eye(hx + 2, y + 5, look, night, blink);
      eye(hx + 8, y + 5, look, night, blink);
      if (umbrella) {
        box(x + 17, y - 1, 1, 12, C.GRAY); put(x + 16, y + 10, C.GRAY);
        hline(x + 6, y - 3, 15, C.PINK); hline(x + 3, y - 2, 21, C.PINK);
        [8, 13, 18].forEach((dx) => put(x + dx, y - 2, C.PURPLE));
        put(x + 3, y - 1, C.PURPLE); put(x + 23, y - 1, C.PURPLE);
      }
    }
    const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    function clockScreen(s, date) {
      const hhmm = `${String(s.h).padStart(2, "0")}:${String(s.m).padStart(2, "0")}`;
      center(hhmm, 2, 2, C.DARK_PURPLE);
      center(hhmm, 1, 2, C.PINK);
      hline(2, 18, 60, C.DARK_PURPLE);
      if (s.sec > 0) hline(2, 18, s.sec, C.PURPLE);
      put(2 + s.sec, 18, C.PINK);
      for (let y = 20; y <= 44; y++) hline(0, y, 64, C.BLACK);
      if (s.wx === "night") { stars(); moon(50, 27, date); }
      else if (s.wx === "clear") { sun(44, 21); cloud(27, 29, C.GRAY); }
      else { cloud(42, 21, C.GRAY); cloud(29, 27, C.DIM); rain(); }
      owl(6, 22, s.wx === "night", s.wx === "rain");
      hline(0, 46, 64, C.DARK_BLUE);
      text(`${DOW[date.getDay()]} ${String(date.getDate()).padStart(2, "0")}`, 1, 48, 1, C.CYAN);
      text(`${s.temp}C`, 1, 57, 1, C.ORANGE);
      right(MON[date.getMonth()], 48, C.CYAN);
      const aqi = String(s.aqi), vx = 64 - (aqi.length * 6 - 1);
      text("AQI", vx - 2 - 17, 57, 1, C.GRAY);
      text(aqi, vx, 57, 1, s.aqi <= 50 ? C.GREEN : s.aqi <= 100 ? C.YELLOW : C.ORANGE);
      put(63, 0, C.GREEN);
    }
    function messageScreen(msg) {
      const period = 64 + msg.length * 6;
      center("MESSAGE", 5, 1, C.CYAN);
      hline(0, 16, 64, C.PURPLE);
      text(msg, 64 - (frame % period), 29, 1, C.PINK);
      hline(0, 47, 64, C.PURPLE);
      center("SOVA", 53, 1, C.GRAY);
    }

    // One showcase cycle: night, day, rain (0.5 s frames, like the firmware), then the app's message.
    const SCENES = [
      { until: 9, wx: "night", h: 23, m: 41, sec0: 12, temp: 2, aqi: 38 },
      { until: 18, wx: "clear", h: 14, m: 5, sec0: 30, temp: 9, aqi: 61 },
      { until: 25, wx: "rain", h: 17, m: 20, sec0: 3, temp: 6, aqi: 44 },
      { until: 32, msg: "HI FROM SOVA!" },
    ];
    const CYCLE = 32;
    const panel = document.createElement("canvas");
    panel.width = panel.height = 64 * 4;
    const pg = panel.getContext("2d");
    let lastKey = "";

    function render(t) {
      const k = t % CYCLE, date = new Date();
      const i = SCENES.findIndex((s) => k < s.until), s = SCENES[i], start = i ? SCENES[i - 1].until : 0;
      frame = s.msg ? Math.floor((k - start) / 0.05) : Math.floor(t / 0.5);
      const key = `${i}:${frame}`;
      if (key === lastKey) return;
      lastKey = key;
      fb.fill(0);
      if (s.msg) messageScreen(s.msg);
      else clockScreen({ ...s, sec: Math.min(59, s.sec0 + Math.floor(k - start)) }, date);
      // LEDs as round dots on a black panel
      pg.fillStyle = "#050607";
      pg.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const c = fb[y * 64 + x];
        const r = ((c >> 11) & 31) * 255 / 31, g = ((c >> 5) & 63) * 255 / 63, b = (c & 31) * 255 / 31;
        pg.fillStyle = c ? `rgb(${r | 0},${g | 0},${b | 0})` : "#14171b";
        pg.beginPath();
        pg.arc(x * 4 + 2, y * 4 + 2, c ? 1.55 : 1.1, 0, Math.PI * 2);
        pg.fill();
      }
    }

    return (ctx, t) => {
      bg(ctx, "#FC5DA8");
      render(t);
      const size = 220, x = (DW - size) / 2 + 7, y = (DH - size) / 2 + 4;
      rr(ctx, x - 16, y - 16, size + 32, size + 32, 10); // 3D-printed frame
      ctx.fillStyle = "#1A1C20";
      ctx.fill();
      ctx.strokeStyle = "#2E3238";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      glow(ctx, x + size / 2, y + size / 2, size * 0.75, "#FC5DA8", 0.08);
      ctx.drawImage(panel, x, y, size, size);
      ctx.strokeStyle = "rgba(255,255,255,.05)"; // seams between the four 32x32 panels
      ctx.beginPath();
      ctx.moveTo(x + size / 2, y); ctx.lineTo(x + size / 2, y + size);
      ctx.moveTo(x, y + size / 2); ctx.lineTo(x + size, y + size / 2);
      ctx.stroke();
      txt(ctx, "EK-RA8D2", 30, DH - 22, { size: 10, weight: 700, color: "#8B949E" });
      txt(ctx, "Zephyr", 30, DH - 38, { size: 9, color: "#484F58" });
      txt(ctx, "4 panels · one FT900", DW - 30, DH - 22, { size: 9.5, color: "#6E7681", align: "right" });
      txt(ctx, "Telegram · SoVa app", DW - 30, DH - 38, { size: 9, color: "#484F58", align: "right" });
    };
  }

  /* ================================================================ mounting */
  /* ============================================================= VoiceCommander
   * Speech -> recognizer -> reply and command: "Эй, Сова!" wakes it, then one word acts on the DigiFrame. */
  function voiceAnim() {
    const LIME = "#CCEF00", BLUE = "#4C9AFF";
    const WORDS = [["Погода", "weather screen", "Показываю погоду."], ["Ярче", "brightness +25%", "Делаю ярче."], ["Сердце", "beating heart", "Показываю сердце."]];
    const HEART = ["01100110", "11111111", "11111111", "01111110", "00111100", "00011000"];
    const SUN = ["10011001", "01000010", "00111100", "10111101", "00111100", "01000010", "10011001"];
    const LEN = 6;
    return (ctx, t) => {
      const turn = Math.floor(t / LEN) % WORDS.length, k = t % LEN, [word, action, reply] = WORDS[turn];
      const wake = k < 1.3, command = k > 2.4 && k < 3.4, talking = wake || command, awake = k > 1.3 && k < 3.6, acted = k > 3.6;
      bg(ctx, awake ? BLUE : LIME);
      txt(ctx, "RA8M1 · CORTEX-M85", 165, 37, { size: 11, weight: 700, color: "#8B949E" });
      // microphone signal
      const mid = 118;
      for (let i = 0; i < 46; i++) {
        const v = Math.abs(Math.sin(i * 0.9 + t * 9) * Math.sin(i * 0.31 + t * 4)) * Math.sin((i / 45) * Math.PI);
        const h = 2 + (talking ? 44 * v : 3 * v);
        ctx.fillStyle = talking ? LIME : "rgba(139,148,158,.6)";
        rr(ctx, 24 + i * 6.2, mid - h, 3.4, h * 2, 1.6);
        ctx.fill();
      }
      const said = wake ? "«Эй, Сова!»" : awake && k < 2.4 ? "🔊 Слушаю." : k < 3.6 ? `«${word}»` : `🔊 ${reply}`;
      txt(ctx, said, 24, 196, { size: 22, weight: 800, font: SANS, color: "#F0F6FC" });
      // recognizer score
      const score = wake ? seg(k, 0.3, 1.2) : k > 2.4 ? seg(k, 2.5, 3.3) : 0;
      rr(ctx, 24, 226, 280, 8, 4); ctx.fillStyle = "rgba(139,148,158,.22)"; ctx.fill();
      if (score > 0.03) { rr(ctx, 24, 226, 280 * score * 0.96, 8, 4); ctx.fillStyle = score > 0.7 ? LIME : BLUE; ctx.fill(); }
      txt(ctx, awake ? "listening for a command" : acted ? `Wi-Fi → ${action}` : "keyword CNN, offline", 24, 256, { size: 12, color: acted ? LIME : "#8B949E" });
      // the frame
      const X = 372, Y = 82, C = 18, art = acted ? (turn === 2 ? HEART : SUN) : null;
      rr(ctx, X - 12, Y - 12, 8 * C + 24, 8 * C + 24, 12); ctx.fillStyle = "#05070A"; ctx.fill();
      ctx.strokeStyle = "#30363D"; ctx.lineWidth = 2; ctx.stroke();
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const on = art && art[r - 1]?.[c] === "1";
        ctx.fillStyle = on ? (turn === 2 ? "#FF5C7A" : "#FFC83D") : "rgba(139,148,158,.16)";
        ctx.globalAlpha = on ? (turn === 1 ? 0.45 + 0.55 * seg(k, 3.8, 4.8) : 0.8 + 0.2 * Math.sin(t * 5)) : 1;
        ctx.beginPath(); ctx.arc(X + C * (c + 0.5), Y + C * (r + 0.5), 6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      txt(ctx, "SoVa DigiFrame", X + 4 * C, Y + 8 * C + 32, { size: 11, weight: 600, align: "center", color: "#8B949E" });
    };
  }

  /* ================================================================ SoVa App
   * A phone going through the five tabs of the app (ui/SoVaApp.kt), dark Material 3 theme, Russian UI.
   * The content is sample data. */
  function sovaAnim() {
    const M = { bg: "#141218", bar: "#211F26", card: "#2B2930", chip: "#4A4458", on: "#E6E0E9", dim: "#CAC4D0", line: "#49454F", pri: "#D0BCFF", onPri: "#381E72", mine: "#4F378B" };
    // Material icons, 24x24
    const TABS = [
      { ru: "Чат", en: "Chat", note: "realtime, Firestore", icon: "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z", draw: chat },
      { ru: "Покупки", en: "Shopping", note: "shared list, prices", icon: "M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z", draw: shopping },
      { ru: "Спорт", en: "Sport", note: "Health Connect", icon: "M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z", draw: sport },
      { ru: "Питание", en: "Nutrition", note: "diary and recipes", icon: "M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z", draw: food },
      { ru: "Рамка", en: "DigiFrame", note: "remote control", icon: "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z", draw: frameTab },
    ].map((x) => ({ ...x, path: new Path2D(x.icon) }));
    // res/drawable/ic_launcher_foreground.xml
    const OWL = [
      ["#6D4C41", "M33,42 L35,24 L47,35 Z M75,42 L73,24 L61,35 Z"],
      ["#5D4037", "M25,64 a7,15 0 1,0 14,0 a7,15 0 1,0 -14,0 Z M69,64 a7,15 0 1,0 14,0 a7,15 0 1,0 -14,0 Z"],
      ["#8D6E63", "M30,58 a24,27 0 1,0 48,0 a24,27 0 1,0 -48,0 Z"],
      ["#D7CCC8", "M41,71 a13,12 0 1,0 26,0 a13,12 0 1,0 -26,0 Z"],
      ["#FFA000", "M42,85 a4,2 0 1,0 8,0 a4,2 0 1,0 -8,0 Z M58,85 a4,2 0 1,0 8,0 a4,2 0 1,0 -8,0 Z"],
      ["#FFE0B2", "M33,50 a11,11 0 1,0 22,0 a11,11 0 1,0 -22,0 Z"],
      ["#FFE0B2", "M53,50 a11,11 0 1,0 22,0 a11,11 0 1,0 -22,0 Z"],
      ["#FFFFFF", "M37,50 a7,7 0 1,0 14,0 a7,7 0 1,0 -14,0 Z"],
      ["#3E2723", "M40,51 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 Z"],
      ["#FFFFFF", "M44,49 a1.4,1.4 0 1,0 2.8,0 a1.4,1.4 0 1,0 -2.8,0 Z"],
      ["#FFA000", "M50,57 L58,57 L54,64 Z"],
    ].map(([c, d]) => [c, new Path2D(d)]);
    const WINK = new Path2D("M57,51 Q64,57 71,51");

    const SW = 190, BAR = 25, NAV = 38, SH = 287, CH = SH - BAR - NAV; // screen, top bar, navigation, content
    const LEN = 3.4, SLIDE = 0.35;
    const fill = (ctx, x, y, w, h, r, c) => { rr(ctx, x, y, w, h, r); ctx.fillStyle = c; ctx.fill(); };
    const say = (ctx, s, x, y, size, o = {}) => txt(ctx, s, x, y, { font: SANS, color: M.on, size, ...o });
    const bar = (ctx, x, y, w, p, c = M.pri) => {
      fill(ctx, x, y, w, 5, 2.5, M.line);
      if (p > 0.03) fill(ctx, x, y, w * p, 5, 2.5, c);
    };
    const icon = (ctx, path, x, y, size, c) => {
      ctx.save();
      ctx.translate(x - size / 2, y - size / 2);
      ctx.scale(size / 24, size / 24);
      ctx.fillStyle = c;
      ctx.fill(path);
      ctx.restore();
    };

    // every tab draws into SW x CH; k = seconds since it opened
    function chat(ctx, k) {
      const MSG = [
        [0, "Что купить домой?", 112, "18:02"],
        [1, "Молоко и яблоки 🍎", 120, "18:03", 0.5],
        [0, "Уже в списке 👍", 104, "18:04", 1.1],
        [1, "Отправь сову на рамку 🦉", 146, "18:05", 1.9],
      ];
      MSG.forEach(([mine, s, w, time, at = -1], i) => {
        const p = ease(seg(k, at, at + 0.25));
        if (p <= 0) return;
        const y = 8 + i * 43 + (1 - p) * 10, x = mine ? SW - 8 - w : 30;
        if (!mine) { fill(ctx, 8, y + 18, 18, 18, 9, M.chip); say(ctx, "🦉", 17, y + 27.5, 10, { align: "center" }); }
        fill(ctx, x, y, w, 36, 10, mine ? M.mine : M.card);
        say(ctx, s, x + 9, y + 13, 10.5);
        say(ctx, time, x + w - 8, y + 27, 7.5, { align: "right", color: M.dim });
      });
      rr(ctx, 8, CH - 34, SW - 40, 27, 7);
      ctx.strokeStyle = M.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      say(ctx, "Сообщение", 18, CH - 20, 10, { color: M.dim });
      say(ctx, "➤", SW - 17, CH - 20, 13, { align: "center", color: M.pri });
    }
    function shopping(ctx, k) {
      const ITEMS = [["Молоко · 2 л", "в прошлый раз 320 дин.", 0.8], ["Яблоки · 1 кг", "в прошлый раз 150 дин.", 1.6], ["Хлеб", "в прошлый раз 95 дин.", 2.3], ["Кофе", "в прошлый раз 690 дин.", 99]];
      const bought = ITEMS.filter((x) => k > x[2]).length;
      say(ctx, "Купить (4)", 32, 13, 9.5, { align: "center", weight: 700, color: M.pri });
      say(ctx, "Все продукты", 98, 13, 9.5, { align: "center", color: M.dim });
      say(ctx, "История", 160, 13, 9.5, { align: "center", color: M.dim });
      ctx.fillStyle = M.line; ctx.fillRect(0, 25, SW, 1);
      ctx.fillStyle = M.pri; ctx.fillRect(6, 24, 52, 2);
      ITEMS.forEach(([name, price, at], i) => {
        const y = 36 + i * 36, on = k > at;
        rr(ctx, 11, y + 6, 14, 14, 3);
        if (on) { ctx.fillStyle = M.pri; ctx.fill(); } else { ctx.strokeStyle = M.dim; ctx.lineWidth = 1.5; ctx.stroke(); }
        if (on) {
          ctx.strokeStyle = M.onPri; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(14, y + 13); ctx.lineTo(17, y + 16); ctx.lineTo(22, y + 10); ctx.stroke();
        }
        say(ctx, name, 35, y + 8, 11.5, { color: on ? M.dim : M.on });
        if (on) { const w = ctx.measureText(name).width; ctx.fillStyle = M.dim; ctx.fillRect(35, y + 8, w * ease(seg(k, at, at + 0.2)), 1); }
        say(ctx, price, 35, y + 22, 8.5, { color: M.dim });
      });
      if (bought) {
        fill(ctx, 10, CH - 36, 134, 27, 13.5, M.pri);
        say(ctx, `Завершить покупки (${bought})`, 77, CH - 22, 9.5, { align: "center", weight: 600, color: M.onPri });
      }
      fill(ctx, SW - 38, CH - 40, 30, 30, 9, M.mine);
      say(ctx, "+", SW - 23, CH - 25, 18, { align: "center" });
    }
    function sport(ctx, k) {
      const p = ease(seg(k, 0.2, 1.6)), steps = Math.round(8640 * p);
      fill(ctx, 8, 6, SW - 16, 46, 10, M.card);
      say(ctx, "Уровень 7", 18, 20, 11, { weight: 700 });
      say(ctx, "640 / 900 XP", SW - 18, 20, 8.5, { align: "right", color: M.dim });
      bar(ctx, 18, 36, SW - 36, 0.71 * p);
      fill(ctx, 8, 58, SW - 16, 86, 10, M.card);
      say(ctx, "Сегодня", 18, 71, 9.5, { color: M.dim });
      const n = String(steps).replace(/\B(?=(\d{3})+$)/g, " ");
      say(ctx, n, 18, 90, 19, { weight: 800 });
      const w = ctx.measureText(n).width;
      say(ctx, "/ 10 000 шагов", 23 + w, 93, 9, { color: M.dim });
      bar(ctx, 18, 105, SW - 36, 0.864 * p);
      say(ctx, "🔥 412 ккал", 18, 128, 9.5);
      say(ctx, "⏱️ 46 мин", SW - 18, 128, 9.5, { align: "right" });
      fill(ctx, 8, 150, SW - 16, 66, 10, M.card);
      say(ctx, "Сон 😴", 18, 164, 9.5, { color: M.dim });
      say(ctx, "7 ч 42 мин", SW - 18, 164, 11, { weight: 700, align: "right" });
      let x = 18;
      [[0.2, "#3F51B5", "Глуб."], [0.52, "#64B5F6", "Лёгк."], [0.23, "#9C27B0", "REM"], [0.05, "#FFB74D", ""]].forEach(([f, c, label]) => {
        const len = (SW - 36) * f;
        ctx.fillStyle = c;
        ctx.fillRect(x, 178, len * p, 11);
        if (label) say(ctx, label, x, 202, 8, { color: M.dim });
        x += len;
      });
    }
    function food(ctx, k) {
      const p = ease(seg(k, 0.2, 1.4)), added = k > 1.9, eaten = Math.round(1240 * p) + (added ? 320 : 0);
      fill(ctx, 8, 6, SW - 16, 76, 10, M.card);
      [["2000", "цель"], [`−${eaten}`, "съедено"], ["+412", "сожжено"], [String(2412 - eaten), "осталось"]].forEach(([v, label], i) => {
        const x = 29 + i * 44;
        say(ctx, v, x, 21, 12, { weight: 700, align: "center", color: i === 3 ? M.pri : M.on });
        say(ctx, label, x, 35, 8, { align: "center", color: M.dim });
      });
      bar(ctx, 18, 47, SW - 36, eaten / 2412);
      say(ctx, "Белки 74 г · Углеводы 150 г · Жиры 48 г", SW / 2, 67, 8, { align: "center", color: M.dim });
      [["🍳 Завтрак", "Овсянка с ягодами", 420], ["🍲 Обед", "Курица с рисом", 820], ["🥗 Ужин", "Салат с тунцом", added ? 320 : 0]].forEach(([meal, dish, kcal], i) => {
        const y = 90 + i * 44;
        say(ctx, meal, 12, y + 10, 11.5, { weight: 600 });
        if (kcal) { say(ctx, `${kcal} ккал`, SW - 32, y + 10, 9, { align: "right" }); say(ctx, dish, 12, y + 26, 9.5, { color: M.dim }); }
        fill(ctx, SW - 25, y + 3, 14, 14, 7, M.pri);
        say(ctx, "+", SW - 18, y + 9.5, 12, { align: "center", weight: 700, color: M.onPri });
        ctx.fillStyle = M.line;
        ctx.fillRect(8, y + 38, SW - 16, 1);
      });
    }
    function frameTab(ctx, k) {
      const pic = k < 1 ? 0 : k < 2.1 ? 1 : 2, now = ["❤️ Сердце", "🦉 Совушки", "🌈 Радуга"][pic];
      fill(ctx, 8, 6, SW - 16, 56, 10, M.card);
      say(ctx, "SoVa DigiFrame 🦉", 18, 19, 10.5, { weight: 700 });
      fill(ctx, 18, 31, 7, 7, 3.5, "#3FB950");
      say(ctx, "В сети", 30, 35, 9.5);
      say(ctx, `Сейчас: ${now}`, 18, 51, 9.5, { color: M.dim });
      fill(ctx, 8, 68, SW - 16, 88, 10, M.card);
      say(ctx, "Картинка", 18, 81, 10.5, { weight: 700 });
      [["❤️ Сердце", 18, 92, 72], ["🦉 Совушки", 95, 92, 78], ["🌈 Радуга", 18, 123, 72], ["✨ Звёзды", 95, 123, 72]].forEach(([s, x, y, w], i) => {
        rr(ctx, x, y, w, 25, 7);
        if (i === pic) { ctx.fillStyle = M.chip; ctx.fill(); }
        ctx.strokeStyle = i === pic ? M.chip : M.line;
        ctx.lineWidth = 1;
        ctx.stroke();
        say(ctx, s, x + w / 2, y + 13, 9.5, { align: "center" });
      });
      const v = 0.45 + 0.35 * ease(seg(k, 2.2, 3));
      fill(ctx, 8, 162, SW - 16, 54, 10, M.card);
      say(ctx, "Яркость", 18, 176, 10.5, { weight: 700 });
      say(ctx, `${Math.round(v * 100)}%`, SW - 18, 176, 10.5, { align: "right" });
      bar(ctx, 18, 195, SW - 36, v);
      fill(ctx, 18 + (SW - 36) * v - 2, 189, 4, 17, 2, M.pri);
    }

    return (ctx, t) => {
      const n = Math.floor(t / LEN), k = t - n * LEN, cur = n % TABS.length, prev = (cur + TABS.length - 1) % TABS.length;
      const slide = n ? ease(seg(k, 0, SLIDE)) : 1;
      bg(ctx, "#D0BCFF");

      // left: the app and its tabs
      ctx.save();
      ctx.translate(8, 50);
      ctx.scale(0.78, 0.78);
      OWL.forEach(([c, path]) => { ctx.fillStyle = c; ctx.fill(path); });
      ctx.strokeStyle = "#3E2723";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.stroke(WINK);
      ctx.restore();
      txt(ctx, "SoVa", 86, 86, { size: 26, weight: 800, font: SANS, color: "#F0F6FC" });
      txt(ctx, "private app for two", 87, 108, { size: 11, color: "#8B949E" });
      TABS.forEach((tab, i) => {
        const y = 150 + i * 31, on = i === cur;
        if (on) fill(ctx, 22, y - 14, 266, 28, 8, "rgba(208,188,255,.13)");
        icon(ctx, tab.path, 40, y, 15, on ? M.pri : "#6E7681");
        txt(ctx, tab.en, 58, y, { size: 13.5, weight: 700, font: SANS, color: on ? "#F0F6FC" : "#8B949E" });
        txt(ctx, tab.note, 280, y, { size: 10.5, color: on ? M.pri : "#6E7681", align: "right" });
      });

      // right: the phone
      const X = 336, Y = 14;
      fill(ctx, X - 6, Y - 6, SW + 12, SH + 12, 20, "#050507");
      ctx.strokeStyle = "#3A3A42";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.save();
      rr(ctx, X, Y, SW, SH, 15);
      ctx.clip();
      ctx.translate(X, Y);
      ctx.fillStyle = M.bg;
      ctx.fillRect(0, 0, SW, SH);
      const page = (tab, dx, at) => {
        ctx.save();
        ctx.translate(dx, 0);
        say(ctx, tab.ru, SW / 2, 14, 12.5, { align: "center", weight: 600 });
        ctx.translate(0, BAR);
        tab.draw(ctx, at);
        ctx.restore();
      };
      if (slide < 1) page(TABS[prev], -SW * slide, LEN);
      page(TABS[cur], SW * (1 - slide), k);
      // navigation bar; the next tab is tapped just before the switch
      ctx.fillStyle = M.bar;
      ctx.fillRect(0, SH - NAV, SW, NAV);
      TABS.forEach((tab, i) => {
        const x = (SW / 5) * (i + 0.5), y = SH - NAV + 13, on = i === cur;
        if (on) fill(ctx, x - 15, y - 9, 30, 18, 9, M.chip);
        icon(ctx, tab.path, x, y, 12, on ? "#E8DEF8" : M.dim);
        say(ctx, tab.ru, x, SH - 9, 7.8, { align: "center", weight: on ? 700 : 500, color: on ? M.on : M.dim });
      });
      const tap = seg(k, LEN - 0.3, LEN);
      if (tap > 0) {
        ctx.fillStyle = `rgba(208,188,255,${0.45 * (1 - tap)})`;
        ctx.beginPath();
        ctx.arc((SW / 5) * (((cur + 1) % 5) + 0.5), SH - NAV + 15, 5 + 15 * tap, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
  }

  const ANIMS = { voice: voiceAnim, sdk: () => drawSdk, core: () => drawCore, watch: watchAnim, digiframe: digiAnim, sova: sovaAnim };
  const STILL = { voice: 4.6, sdk: 2.6, core: 5.6, watch: 4, digiframe: 4, sova: 2.6 }; // frame shown when motion is reduced

  function mount(host, kind) {
    if (!ANIMS[kind]) return;
    const draw = ANIMS[kind]();
    const cv = document.createElement("canvas");
    cv.className = "card-anim";
    cv.setAttribute("role", "img");
    host.prepend(cv);
    const ctx = cv.getContext("2d");
    let W = 0, H = 0, dpr = 1, running = false, t = STILL[kind], last = 0;

    const paint = () => {
      if (!W || !H) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const s = Math.max(W / DW, H / DH); // cover the card
      ctx.translate((W - DW * s) / 2, (H - DH * s) / 2);
      ctx.scale(s, s);
      draw(ctx, t);
    };
    const frame = (now) => {
      if (!running) return;
      t += Math.min(0.05, (now - last) / 1000);
      last = now;
      paint();
      requestAnimationFrame(frame);
    };
    new ResizeObserver(() => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = host.clientWidth;
      H = host.clientHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      paint();
    }).observe(host);
    if (reduceMotion) return;
    new IntersectionObserver(([e]) => {
      const vis = e.isIntersecting && !document.hidden;
      if (vis && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
      if (!vis) running = false;
    }, { threshold: 0.05 }).observe(host);
  }

  window.ProjectAnims = { mount };
})();
