#!/usr/bin/env python3
"""Build the embedded data for the "Atlas kupców" prototype from FAKE test data only.

Reads test-data/fake_ing_history.csv (ING format: cp1250, ';', preamble) and its labels file
(same row order), keeps the last 12 months of spending, groups rows by a merchant key and writes
data.js next to this script.

The merchant key is a small Python port of MerchantNormalizer.ForCounterparty (diacritics folded,
legal forms, store numbers, places and store words dropped) plus the BLIK shop-domain hint, so it
is close to, but not exactly, the key the backend computes.

Two merchants get a deliberately wrong category (the "classifier guess") so the reclassify
gesture has something to fix; their label category is kept as `labelCategory`.

    python3 prototypes/atlas/build_data.py
"""

import csv
import io
import json
import re
import unicodedata
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CSV_PATH = ROOT / "test-data" / "fake_ing_history.csv"
LABELS_PATH = ROOT / "test-data" / "fake_ing_history.labels.csv"
OUT = Path(__file__).resolve().parent / "data.js"

# Not spending: own transfers, investments, and income-only categories.
EXCLUDED = {"Przelew własny", "Inwestycje", "Wynagrodzenie", "Odsetki", "Przelewy od osób", "Zwroty"}

# merchant display name -> wrong category the "classifier" picked (seeded on purpose).
SEEDED_MISTAKES = {"Orlen": "Spożywcze", "Doci": "Subskrypcje"}

PLACES = set(
    "p po pol pl polska poland deu de est ee swe se nld nl irl ie gbr gb uk usa us lux lu cze cz "
    "warszawa krakow lodz wroclaw poznan gdansk katowice gdynia wieliczka skawina zabki marki "
    "berlin dublin amsterdam luxembourg london stockholm tallinn paris praha".split()
)
STORE_WORDS = set("stacja nr sklep gal galeria ch cent centrum oddzial filia punkt kiosk".split())
LEGAL = re.compile(r"\b(s\.?\s?a\.?|sp\.?\s?z\s?o\.?\s?o\.?|sp\.?\s?k\.?|p\.?h\.?u\.?|s\.?c\.?)(?=\s|$)")
ADDRESS = re.compile(r"\bul\.?\s.*$")
CARD_SUFFIX = re.compile(r"\bk\.\d+\b")


def fold(text: str) -> str:
    text = text.replace("ł", "l").replace("Ł", "L")
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def key_for_domain(domain: str) -> str:
    host = fold(domain).strip().split("/")[0]
    host = host[4:] if host.startswith("www.") else host
    labels = [part for part in host.split(".") if part]
    while len(labels) > 1 and len(labels[-1]) <= 3:
        labels.pop()
    return " ".join(labels[-1].replace("-", " ").split()) if labels else ""


def key_for_counterparty(counterparty: str) -> str:
    text = fold(counterparty).replace("'", "")
    if "*" in text[:-1]:
        text = text[text.index("*") + 1 :]
    text = ADDRESS.sub("", text)
    text = CARD_SUFFIX.sub(" ", text)
    text = LEGAL.sub(" ", text)
    words: list[str] = []
    for raw in re.split(r"[\s,;]+", text):
        if not raw:
            continue
        word = raw
        if "." in word or "/" in word:
            if words:
                continue
            word = key_for_domain(word.split("/")[0])
        for part in re.split(r"[ .\-]+", word):
            if not part:
                continue
            is_code = any(c.isdigit() for c in part) if words else part.isdigit()
            if is_code or (len(part) < 2 and words):
                continue
            words.append(part)
    kept = [w for i, w in enumerate(words) if i == 0 or w not in PLACES and w not in STORE_WORDS]
    while len(kept) > 1 and kept[-1] in PLACES:
        kept.pop()
    return " ".join(kept)[:60] or fold(counterparty).strip()


def blik_hint(title: str) -> str | None:
    last = title.strip().split(" ")[-1] if title.strip() else ""
    return last if re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", last, re.I) else None


def amount(text: str) -> Decimal | None:
    text = text.strip().replace(" ", "")
    return Decimal(text.replace(",", ".")) if text else None


def read_rows():
    lines = CSV_PATH.read_bytes().decode("cp1250").splitlines()
    header = next(i for i, line in enumerate(lines) if line.startswith('"Data transakcji"'))
    data = [line for line in lines[header + 1 :] if re.match(r"^\d{4}-\d{2}-\d{2};", line)]
    with LABELS_PATH.open(encoding="utf-8") as handle:
        labels = list(csv.DictReader(handle, delimiter=";"))
    if len(data) != len(labels):
        raise SystemExit(f"{len(data)} data rows but {len(labels)} labels")
    for line, label in zip(data, labels, strict=True):
        fields = next(csv.reader(io.StringIO(line), delimiter=";", quotechar='"'))
        yield fields, label


def main() -> None:
    rows = list(read_rows())
    end = max(date.fromisoformat(fields[0]) for fields, _ in rows)
    start = end.replace(year=end.year - 1) + timedelta(days=1)
    merchants: dict[str, dict] = {}
    for fields, label in rows:
        tx_date = date.fromisoformat(fields[0])
        if tx_date < start or label["category"] in EXCLUDED:
            continue
        value = amount(fields[8]) if fields[8].strip() else amount(fields[10])
        if value is None or value >= 0:
            continue
        counterparty = fields[2].strip()
        hint = blik_hint(fields[3]) if "BLIK" in fields[3] else None
        key = key_for_domain(hint) if hint else key_for_counterparty(counterparty)
        name = label["merchant"] if label["merchant"] != "?" else key.title()
        # Group by key and labelled merchant: "P.H.U. ANNA NOWAK" (a shop) and the person Anna Nowak
        # share the key "anna nowak"; the backend would merge them, the prototype keeps them apart.
        entry = merchants.setdefault(
            (key, name),
            {"key": key, "name": name, "labelCategory": label["category"], "spent": Decimal(0), "count": 0},
        )
        entry["spent"] += -value
        entry["count"] += 1

    out = []
    keys = [m["key"] for m in merchants.values()]
    for entry in sorted(merchants.values(), key=lambda m: -m["spent"]):
        guess = SEEDED_MISTAKES.get(entry["name"], entry["labelCategory"])
        out.append(
            {
                "key": entry["key"],
                "sharedKey": keys.count(entry["key"]) > 1,
                "name": entry["name"],
                "category": guess,
                "labelCategory": entry["labelCategory"],
                # Grosze as an integer so JS never sums floats.
                "spentGr": int(entry["spent"] * 100),
                "count": entry["count"],
            }
        )

    payload = {"source": CSV_PATH.name, "from": start.isoformat(), "to": end.isoformat(), "merchants": out}
    OUT.write_text(
        "// Generated by build_data.py from FAKE test data. Do not edit.\n"
        f"window.ATLAS_DATA = {json.dumps(payload, ensure_ascii=False, indent=1)};\n",
        encoding="utf-8",
    )
    print(f"{len(out)} merchants, {start} – {end} -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
