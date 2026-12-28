#!/usr/bin/env python3
"""대한성서공회 개역개정 본문을 받아 책별 JSON 으로 저장한다 (각주 제거, 소제목 유지).
사용법: python3 -I tools/fetch_bible.py [책코드 ...]   (없으면 66권 전부, 이미 받은 책은 건너뜀)
결과: content/bible/<코드>.json = [[{"n":1,"t":"본문","h":"소제목"?}, ...], ...]  (장 순서)
본문은 저작권이 대한성서공회에 있으므로 content/ 는 개인 사용만 — 공개 저장소에 올리지 말 것.
"""
import html, json, re, sys, time, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from books import BOOKS

import os
OUT = Path(os.environ.get("BIBLE_OUT") or Path(__file__).resolve().parent.parent / "content" / "bible")
UA = {"User-Agent": "Mozilla/5.0"}
strip = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()


def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            print("  재시도", i + 1, e, flush=True)
            time.sleep(3 * (i + 1))
    raise RuntimeError("받기 실패: " + url)


def chapter(book, ch):
    s = get(f"https://www.bskorea.or.kr/bible/korbibReadpage.php?version=GAE&book={book}&chap={ch}")
    i = s.find('<b>개역개정</b>')
    if i < 0:
        raise RuntimeError(f"본문 없음 {book} {ch}")
    s = s[i:]
    s = re.sub(r"<div id='D_[^']*'.*?</div>", "", s, flags=re.S)   # 각주 본문
    s = re.sub(r"<a class=comment.*?</a>", "", s, flags=re.S)       # 각주 번호
    out, head = [], None
    pat = r'<font class="smallTitle">(.*?)<br|<span class="number">(\d+(?:-\d+)?)&nbsp;(?:&nbsp;)*</span>(.*?)</span>'
    for m in re.finditer(pat, s, re.S):
        if m.group(1) is not None:
            head = strip(m.group(1))
            head = re.sub(r"\s*\([^)]*\d+:\d+[^)]*\)\s*$", "", head)  # 끝의 관련 구절 표시 제거
            continue
        num = m.group(2)
        mid = re.search(r'<font class="smallTitle">(.*?)</font>', m.group(3), re.S)   # 절 중간에 끼인 소제목
        body = re.sub(r'<font class="smallTitle">.*?</font>', " ", m.group(3), flags=re.S)
        v = {"n": int(num.split("-")[0]), "t": strip(body)}
        if mid:
            v["m"] = re.sub(r"\s*\([^)]*\d+:\d+[^)]*\)\s*$", "", strip(mid.group(1)))   # 절 뒤에 보여 줄 소제목
        if "-" in num:
            v["l"] = num                                          # 합쳐진 절 (예: 18-19)
        if head:
            v["h"] = head
            head = None
        out.append(v)
    if not out:
        raise RuntimeError(f"절 없음 {book} {ch}")
    return out


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    want = set(sys.argv[1:])
    for code, name, _, n in BOOKS:
        path = OUT / f"{code}.json"
        if (want and code not in want) or (not want and path.exists()):
            continue
        chs = []
        for c in range(1, n + 1):
            chs.append(chapter(code, c))
            time.sleep(0.4)
        path.write_text(json.dumps(chs, ensure_ascii=False, separators=(",", ":")))
        print(f"{name}: {n}장 {sum(map(len, chs))}절", flush=True)
