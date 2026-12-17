#!/usr/bin/env python3
"""content/bible/*.json 에서 장별 절 수를 모아 books.js 를 만든다 (홈 화면 진도 계산용)."""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from books import BOOKS

ROOT = Path(__file__).resolve().parent.parent
rows = []
for code, name, abbr, n in BOOKS:
    chs = json.loads((ROOT / "content" / "bible" / f"{code}.json").read_text())
    assert len(chs) == n, f"{name} 장 수 {len(chs)} != {n}"
    rows.append([code, name, abbr, [len(c) for c in chs]])
js = "// tools/build_index.py 가 만든 파일 — 직접 고치지 말 것\nconst BOOKS = " + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";\n"
(ROOT / "books.js").write_text(js)
print("books.js:", sum(sum(r[3]) for r in rows), "절")
