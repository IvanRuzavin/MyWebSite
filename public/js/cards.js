/* Animated project cards, drawn on <canvas>. Plain JS, no build step.
 *
 *   sdk    mikroSDK v2: one API call travels APP -> DRV -> HAL -> HAL_LL -> register, on a different MCU each time
 *   core   CORE packages: reset -> vector table -> clock tree -> .data/.bss -> stack -> main()
 *   watch  ADI SmartWatch: the MAX32690 dashboard, ported from ui/clock_ui.c + ui/gfx.c (240x240, RGB565)
 *   tz     TrustZone demo: S / NSC / NS partition, a gateway call, and Non-secure attacks that the hardware blocks
 *
 * Each animation draws into a fixed 560 x 315 design box that is scaled to the card. */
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

    txt(ctx, "mikroSDK v2 · one API, every MCU", 20, 16.5, { size: 12, weight: 700, color: "#E6EDF3" });
    rr(ctx, 262, 6, 156, 20, 10);
    ctx.fillStyle = "#161B22";
    ctx.fill();
    ctx.strokeStyle = "#30363D";
    ctx.stroke();
    txt(ctx, `target  ${tg.mcu}`, 340, 16.5, { size: 11, weight: 700, color: "#CCEF00", align: "center" });

    const x0 = 92, w = 448, h = 38, gap = 12, top = 42;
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
      rr(ctx, 12, y + 9, 48, 20, 10);
      ctx.fillStyle = on ? L.color : "#161B22";
      ctx.globalAlpha = on ? fade : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = L.color;
      ctx.lineWidth = 1;
      ctx.stroke();
      txt(ctx, L.tag, 36, y + 19.5, { size: 9.5, weight: 700, align: "center", color: on && fade > 0.5 ? "#0D1117" : L.color });
      // node
      rr(ctx, x0, y, w, h, 10);
      ctx.fillStyle = now ? "rgba(255,255,255,.07)" : "#11161D";
      ctx.fill();
      ctx.strokeStyle = on ? L.color : "#262D36";
      ctx.globalAlpha = on ? 0.35 + 0.65 * fade : 1;
      ctx.lineWidth = now ? 2 : 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      txt(ctx, code, x0 + 14, y + 14, { size: 12.5, weight: 600, color: on ? "#F0F6FC" : "#6E7681", alpha: on ? 0.4 + 0.6 * fade : 1 });
      txt(ctx, file, x0 + 14, y + 29, { size: 9, color: on ? L.color : "#484F58", alpha: on ? 0.4 + 0.6 * fade : 1 });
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

    txt(ctx, "CORE · from reset to main()", 20, 16.5, { size: 12, weight: 700, color: "#E6EDF3" });
    txt(ctx, tg.mcu, 418, 16.5, { size: 11, weight: 700, color: "#E2B04D", align: "right" });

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

  /* ================================================================ TrustZone */
  const TZ_BOARDS = [
    { board: "EK-RA6M4", mcu: "RA6M4 · Cortex-M33", regions: [["CODE FLASH", 512, 32, 480], ["DATA FLASH", 4, 0, 4], ["SRAM", 128, 0, 128]] },
    { board: "EK-RA8M1", mcu: "RA8M1 · Cortex-M85", regions: [["CODE FLASH", 992, 32, 992], ["DATA FLASH", 2, 0, 10], ["SRAM0", 384, 0, 0], ["SRAM1", 0, 0, 512]] },
    { board: "FPB-RA4E1", mcu: "RA4E1 · Cortex-M33", regions: [["CODE FLASH", 256, 32, 224], ["DATA FLASH", 4, 0, 4], ["SRAM", 64, 0, 64]] },
  ];
  const TZ_S = "#3FE07A", TZ_NSC = "#FFD23F", TZ_NS = "#FF4D5E";

  function drawTz(ctx, t) {
    bg(ctx, "#3FE07A");
    const CYCLE = 10;
    const n = Math.floor(t / CYCLE), k = t - n * CYCLE;
    const B = TZ_BOARDS[n % TZ_BOARDS.length];

    // the two worlds and the door between them
    const box = (x, label, sub, color, lit) => {
      rr(ctx, x, 30, 176, 42, 10);
      ctx.fillStyle = "#11161D";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.globalAlpha = lit ? 1 : 0.55;
      ctx.lineWidth = lit ? 2 : 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (lit) glow(ctx, x + 88, 51, 80, color, 0.18);
      txt(ctx, label, x + 14, 45, { size: 12, weight: 700, color });
      txt(ctx, sub, x + 14, 61, { size: 9, color: "#8B949E" });
    };
    const gwCall = seg(k, 1.8, 3.4), attack1 = seg(k, 3.6, 5.6), attack2 = seg(k, 5.8, 7.8);
    box(14, "test_s · SECURE", "keys · boot · drivers", TZ_S, gwCall > 0.85 && gwCall < 1);
    box(370, "test_ns · NON-SECURE", "the application", TZ_NS, k > 1.8 && k < 8);
    rr(ctx, 236, 33, 88, 36, 8);
    ctx.fillStyle = gwCall > 0.3 && gwCall < 1 ? "rgba(255,210,63,.22)" : "#11161D";
    ctx.fill();
    ctx.strokeStyle = TZ_NSC;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    txt(ctx, "NSC", 280, 45, { size: 11, weight: 800, color: TZ_NSC, align: "center" });
    txt(ctx, "gateways", 280, 59, { size: 8.5, color: "#C9A227", align: "center" });

    // partition bars
    const x0 = 104, bw = 300, top = 94, rh = 22, gap = B.regions.length > 3 ? 12 : 22;
    const reveal = ease(seg(k, 0.1, 1.5));
    const geo = B.regions.map(([name, s, nsc, ns], i) => {
      const sOnly = s, total = s + nsc + ns; // docs: S excludes the NSC part (S 256 + NSC 32 + NS 224)
      const y = top + i * (rh + gap);
      const ws = (bw * sOnly) / total, wn = (bw * nsc) / total, wns = (bw * ns) / total;
      txt(ctx, name, 14, y + rh / 2, { size: 9.5, weight: 700, color: "#C9D1D9" });
      rr(ctx, x0, y, bw, rh, 5);
      ctx.fillStyle = "#0D1117";
      ctx.fill();
      ctx.save();
      rr(ctx, x0, y, bw, rh, 5);
      ctx.clip();
      const clipW = bw * reveal;
      ctx.beginPath();
      ctx.rect(x0, y, clipW, rh);
      ctx.clip();
      ctx.fillStyle = TZ_S;
      ctx.fillRect(x0, y, ws, rh);
      ctx.fillStyle = TZ_NSC;
      ctx.fillRect(x0 + ws, y, Math.max(nsc ? 3 : 0, wn), rh);
      ctx.fillStyle = TZ_NS;
      ctx.fillRect(x0 + ws + wn, y, wns, rh);
      ctx.restore();
      const sizes = [["S", s], ["NSC", nsc], ["NS", ns]].filter((v) => v[1]).map(([w, v]) => `${w} ${v}K`).join(" · ");
      txt(ctx, sizes, x0 + bw + 10, y + rh / 2, { size: 8.5, color: "#8B949E" });
      return { y, ws, wn, sOnly, ns };
    });

    // a dot flying from test_ns to a target, with a trail
    const fly = (p, tx, ty, color) => {
      const sx = 458, sy = 72, cx = (sx + tx) / 2 + 40, cy = Math.min(sy, ty) - 10;
      const pt = (u) => [(1 - u) * (1 - u) * sx + 2 * (1 - u) * u * cx + u * u * tx, (1 - u) * (1 - u) * sy + 2 * (1 - u) * u * cy + u * u * ty];
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      for (let u = 0; u <= p; u += 0.04) { const [x, y] = pt(u); u ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
      ctx.setLineDash([]);
      const [x, y] = pt(p);
      glow(ctx, x, y, 14, color, 0.9);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    };
    const blocked = (x, y, p) => {
      const r = 8 + 18 * p;
      ctx.strokeStyle = TZ_NS;
      ctx.globalAlpha = 1 - p * 0.6;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 6);
      ctx.lineTo(x + 6, y + 6);
      ctx.moveTo(x + 6, y - 6);
      ctx.lineTo(x - 6, y + 6);
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    let status = ["SAU CONFIGURED · BOUNDARY: MATCH", TZ_S];
    if (k >= 1.8 && k < 3.5) {
      // tz_ns_started(): NS -> NSC -> S
      const p = gwCall;
      if (p < 0.5) fly(p * 2 * 0.999, 280, 51, TZ_NSC);
      else {
        const u = (p - 0.5) * 2, x = 236 - (236 - 190) * u;
        glow(ctx, x, 51, 14, TZ_NSC, 0.9);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x, 51, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      status = p < 0.85 ? ["tz_ns_started()  NS -> NSC -> S", TZ_NSC] : ["NSC CALL ALLOWED", TZ_S];
    }
    const attack = (p, g, label, verdict) => {
      const tx = x0 + Math.max(10, g.ws * 0.45), ty = g.y + rh / 2;
      if (p < 0.6) fly(p / 0.6, tx, ty, TZ_NS);
      else blocked(tx, ty, (p - 0.6) / 0.4);
      status = p < 0.6 ? [label, TZ_NS] : [verdict, TZ_S];
    };
    const sramIdx = B.regions.findIndex((r) => r[0].startsWith("SRAM") && r[1] - r[2] > 0);
    if (k >= 3.6 && k < 5.7 && geo[0].sOnly) attack(attack1, geo[0], "test_ns: LDR [0xC0DEF00D secret]", "SECUREFAULT: CAUGHT · READ: PASS");
    if (k >= 5.8 && k < 7.9 && sramIdx >= 0) attack(attack2, geo[sramIdx], "test_ns: STR 0xA5A55A5A -> secret", "BUSFAULT: CAUGHT · WRITE: PASS");
    if (k >= 7.9) status = ["ACCESS TEST SUMMARY · ALL REGIONS: PASS", TZ_S];

    // status line, like the IPS display footer, plus the status LED
    const sy = DH - 30;
    rr(ctx, 14, sy - 13, DW - 28, 26, 6);
    ctx.fillStyle = "#0A0D12";
    ctx.fill();
    ctx.strokeStyle = "#21262D";
    ctx.stroke();
    txt(ctx, status[0], 28, sy, { size: 10.5, weight: 700, color: status[1] });
    const ledOn = k >= 7.9;
    if (ledOn) glow(ctx, DW - 34, sy, 16, TZ_S, 0.9);
    ctx.fillStyle = ledOn ? TZ_S : "#173A1F";
    ctx.beginPath();
    ctx.arc(DW - 34, sy, 5, 0, Math.PI * 2);
    ctx.fill();
    txt(ctx, `${B.board}  ${B.mcu}`, DW - 50, sy, { size: 9, color: "#6E7681", align: "right" });
  }

  /* ================================================================ mounting */
  const ANIMS = { sdk: () => drawSdk, core: () => drawCore, watch: watchAnim, tz: () => drawTz };
  const STILL = { sdk: 2.6, core: 5.6, watch: 4, tz: 4.9 }; // frame shown when motion is reduced

  function pill(ctx, label) {
    if (!label) return;
    ctx.font = `700 9.5px ${MONO}`;
    const s = label.toUpperCase().split("").join(String.fromCharCode(8202)); // hair spaces, like the badge's letter-spacing
    const w = ctx.measureText(s).width + 20, x = DW - 12 - w;
    rr(ctx, x, 6, w, 20, 10);
    ctx.fillStyle = "rgba(13,17,23,.85)";
    ctx.fill();
    ctx.strokeStyle = "rgba(204,239,0,.55)";
    ctx.lineWidth = 1;
    ctx.stroke();
    txt(ctx, s, x + w / 2, 16.5, { size: 9.5, weight: 700, color: "#CCEF00", align: "center" });
  }

  function mount(host, kind, label) {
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
      pill(ctx, label);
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
