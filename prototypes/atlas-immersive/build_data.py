#!/usr/bin/env python3
"""Build data.js for "Atlas v2" from FAKE test data, with real multilingual-e5-small embeddings.

Merchants come from v1's parser (prototypes/atlas/build_data.py: the last 12 months of
test-data/fake_ing_history.csv, spending only, a port of the merchant-key normalizer). On top of
that this script keeps every transaction (for the time scrubber and the orbiting motes), flags
recurring payments and large one-offs, and embeds each merchant key the way the app does
(ExpenseInsights.Classification):

- text: "query: <merchant key>"; category anchors: "query: <folded text>" for the description and
  every example in global-rules.json;
- XLM-R Unigram tokenizer (tokenizer.json), mean over the real tokens, then L2 normalisation.

Model files are NOT in the repo. Pass the directory that holds model_quantized.onnx and
tokenizer.json (the npm package dsh-plugin-discover-model@0.1.0 bundles Xenova's int8 export of
intfloat/multilingual-e5-small; see EVALUATION.md for the hashes). Without --model the script
falls back to trigram similarity and says so in the output.

    pip install onnxruntime tokenizers numpy
    python3 prototypes/atlas-immersive/build_data.py --model <dir>
"""

import argparse
import hashlib
import importlib.util
import json
import statistics
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RULES = ROOT / "src/backend/ExpenseInsights.Classification/global-rules.json"
OUT = HERE / "data.js"

# The app pins model_qint8_avx512_vnni.onnx; that file isn't reachable here, so a different int8
# export of the same weights is used. The tokenizer is byte-identical to the app's pin.
APP_TOKENIZER_SHA = "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"
EXPECTED_MODEL_SHA = "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193"

spec = importlib.util.spec_from_file_location("v1", HERE.parent / "atlas" / "build_data.py")
v1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v1)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def collect():
    rows = list(v1.read_rows())
    end = max(date.fromisoformat(f[0]) for f, _ in rows)
    start = end.replace(year=end.year - 1)
    start = date.fromordinal(start.toordinal() + 1)
    merchants: dict[tuple[str, str], dict] = {}
    for fields, label in rows:
        day = date.fromisoformat(fields[0])
        if day < start or label["category"] in v1.EXCLUDED:
            continue
        value = v1.amount(fields[8]) if fields[8].strip() else v1.amount(fields[10])
        if value is None or value >= 0:
            continue
        hint = v1.blik_hint(fields[3]) if "BLIK" in fields[3] else None
        key = v1.key_for_domain(hint) if hint else v1.key_for_counterparty(fields[2].strip())
        name = label["merchant"] if label["merchant"] != "?" else key.title()
        entry = merchants.setdefault((key, name), {"key": key, "name": name, "labelCategory": label["category"], "tx": []})
        entry["tx"].append([(day - start).days, int(-value * 100)])
    return start, end, list(merchants.values())


def recurring(tx: list[list[int]]) -> int | None:
    """Days between payments when they come at a steady rhythm (monthly bills, subscriptions)."""
    if len(tx) < 6:
        return None
    days = sorted({d for d, _ in tx})
    gaps = [b - a for a, b in zip(days, days[1:])]
    if len(gaps) < 5:
        return None
    median = statistics.median(gaps)
    steady = sum(1 for g in gaps if abs(g - median) <= 4) / len(gaps)
    amounts = [gr for _, gr in tx]
    similar = statistics.pstdev(amounts) / statistics.mean(amounts) < 0.5
    return int(median) if 25 <= median <= 35 and steady >= 0.8 and similar else None


def embed(texts: list[str], model_dir: Path):
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
    session = ort.InferenceSession(str(model_dir / "model_quantized.onnx"), providers=["CPUExecutionProvider"])
    vectors = []
    for text in texts:
        ids = tokenizer.encode(text).ids[:512]
        feed = {
            "input_ids": np.array([ids], dtype=np.int64),
            "attention_mask": np.ones((1, len(ids)), dtype=np.int64),
            "token_type_ids": np.zeros((1, len(ids)), dtype=np.int64),
        }
        hidden = session.run(None, feed)[0][0]
        vector = hidden.mean(axis=0)
        vectors.append(vector / np.linalg.norm(vector))
    return np.array(vectors)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, help="directory with model_quantized.onnx and tokenizer.json")
    args = parser.parse_args()

    start, end, merchants = collect()
    merchants.sort(key=lambda m: -sum(gr for _, gr in m["tx"]))
    for m in merchants:
        m["category"] = v1.SEEDED_MISTAKES.get(m["name"], m["labelCategory"])
        m["tx"].sort()
        m["period"] = recurring(m["tx"])

    anchors = {}
    for spec_ in json.loads(RULES.read_text(encoding="utf-8"))["categories"].values():
        if spec_.get("anchor"):
            anchor = spec_["anchor"]
            anchors[anchor["description"]] = [anchor["description"], *anchor["examples"]]

    similarity = {"kind": "trigram"}
    if args.model:
        model_sha = sha256(args.model / "model_quantized.onnx")
        tokenizer_sha = sha256(args.model / "tokenizer.json")
        if model_sha != EXPECTED_MODEL_SHA or tokenizer_sha != APP_TOKENIZER_SHA:
            raise SystemExit(f"unexpected model files: model {model_sha}, tokenizer {tokenizer_sha}")
        texts = [f"query: {m['key']}" for m in merchants]
        anchor_texts = [(cat, f"query: {v1.fold(t)}") for cat, items in anchors.items() for t in items]
        vectors = embed(texts + [t for _, t in anchor_texts], args.model)
        mv, av = vectors[: len(texts)], vectors[len(texts) :]
        cos = mv @ mv.T
        for i, m in enumerate(merchants):
            order = [j for j in cos[i].argsort()[::-1] if j != i][:6]
            m["neighbours"] = [[int(j), round(float(cos[i, j]), 4)] for j in order]
            scores: dict[str, float] = {}
            for (cat, _), a in zip(anchor_texts, av, strict=True):
                scores[cat] = max(scores.get(cat, -1.0), float(mv[i] @ a))
            m["anchors"] = {cat: round(s, 4) for cat, s in scores.items()}
        similarity = {
            "kind": "e5",
            "model": "Xenova/multilingual-e5-small model_quantized.onnx (int8) via npm dsh-plugin-discover-model@0.1.0",
            "modelSha256": model_sha,
            "tokenizerSha256": tokenizer_sha,
        }

    payload = {
        "source": "fake_ing_history.csv",
        "from": start.isoformat(),
        "to": end.isoformat(),
        "days": (end - start).days + 1,
        "similarity": similarity,
        "anchorCategories": list(anchors),
        "merchants": [
            {k: m[k] for k in ("key", "name", "category", "labelCategory", "period", "tx", "neighbours", "anchors") if k in m}
            for m in merchants
        ],
    }
    OUT.write_text(
        "// Generated by build_data.py from FAKE test data. Do not edit.\n"
        f"window.ATLAS_DATA = {json.dumps(payload, ensure_ascii=False, separators=(',', ':'))};\n",
        encoding="utf-8",
    )
    print(f"{len(merchants)} merchants, similarity: {similarity['kind']} -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
