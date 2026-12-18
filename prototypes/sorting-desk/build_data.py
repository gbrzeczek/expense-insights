#!/usr/bin/env python3
"""Builds data.js for the sorting-desk prototype from the FAKE ING export in test-data/.

Reads fake_ing.csv (Windows-1250, ';', preamble) and fake_ing.labels.csv (same row order), keeps
expenses only (no own transfers, investments or income), and mocks a review queue: each item gets
classifier suggestions with confidences of varying strength. The suggestions are invented here,
not produced by the real classifier; see EVALUATION.md.

    python3 prototypes/sorting-desk/build_data.py
"""

import csv
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
CSV_PATH = ROOT / "test-data" / "fake_ing.csv"
LABELS_PATH = ROOT / "test-data" / "fake_ing.labels.csv"
OUT = pathlib.Path(__file__).resolve().parent / "data.js"

QUEUE_SIZE = 24
MAX_PER_MERCHANT = 2
EXCLUDED = {"Przelew własny", "Inwestycje"}
NOT_SPENDING = {"Wynagrodzenie", "Przelewy od osób", "Odsetki", "Zwroty"}

# Short names for the trays (the full name stays in lists and sheets).
SHORT = {
    "Restauracje i jedzenie na wynos": "Restauracje",
    "Zakupy online (inne)": "Zakupy online",
    "Rachunki i opłaty": "Rachunki",
    "Sport, hobby i rozrywka": "Sport i hobby",
}


def unit(seed: str) -> float:
    """A stable pseudo-random number in [0, 1) for a string."""
    return int(hashlib.sha256(seed.encode()).hexdigest()[:8], 16) / 0x100000000


def read_rows():
    text = CSV_PATH.read_bytes().decode("cp1250")
    lines = text.split("\n")
    start = next(i for i, l in enumerate(lines) if l.startswith('"Data transakcji"')) + 1
    rows = []
    for fields in csv.reader(lines[start:], delimiter=";", quotechar='"'):
        if len(fields) < 17 or not re.match(r"\d{4}-\d{2}-\d{2}$", fields[0]):
            continue
        rows.append(fields)
    with LABELS_PATH.open(encoding="utf-8") as f:
        labels = list(csv.DictReader(f, delimiter=";"))
    if len(rows) != len(labels):
        raise SystemExit(f"{len(rows)} data rows but {len(labels)} labels")
    return list(zip(rows, labels))


def clean_counterparty(raw: str) -> str:
    # " P.H.U. ANNA NOWAK  KRAKOW  POL " -> "P.H.U. ANNA NOWAK" (the city follows a double space).
    return re.split(r"\s{2,}", raw.strip())[0].strip()


def main():
    pairs = read_rows()
    expenses = []
    for fields, label in pairs:
        category = label["category"]
        if category in EXCLUDED or category in NOT_SPENDING:
            continue
        amount = label["amount"].replace(",", ".")
        if not amount.startswith("-"):
            continue
        merchant = label["merchant"] if label["merchant"] != "?" else clean_counterparty(fields[2])
        expenses.append(
            {
                "row": int(label["row"]),
                "date": label["tx_date"],
                "amount": amount,  # string; the page parses it into grosze
                "currency": "PLN",
                "merchant": merchant,
                "title": re.sub(r"\s+", " ", fields[3]).strip(),
                "kind": label["kind"],
                "pending": label["status"] == "pending",
                "truth": category,
            }
        )

    # Tray order: categories by how often they occur among expenses, most frequent first.
    counts = {}
    for e in expenses:
        counts[e["truth"]] = counts.get(e["truth"], 0) + 1
    categories = sorted(counts, key=lambda c: (-counts[c], c))
    if "Inne" in categories:  # "Inne" is a catch-all: last, in the "Więcej…" list.
        categories.remove("Inne")
        categories.append("Inne")

    # Queue: the newest expenses, at most two per merchant, so the desk isn't all Żabka.
    per_merchant = {}
    queue = []
    for e in sorted(expenses, key=lambda e: (e["date"], e["row"]), reverse=True):
        if per_merchant.get(e["merchant"], 0) >= MAX_PER_MERCHANT:
            continue
        per_merchant[e["merchant"]] = per_merchant.get(e["merchant"], 0) + 1
        queue.append(e)
        if len(queue) == QUEUE_SIZE:
            break

    # Mocked suggestions with confidences of varying strength. Unknown local shops get none; the
    # rest are dealt a fixed mix of kinds in a stable pseudo-random order.
    known = sorted((e for e in queue if e["truth"] != "Inne"), key=lambda e: unit(f"kind:{e['row']}"))
    mix = ["sure"] * 8 + ["likely"] * 6 + ["ambiguous"] * 5 + ["wrong"] * 2
    kinds = {e["row"]: mix[i] if i < len(mix) else "sure" for i, e in enumerate(known)}
    for e in queue:
        kind = kinds.get(e["row"], "none")
        others = [c for c in categories[:9] if c != e["truth"]]
        other = others[int(unit(f"other:{e['row']}") * len(others))]
        tier = "A" if unit(f"tier:{e['row']}") < 0.55 else "C"
        c1 = unit(f"c:{e['row']}")
        c2 = unit(f"d:{e['row']}")
        if kind == "sure":
            e["suggestions"] = [{"category": e["truth"], "confidence": round(0.88 + 0.09 * c1, 2), "tier": tier}]
        elif kind == "likely":  # with a weak runner-up
            e["suggestions"] = [
                {"category": e["truth"], "confidence": round(0.62 + 0.16 * c1, 2), "tier": tier},
                {"category": other, "confidence": round(0.12 + 0.1 * c2, 2), "tier": "C"},
            ]
        elif kind == "ambiguous":  # two close guesses, either may be right
            a = round(0.42 + 0.08 * c1, 2)
            b = round(a - 0.02 - 0.05 * c2, 2)
            pair = [(e["truth"], a), (other, b)]
            if unit(f"swap:{e['row']}") < 0.5:
                pair = [(other, a), (e["truth"], b)]
            e["suggestions"] = [{"category": c, "confidence": p, "tier": "C"} for c, p in pair]
        elif kind == "wrong":  # a fairly confident wrong guess, the right one weak
            e["suggestions"] = [
                {"category": other, "confidence": round(0.56 + 0.08 * c1, 2), "tier": tier},
                {"category": e["truth"], "confidence": round(0.24 + 0.08 * c2, 2), "tier": "C"},
            ]
        else:
            e["suggestions"] = []

    data = {
        "source": "test-data/fake_ing.csv (FAKE data); suggestions and confidences are mocked",
        "categories": [{"name": c, "short": SHORT.get(c, c), "count": counts[c]} for c in categories],
        "queue": queue,
    }
    OUT.write_text(
        "// Generated by build_data.py from FAKE test data. Do not edit.\n"
        f"window.DESK_DATA = {json.dumps(data, ensure_ascii=False, indent=1)};\n",
        encoding="utf-8",
    )
    print(f"{len(queue)} receipts, {len(categories)} categories -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
