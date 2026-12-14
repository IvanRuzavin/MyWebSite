#!/usr/bin/env python3
"""Build the CV PDFs from public/data/profile.json (+ vendors.json numbers).

    python tools/build_cv.py

Outputs
    out/IVAN_RUZAVIN_CV.pdf       designed, with phone   -> for applications
    out/IVAN_RUZAVIN_CV_ATS.pdf   plain one-column, with phone -> for job portals / ATS
    public/cv/Ivan_Ruzavin_CV.pdf designed, no phone     -> downloadable on the website

The phone number lives in private/contact.json, which is git-ignored.
Needs Google Chrome (or Edge) for printing; no Python packages.
"""
from __future__ import annotations

import datetime as dt
import html
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "out"
PUBLIC_CV = ROOT / "public" / "cv"

BROWSERS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]


def load() -> tuple[dict, dict, dict]:
    profile = json.loads((ROOT / "public/data/profile.json").read_text(encoding="utf-8"))
    vendors = json.loads((ROOT / "public/data/vendors.json").read_text(encoding="utf-8"))
    private_file = ROOT / "private/contact.json"
    private = json.loads(private_file.read_text(encoding="utf-8")) if private_file.exists() else {}
    return profile, vendors, private


def numbers(profile: dict, vendors: dict) -> dict:
    y, m = map(int, profile["careerStart"].split("-"))
    today = dt.date.today()
    years = ((today.year - y) * 12 + today.month - m) // 12
    total = vendors["total"]
    return {
        "vendors": str(len(vendors["vendors"])),
        "arches": str(len(vendors["arches"])),
        "mcus": f"{total // 100 * 100:,}+",  # rounded down: 12,475 -> 12,400+
        "years": f"{years}+",
    }


def fill(s: str, n: dict) -> str:
    return s.format(**n)


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def period(e: dict) -> str:
    fmt = lambda s: dt.date(*map(int, s.split("-")), 1).strftime("%m.%Y")
    return f"{fmt(e['from'])} – {fmt(e['to']) if e['to'] else 'present'}"


def contact_items(p: dict, phone: str | None) -> list[tuple[str, str]]:
    L = p["links"]
    items = [(L["email"], f"mailto:{L['email']}")]
    if phone:
        items.append((phone, f"tel:{phone.replace(' ', '')}"))
    items += [
        ("linkedin.com/in/ivan-ruzavin", L["linkedin"]),
        ("github.com/IvanRuzavin", L["github"]),
        (L["website"].replace("https://", ""), L["website"]),
        (p["location"], ""),
    ]
    return items


# ---------------------------------------------------------------- designed
DESIGNED_CSS = """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 210mm; height: 297mm; }
body { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; color: #1F2328; font-size: 8.9pt;
       line-height: 1.38; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
a { color: inherit; text-decoration: none; }
.mono { font-family: 'Cascadia Mono', Consolas, 'SF Mono', Menlo, monospace; }
header { background: #0D1117; color: #E6EDF3; padding: 8mm 12mm 7mm; display: flex; align-items: center;
         gap: 8mm; position: relative; }
header::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 1.2mm; background: #CCEF00; }
header .who { flex: 1; }
header h1 { font-size: 26pt; letter-spacing: 1.5pt; font-weight: 800; line-height: 1.05; }
header .role { color: #CCEF00; font-size: 12.5pt; font-weight: 600; margin-top: 1.5mm; }
header .headline { color: #8B949E; font-size: 9pt; margin-top: .5mm; }
header .contact { display: flex; flex-wrap: wrap; gap: 1mm 4mm; margin-top: 3.5mm; font-size: 8.3pt; color: #C9D1D9; }
header .contact span::before { content: "▸ "; color: #CCEF00; }
header img { width: 30mm; height: 30mm; border-radius: 50%; border: .9mm solid #CCEF00; object-fit: cover; }
.wrap { display: grid; grid-template-columns: 1fr 62mm; min-height: calc(297mm - 50mm); }
main { padding: 6mm 7mm 6mm 12mm; }
aside { background: #F6F8FA; padding: 6mm 9mm 6mm 6mm; border-left: .3mm solid #D0D7DE; }
h2 { font-size: 10.5pt; letter-spacing: 1.6pt; text-transform: uppercase; font-weight: 800; color: #0D1117;
     margin: 3.6mm 0 1.8mm; display: flex; align-items: center; gap: 2.5mm; }
h2::before { content: ""; width: 5mm; height: 1.1mm; background: #9BC400; border-radius: .5mm; }
main h2:first-child, aside h2:first-child { margin-top: 0; }
.summary { color: #30363D; }
.job { margin-bottom: 3mm; break-inside: avoid; }
.job .top { display: flex; justify-content: space-between; align-items: baseline; gap: 3mm; }
.job .title { font-weight: 700; font-size: 9.8pt; }
.job .when { font-size: 8pt; color: #656D76; white-space: nowrap; }
.job .org { color: #5C7400; font-weight: 600; font-size: 8.6pt; margin-bottom: .8mm; }
ul { padding-left: 3.8mm; }
li { margin-bottom: .55mm; }
li::marker { color: #9BC400; }
.proj { margin-bottom: 1.9mm; }
.proj .name { font-weight: 700; }
.proj .name a { border-bottom: .2mm solid #9BC400; }
.proj .tags { color: #656D76; font-size: 7.8pt; }
.stats { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm; }
.stat { background: #0D1117; color: #E6EDF3; border-radius: 2mm; padding: 1.5mm 2.5mm; }
.stat b { display: block; color: #CCEF00; font-size: 13.5pt; line-height: 1.1; }
.stat span { font-size: 6.8pt; letter-spacing: .6pt; text-transform: uppercase; color: #8B949E; }
.sk { margin-bottom: 1.4mm; }
.sk .items { font-size: 7.9pt; color: #30363D; line-height: 1.4; }
.sk .items i { font-style: normal; color: #9BC400; font-weight: 700; }
.sk .g { font-weight: 700; font-size: 8pt; color: #0D1117; margin-bottom: .6mm; }
.chips { display: flex; flex-wrap: wrap; gap: .9mm; }
.chip { border: .25mm solid #D0D7DE; background: #fff; border-radius: 3mm; padding: .2mm 1.8mm; font-size: 7.4pt; }
.edu { margin-bottom: 2mm; }
.edu b { display: block; font-size: 8.6pt; }
.edu span { display: block; color: #656D76; font-size: 7.8pt; }
.vendors { font-size: 7.6pt; color: #30363D; margin-top: 2mm; }
.langs { font-size: 8pt; color: #30363D; line-height: 1.5; }
.langs i { font-style: normal; color: #9BC400; font-weight: 700; }
"""


def designed(p: dict, v: dict, n: dict, phone: str | None) -> str:
    contact = "".join(
        f'<span><a href="{esc(h)}">{esc(t)}</a></span>' if h else f"<span>{esc(t)}</span>"
        for t, h in contact_items(p, phone)
    )
    jobs = "".join(
        f'<div class="job"><div class="top"><div class="title">{esc(e["role"])}</div>'
        f'<div class="when mono">{period(e)}</div></div>'
        f'<div class="org">{esc(e["org"])} · {esc(e["place"])}</div>'
        f'<ul>{"".join(f"<li>{esc(fill(b, n))}</li>" for b in e["bullets"])}</ul></div>'
        for e in p["experience"]
    )
    projects = "".join(
        f'<div class="proj"><span class="name"><a href="{esc(x["url"])}">{esc(x["title"])}</a></span> '
        f'<span class="tags mono">· {esc(" · ".join(x["tags"]))}</span><br>{esc(fill(x.get("cvDesc", x["desc"]), n))}</div>'
        for x in p["projects"] if x.get("cv")
    )
    stats = "".join(
        f'<div class="stat"><b>{esc(num)}</b><span>{esc(lab)}</span></div>'
        for num, lab in ((n["vendors"], "vendors"), (n["arches"], "architectures"),
                         (n["mcus"], "MCUs"), (n["years"], "years"))
    )
    skills = "".join(
        f'<div class="sk"><div class="g">{esc(s["group"])}</div>'
        f'<div class="items">{"<i> · </i>".join(esc(i) for i in s["items"])}</div></div>'
        for s in p["skills"]
    )
    edu = "".join(
        f'<div class="edu"><b>{esc(e["school"])}</b><span>{esc(e["degree"])}</span>'
        f'<span class="mono">{esc(e["years"])}</span></div>'
        for e in p["education"]
    )
    langs = "<i> · </i>".join(f'<b>{esc(l["name"])}</b> {esc(l["level"])}' for l in p["languages"])
    vendor_names = ", ".join(x["name"] for x in v["vendors"])
    photo = (ROOT / "public/assets/photo.png").as_uri()
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>{esc(p['name'])} — CV</title><style>{DESIGNED_CSS}</style></head><body>
<header><div class="who"><h1>{esc(p['name'].upper())}</h1>
<div class="role">{esc(p['role'])}</div><div class="headline">{esc(p['headline'])} · {esc(p['company'])}</div>
<div class="contact">{contact}</div></div><img src="{photo}" alt=""></header>
<div class="wrap"><main>
<h2>Profile</h2><p class="summary">{esc(fill(p['summary'], n))}</p>
<h2>Experience</h2>{jobs}
<h2>Selected projects</h2>{projects}
</main><aside>
<h2>In numbers</h2><div class="stats">{stats}</div>
<p class="vendors">{esc(vendor_names)}</p>
<h2>Skills</h2>{skills}
<h2>Education</h2>{edu}
<div class="langs">{langs}</div>
</aside></div></body></html>"""


# ---------------------------------------------------------------- ATS
ATS_CSS = """
@page { size: A4; margin: 16mm 17mm; }
body { font-family: Calibri, Arial, sans-serif; font-size: 10.5pt; color: #000; line-height: 1.35; }
h1 { font-size: 20pt; margin: 0; }
h2 { font-size: 11.5pt; text-transform: uppercase; letter-spacing: 1pt; border-bottom: 1px solid #000;
     margin: 12pt 0 5pt; padding-bottom: 1pt; }
p { margin: 0 0 4pt; }
ul { margin: 2pt 0 6pt; padding-left: 14pt; }
li { margin-bottom: 2pt; }
a { color: #000; text-decoration: none; }
.job { margin-bottom: 6pt; }
"""


def ats(p: dict, v: dict, n: dict, phone: str | None) -> str:
    contact = " | ".join(esc(t) for t, _ in contact_items(p, phone))
    jobs = "".join(
        f'<div class="job"><p><b>{esc(e["role"])}</b>, {esc(e["org"])}, {esc(e["place"])} — {period(e)}</p>'
        f'<ul>{"".join(f"<li>{esc(fill(b, n))}</li>" for b in e["bullets"])}</ul></div>'
        for e in p["experience"]
    )
    projects = "".join(
        f'<li><b>{esc(x["title"])}</b> ({esc(x["url"].replace("https://", ""))}): {esc(fill(x.get("cvDesc", x["desc"]), n))}</li>'
        for x in p["projects"] if x.get("cv")
    )
    skills = "".join(f'<p><b>{esc(s["group"])}:</b> {esc(", ".join(s["items"]))}</p>' for s in p["skills"])
    edu = "".join(f'<p><b>{esc(e["degree"])}</b>, {esc(e["school"])}, {esc(e["place"])} — {esc(e["years"])}</p>'
                  for e in p["education"])
    langs = ", ".join(f'{l["name"]} ({l["level"]})' for l in p["languages"])
    vendor_names = ", ".join(x["name"] for x in v["vendors"])
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>{esc(p['name'])} — CV</title><style>{ATS_CSS}</style></head><body>
<h1>{esc(p['name'])}</h1><p><b>{esc(p['role'])}</b> — {esc(p['headline'])}</p><p>{contact}</p>
<h2>Profile</h2><p>{esc(fill(p['summary'], n))}</p>
<h2>Experience</h2>{jobs}
<h2>Selected projects</h2><ul>{projects}</ul>
<h2>Skills</h2>{skills}<p><b>MCU vendors:</b> {esc(vendor_names)}</p>
<h2>Education</h2>{edu}
<h2>Languages</h2><p>{esc(langs)}</p>
</body></html>"""


# ---------------------------------------------------------------- print
def browser() -> str:
    for b in [os.environ.get("CHROME", "")] + BROWSERS:
        if b and Path(b).exists():
            return b
    found = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chrome")
    if not found:
        raise SystemExit("Chrome/Edge not found; set CHROME=/path/to/chrome")
    return found


def to_pdf(html_text: str, pdf: Path, chrome: str) -> None:
    src = OUT / (pdf.stem + ".html")
    src.write_text(html_text, encoding="utf-8")
    pdf.parent.mkdir(parents=True, exist_ok=True)
    pdf.unlink(missing_ok=True)
    subprocess.run(
        [chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
         "--allow-file-access-from-files", f"--print-to-pdf={pdf}", src.as_uri()],
        check=True, capture_output=True,
    )
    # Chrome on Windows can return before the file is written
    for _ in range(100):
        if pdf.exists() and pdf.stat().st_size > 0:
            time.sleep(0.3)
            break
        time.sleep(0.2)
    else:
        raise SystemExit(f"Chrome did not write {pdf}")
    print(f"{pdf.relative_to(ROOT)}  ({pdf.stat().st_size // 1024} KB)")


def main() -> None:
    p, v, private = load()
    n = numbers(p, v)
    OUT.mkdir(exist_ok=True)
    chrome = browser()
    phone = private.get("phone")
    to_pdf(designed(p, v, n, phone), OUT / "IVAN_RUZAVIN_CV.pdf", chrome)
    to_pdf(ats(p, v, n, phone), OUT / "IVAN_RUZAVIN_CV_ATS.pdf", chrome)
    to_pdf(designed(p, v, n, None), PUBLIC_CV / "Ivan_Ruzavin_CV.pdf", chrome)


if __name__ == "__main__":
    main()
