#!/usr/bin/env python3
"""Write public/data/vendors.json from a MikroE core_packages checkout.

Only the git tree is read, so a blobless clone is enough:
    git clone --filter=blob:none --no-checkout --depth 1 \
        https://github.com/MikroElektronika/core_packages.git /tmp/core_packages
    python tools/update_vendors.py /tmp/core_packages
"""
import datetime as dt
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

VENDORS = {  # core_packages folder -> display name
    "stm": "STMicro", "renesas": "Renesas", "microchip": "Microchip", "nxp": "NXP",
    "infineon": "Infineon", "silabs": "Silicon Labs", "gigadevice": "GigaDevice",
    "nuvoton": "Nuvoton", "toshiba": "Toshiba", "holtek": "Holtek", "arterytek": "Artery",
    "abov": "ABOV", "mindmotion": "MindMotion", "geehy": "Geehy", "hdsc": "HDSC", "ti": "TI",
    "cmsemicon": "CMSemicon", "sonix": "Sonix", "nordic": "Nordic", "espressif": "Espressif",
    "adi": "Analog Devices", "hpmicro": "HPMicro",
}
ALIASES = {"pic32": "microchip", "sam": "microchip"}
ARCHES = {  # top-level folder -> (label, owner vendor or None)
    "ARM": ("Arm Cortex-M", None), "RISCV": ("RISC-V", None),
    "PIC": ("PIC 8-bit", "microchip"), "dsPIC": ("dsPIC · PIC24", "microchip"),
    "PIC32": ("PIC32 MIPS", "microchip"), "AVR": ("AVR", "microchip"),
    "RX": ("Renesas RX", "renesas"), "RL78": ("RL78", "renesas"),
}
VENDOR_COMPILER = {"ARM": "gcc_clang", "RISCV": "gcc_clang"}
RISCV_PREFIX = {"ESP": "espressif", "GD": "gigadevice", "HPM": "hpmicro"}


def stem(name: str) -> str:
    return name.split(".")[0].upper()


def main() -> None:
    core = sys.argv[1]
    paths = subprocess.run(["git", "-C", core, "ls-tree", "-r", "--name-only", "HEAD"],
                           capture_output=True, text=True, check=True).stdout.splitlines()
    by_vendor: dict[str, set] = defaultdict(set)
    by_arch: dict[str, set] = defaultdict(set)
    for p in paths:
        parts = p.split("/")
        if len(parts) < 4 or parts[2] != "def" or parts[0] not in ARCHES:
            continue
        top, compiler, entry = parts[0], parts[1], parts[3]
        owner = ARCHES[top][1]
        vendor, mcu = None, None
        if owner:
            vendor, mcu = owner, stem(entry)
        elif compiler == VENDOR_COMPILER.get(top):
            if len(parts) >= 6:
                vendor, mcu = ALIASES.get(entry, entry), parts[4].upper()
            elif top == "RISCV":
                vendor = next((v for k, v in RISCV_PREFIX.items() if entry.upper().startswith(k)), None)
                mcu = stem(entry)
        if vendor:
            by_vendor[vendor].add(f"{top}:{mcu}")
            by_arch[top].add(f"{top}:{mcu}")

    vendors = sorted(by_vendor, key=lambda v: (-len(by_vendor[v]), v))
    out = {
        "generated": dt.date.today().isoformat(),
        "total": sum(len(s) for s in by_vendor.values()),
        "vendors": [{"key": v, "name": VENDORS.get(v, v.title()), "mcus": len(by_vendor[v]),
                     "logo": (ROOT / "public/assets/logos" / f"{v}.png").exists()} for v in vendors],
        "arches": [{"key": a, "label": ARCHES[a][0], "mcus": len(by_arch[a])} for a in ARCHES if a in by_arch],
    }
    dest = ROOT / "public/data/vendors.json"
    dest.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(f"{len(out['vendors'])} vendors, {len(out['arches'])} arches, {out['total']} MCUs -> {dest}")


if __name__ == "__main__":
    main()
