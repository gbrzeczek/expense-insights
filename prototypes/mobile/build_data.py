#!/usr/bin/env python3
"""Build data.js for the "Mobil" prototype from the FAKE ING export in test-data/.

Reads the ING CSV (Windows-1250, `;`, preamble + footer) and its labels file (same row order),
checks that they agree, and sums each month's spending per top-level category in grosze
(integers, so no float rounding ever reaches the page).

Spending follows SpendingLedger (plan 06): money out in a spending category counts, own transfers
and investments don't, income doesn't, and a refund offsets the category its merchant is usually
in. The fake data has no user subcategories, so there is no second level to hang.

    python3 prototypes/mobile/build_data.py            # fake_ing_history (25 months)
    python3 prototypes/mobile/build_data.py --csv test-data/fake_ing.csv --labels test-data/fake_ing.labels.csv
"""

from __future__ import annotations

import argparse
import csv
import io
import json
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Catalogue number (CategoryCatalog.cs) of each spending category; the app's colour is
# (number % 6) + 1 (categories.store.ts), so the prototype uses the same.
SPENDING = {
    "Spożywcze": 1,
    "Restauracje i jedzenie na wynos": 2,
    "Transport": 3,
    "Zdrowie": 4,
    "Drogeria i uroda": 5,
    "Dom i ogród": 6,
    "Odzież i obuwie": 7,
    "Elektronika": 8,
    "Sport, hobby i rozrywka": 9,
    "Subskrypcje": 10,
    "Rachunki i opłaty": 11,
    "Zakupy online (inne)": 12,
    "Przelewy do osób": 13,
    "Inne": 14,
}
INCOME = {"Wynagrodzenie", "Przelewy od osób", "Inne wpływy", "Odsetki"}
REFUND = "Zwroty"
EXCLUDED = {"Przelew własny", "Inwestycje"}

# Columns of an ING data row.
TX_DATE, AMOUNT, HOLD = 0, 8, 10


def grosze(text: str) -> int:
    value = Decimal(text.replace(" ", "").replace(",", "."))
    return int(value * 100)


def read_ing(path: Path) -> list[list[str]]:
    text = path.read_bytes().decode("cp1250")
    lines = text.split("\n")
    start = next(i for i, line in enumerate(lines) if line.startswith('"Data transakcji"'))
    rows = []
    for row in csv.reader(io.StringIO("\n".join(lines[start + 1 :])), delimiter=";", quotechar='"'):
        if len(row) >= 17 and row[TX_DATE][:4].isdigit():
            rows.append(row)
    return rows


def read_labels(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", type=Path, default=ROOT / "test-data/fake_ing_history.csv")
    parser.add_argument("--labels", type=Path, default=ROOT / "test-data/fake_ing_history.labels.csv")
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("data.js"))
    args = parser.parse_args()

    rows, labels = read_ing(args.csv), read_labels(args.labels)
    if len(rows) != len(labels):
        raise SystemExit(f"{len(rows)} CSV rows but {len(labels)} labels")

    txs = []
    for row, label in zip(rows, labels):
        amount = grosze(row[AMOUNT] or row[HOLD])  # pending rows only have the hold amount
        if row[TX_DATE] != label["tx_date"] or amount != grosze(label["amount"]):
            raise SystemExit(f"row {label['row']}: CSV and labels disagree")
        category = label["category"]
        if category not in SPENDING and category not in INCOME | EXCLUDED | {REFUND}:
            raise SystemExit(f"row {label['row']}: unknown category {category!r}")
        txs.append((row[TX_DATE], amount, label["merchant"], category, label["status"]))

    usual: dict[str, Counter[str]] = defaultdict(Counter)
    for _, amount, merchant, category, _ in txs:
        if amount < 0 and category in SPENDING:
            usual[merchant][category] += 1

    months: dict[str, dict] = {}
    for date, amount, merchant, category, status in txs:
        if status == "expired" or category in EXCLUDED or category in INCOME:
            continue
        if category == REFUND:
            category = usual[merchant].most_common(1)[0][0] if usual[merchant] else "Inne"
        month = months.setdefault(date[:7], {"first": date, "last": date, "cats": defaultdict(lambda: [0, 0])})
        month["first"], month["last"] = min(month["first"], date), max(month["last"], date)
        cell = month["cats"][category]
        cell[0] += -amount  # spending is positive here; a refund takes away
        cell[1] += 1

    first_date = min(t[0] for t in txs)
    last_date = max(t[0] for t in txs)
    out = []
    for key in sorted(months):
        m = months[key]
        categories = [
            {
                "key": name,
                "name": name,
                "colorIndex": SPENDING[name] % 6 + 1,
                "shapeIndex": SPENDING[name] % 5,
                "grosze": total,
                "count": count,
            }
            for name, (total, count) in m["cats"].items()
            if total > 0
        ]
        categories.sort(key=lambda c: (-c["grosze"], c["name"]))
        if not categories:
            continue  # nothing spent: nothing to hang
        out.append(
            {
                "month": key,
                # The export's date range, so a partial first/last month can say so.
                "from": first_date if first_date[:7] == key else None,
                "to": last_date if last_date[:7] == key else None,
                "categories": categories,
            }
        )

    payload = json.dumps({"source": args.csv.name, "months": out}, ensure_ascii=False, indent=1)
    args.out.write_text(f"// Generated by build_data.py from FAKE test data. Do not edit.\nwindow.MOBILE_DATA = {payload};\n", encoding="utf-8")
    print(f"{len(txs)} rows, {len(out)} months -> {args.out}")


if __name__ == "__main__":
    main()
