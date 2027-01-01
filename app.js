"use strict";
// ── 사용자(가족) ─────────────────────────────────────
// 기본 사용자는 예전 저장 이름 그대로, 다른 사용자는 이름별로 따로 저장·동기화한다.
const b64u = { enc: (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  dec: (t) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))) };
const PROFILES = JSON.parse(localStorage.getItem("pilsa.profiles") || "[]");   // 기본 외 사용자 이름들
const saveProfiles = () => localStorage.setItem("pilsa.profiles", JSON.stringify(PROFILES));
if (location.hash.startsWith("#join=")) {        // 가족 초대 링크: 이름과 연결 키를 받아 그 사용자로 시작
  try {
    const j = b64u.dec(location.hash.slice(6));
    if (j.n) {
      if (!PROFILES.includes(j.n)) PROFILES.push(j.n); saveProfiles(); localStorage.setItem("pilsa.profile", j.n);
      // 초대받은 기기는 '기본 사용자'(초대한 사람의 기록)를 쓰지 못하게 한다 — 이 기기에 기본 사용자 기록이 없을 때만
      if (!localStorage.getItem("pilsa.v1")) localStorage.setItem("pilsa.guest", "1");
    }
    if (j.k) { const sy = JSON.parse(localStorage.getItem("pilsa.sync") || "{}"); if (sy.token !== j.k) localStorage.setItem("pilsa.sync", JSON.stringify({ token: j.k, gist: j.g || "" })); }
    sessionStorage.setItem("pilsa.joined", j.n || "1");
  } catch {}
  history.replaceState(null, "", location.pathname + location.search);
}
// 이미 초대받아 쓰던 기기(기본 사용자 기록 없이 가족 이름만 있음)도 손님 기기로 본다
if (!localStorage.getItem("pilsa.v1") && PROFILES.length && localStorage.getItem("pilsa.profile")) localStorage.setItem("pilsa.guest", "1");
const GUEST = localStorage.getItem("pilsa.guest") === "1" && PROFILES.length > 0;
const ME = localStorage.getItem("pilsa.profile") || (GUEST ? PROFILES[0] : "");
const pid = (n) => { let h = 5381; for (const ch of n) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(16); };
const WHO = ME || localStorage.getItem("pilsa.mainName") || "";

// ── 저장 ─────────────────────────────────────────────
const KEY = ME ? `pilsa.v1:${pid(ME)}` : "pilsa.v1";
const SIZES = [16, 18, 20, 22, 24, 27, 30];
const S = Object.assign(
  { done: {}, days: {}, other: {}, last: null, opt: { spaces: true, punct: false }, fs: 2 },
  JSON.parse(localStorage.getItem(KEY) || "{}")
);
if (S.work === undefined) S.work = innerWidth >= 900;   // PC 에선 처음부터 업무 대시보드 모양
if (!S.dev) S.dev = Math.random().toString(36).slice(2, 10);   // 이 기기 이름표 (동기화용)
const save = () => { localStorage.setItem(KEY, JSON.stringify(S)); schedulePush(); };
// 그날 쓴 절 = 이 기기 + 다른 기기들
const dayN = (d) => (S.days[d] || 0) + Object.values(S.other || {}).reduce((a, o) => a + (o[d] || 0), 0);

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const BOOK = Object.fromEntries(BOOKS.map((b, i) => [b[0], { i, code: b[0], name: b[1], abbr: b[2], counts: b[3] }]));
const TOTAL = BOOKS.reduce((a, b) => a + b[3].reduce((x, y) => x + y, 0), 0);
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const doneSet = (b, c) => new Set(S.done[`${b}.${c}`] || []);
const doneCount = (b, c) => (S.done[`${b}.${c}`] || []).length;
const bookDone = (b) => BOOK[b].counts.reduce((a, _, i) => a + doneCount(b, i + 1), 0);
const bookTotal = (b) => BOOK[b].counts.reduce((a, x) => a + x, 0);
const allDone = () => Object.values(S.done).reduce((a, x) => a + x.length, 0);

function markDone(b, c, n) {
  const k = `${b}.${c}`, arr = S.done[k] || (S.done[k] = []);
  if (!arr.includes(n)) { arr.push(n); arr.sort((x, y) => x - y); }
  S.days[today()] = (S.days[today()] || 0) + 1;   // 다시 쓴 절도 '오늘 쓴 절'로 센다
  save();
}

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2300);
}

// ── 본문 (enc/ 의 잠긴 파일을 비밀번호로 만든 키로 푼다) ──────
const KEYSTORE = "pilsa.key";
let aesKey = null;
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function useRaw(raw) { aesKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); }
async function decrypt(buf) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.subarray(0, 12) }, aesKey, buf.subarray(12)));
}
async function unlock(pw) {
  const info = await (await fetch("enc/key.json", { cache: "no-cache" })).json();
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(info.salt), iterations: info.iter }, base, 256));
  await useRaw(raw);
  await decrypt(unb64(info.check));            // 비번이 틀리면 여기서 OperationError
  localStorage.setItem(KEYSTORE, b64(raw));
}
const cache = new Map();
async function loadBook(code) {
  if (!cache.has(code)) cache.set(code, (async () => {
    const r = await fetch(`enc/${code}.bin`);
    if (!r.ok) throw new Error(r.status);
    try { return JSON.parse(new TextDecoder().decode(await decrypt(new Uint8Array(await r.arrayBuffer())))); }
    catch (e) { if (e.name === "OperationError") { localStorage.removeItem(KEYSTORE); showLock("비밀번호를 다시 입력해 주세요"); } throw e; }
  })().catch((e) => { cache.delete(code); throw e; }));
  return cache.get(code);
}
function showLock(msg = "") {
  $("#lock").hidden = false; $("#lockMsg").textContent = msg;
  setTimeout(() => $("#pw").focus(), 50);
}
$("#lockForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#lockMsg").textContent = "여는 중…";
  try { await unlock($("#pw").value.trim()); $("#lock").hidden = true; $("#pw").value = ""; route(); }
  catch (err) {
    $("#lockMsg").textContent = err.name === "OperationError" ? "비밀번호가 맞지 않아요"
      : !window.crypto?.subtle ? "이 브라우저에서는 열 수 없어요" : "열지 못했어요. 인터넷 연결을 확인해 주세요";
  }
});

// ── 회사 모드: 이름을 업무 용어로 바꾼다 ───────────────
const W = () => !!S.work;
const CODE = (code) => code.toUpperCase();
const pad = (n, k = 3) => String(n).padStart(k, "0");
const bookName = (code) => (W() ? `${CODE(code)}` : BOOK[code].name);
const chName = (code, c) => (W() ? `${CODE(code)}-${pad(c)}` : `${BOOK[code].name} ${c}장`);
const U = () => (W() ? "건" : "절");
const T = (normal, work) => (W() ? work : normal);
// 최근 n일 처리량 막대 그래프
function trend(n = 14) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); out.push([d, dayN(today(d))]); }
  const max = Math.max(5, ...out.map((x) => x[1]));
  return `<div class="wd-card wd-trend"><div class="wd-h">일별 처리량 <small>최근 ${n}일</small></div><div class="wd-bars">${out.map(([d, v]) =>
    `<i style="height:${Math.max(3, (v / max) * 100)}%" title="${v}건"${v ? "" : ' class="z"'}><em>${d.getMonth() + 1}/${d.getDate()}</em></i>`).join("")}</div></div>`;
}
function kpis(items) {
  return `<div class="wd-kpis">${items.map(([label, val, sub, id]) =>
    `<div class="wd-card"><span>${label}</span><b${id ? ` id="${id}"` : ""}>${val}</b><em>${sub}</em></div>`).join("")}</div>`;
}
function workTop(code, c, n) {
  const d = doneCount(code, c), all = allDone();
  return kpis([
    ["금일 처리", `${dayN(today())}건`, `연속 ${streak()}일 가동`, "kToday"],
    ["배치 진행", `${d} / ${n}`, `${chName(code, c)}`, "kBatch"],
    ["문서 진행률", `${Math.floor((bookDone(code) / bookTotal(code)) * 100)}%`, `${CODE(code)} · DOC-${pad(BOOK[code].i + 1, 2)}`, ""],
    ["전체 처리율", `${((all / TOTAL) * 100).toFixed(2)}%`, `${all.toLocaleString()} / ${TOTAL.toLocaleString()}건`, "kAll"],
  ]) + trend();
}
function sideActive() {
  const h = location.hash;
  document.querySelectorAll("#side [data-nav]").forEach((a) => a.classList.toggle("on",
    a.dataset.nav === (h.startsWith("#/r/") ? "queue" : h.startsWith("#/b/") ? "docs" : "home")));
}
function applyMode() {
  document.body.classList.toggle("work", W());
  $("#favicon").href = W() ? "work-icon.svg" : "icon-192.png";
  $("#lockTitle").textContent = T("성경필사", "Workspace");
  $("#lockSub").textContent = T("비밀번호를 입력해 주세요", "접속 코드를 입력하세요");
  $("#lockBtn").textContent = T("열기", "로그인");
}

// ── 상단 막대 ────────────────────────────────────────
function setBar(title, backHash) {
  $("#title").textContent = title;
  document.title = W() ? "업무 현황 - Workspace" : title === "성경필사" ? title : `${title} · 성경필사`;
  const back = $("#back");
  back.hidden = !backHash;
  back.onclick = () => (location.hash = backHash);
}
function applyFont() { document.documentElement.style.setProperty("--fs", SIZES[S.fs] + "px"); }
$("#fontDown").onclick = () => { S.fs = Math.max(0, S.fs - 1); applyFont(); save(); };
$("#fontUp").onclick = () => { S.fs = Math.min(SIZES.length - 1, S.fs + 1); applyFont(); save(); };

// ── 홈 ──────────────────────────────────────────────
function streak() {
  let n = 0, d = new Date();
  if (!dayN(today(d))) d.setDate(d.getDate() - 1);     // 오늘 아직 안 썼으면 어제부터 센다
  while (dayN(today(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function home() {
  setBar(T("성경필사", "업무 현황 대시보드"));
  const done = allDone(), pct = (done / TOTAL) * 100;
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const n = dayN(today(d));
    week.push(`<div><i class="${n ? "on" : ""}">${n ? `<em>${n}</em>` : ""}</i>${W() ? `${d.getMonth() + 1}/${d.getDate()}` : "일월화수목금토"[d.getDay()]}</div>`);
  }
  // 이어 쓰기: 마지막 장을 다 썼으면 다음 장으로
  let L = S.last && BOOK[S.last.b], LC = S.last && S.last.c;
  if (L && doneCount(L.code, LC) >= L.counts[LC - 1]) {
    if (LC < L.counts.length) LC++;
    else if (BOOKS[L.i + 1]) { L = BOOK[BOOKS[L.i + 1][0]]; LC = 1; }
  }
  const section = (from, to, label) => {
    const list = BOOKS.slice(from, to);
    const d = list.reduce((a, b) => a + bookDone(b[0]), 0), t = list.reduce((a, b) => a + bookTotal(b[0]), 0);
    return `<h2 class="sec">${label}<small>${d.toLocaleString()} / ${t.toLocaleString()}${U()}</small></h2><div class="books">` +
      list.map(([code, name]) => {
        const bd = bookDone(code), bt = bookTotal(code);
        return `<button class="book ${bd === bt ? "done" : ""}" data-b="${code}"><b>${W() ? CODE(code) : name}</b><span>${W() ? `DOC-${pad(BOOK[code].i + 1, 2)} · ` : ""}${bd ? `${Math.floor((bd / bt) * 100)}%` : `${BOOK[code].counts.length}${T("장", "배치")}`}</span><div class="meter"><i style="width:${(bd / bt) * 100}%"></i></div></button>`;
      }).join("") + "</div>";
  };
  view.innerHTML = `
    <section class="hero">
      <div class="sub">${T("성경 전체 필사", "전체 처리율")}${WHO && (ME || PROFILES.length) ? ` · ${esc(WHO)}` : ""}</div>
      <div class="big">${pct < 10 && pct > 0 ? pct.toFixed(2) : pct.toFixed(1)}%</div>
      <div class="sub">${done.toLocaleString()} / ${TOTAL.toLocaleString()}${U()}</div>
      <div class="meter"><i style="width:${pct}%"></i></div>
      <div class="stats">
        <div class="stat"><b>${dayN(today())}</b><span>${T("오늘 쓴 절", "금일 처리")}</span></div>
        <div class="stat"><b>${streak()}</b><span>${T("연속 일수", "연속 가동일")}</span></div>
        <div class="stat"><b>${BOOKS.filter((b) => bookDone(b[0]) === bookTotal(b[0])).length}</b><span>${T("마친 책", "완료 문서")}</span></div>
      </div>
      <div class="week">${week.join("")}</div>
      ${L ? `<button class="resume" id="resume">${T("이어 쓰기", "작업 계속")} · ${chName(L.code, LC)}</button>` : `<button class="resume" id="resume">${T("창세기 1장부터 시작하기", "작업 시작 · GEN-001")}</button>`}
    </section>
    ${W() ? trend(14) : ""}
    ${section(0, 39, T("구약", "아카이브 A"))}
    ${section(39, 66, T("신약", "아카이브 B"))}`;
  $("#resume").onclick = () => (location.hash = L ? `#/r/${L.code}/${LC}` : "#/r/gen/1");
  view.querySelectorAll(".book").forEach((el) => (el.onclick = () => (location.hash = `#/b/${el.dataset.b}`)));
}

// ── 장 고르기 ────────────────────────────────────────
function book(code) {
  const B = BOOK[code];
  if (!B) return (location.hash = "#/");
  setBar(W() ? `${CODE(code)} · DOC-${pad(B.i + 1, 2)}` : B.name, "#/");
  const bd = bookDone(code), bt = bookTotal(code);
  view.innerHTML = `
    <div class="chhead"><span>${B.counts.length}${T("장", "개 배치")} · ${bt.toLocaleString()}${U()}</span><span>${bd.toLocaleString()}${U()} ${T("필사", "처리")} (${Math.floor((bd / bt) * 100)}%)</span></div>
    <div class="chapters">${B.counts.map((n, i) => {
      const d = doneCount(code, i + 1), last = S.last && S.last.b === code && S.last.c === i + 1;
      return `<button class="chap ${d === n ? "done" : ""} ${last ? "last" : ""}" data-c="${i + 1}">${i + 1}${d && d < n ? `<i style="width:${(d / n) * 100}%"></i>` : ""}</button>`;
    }).join("")}</div>`;
  view.querySelectorAll(".chap").forEach((el) => (el.onclick = () => (location.hash = `#/r/${code}/${el.dataset.c}`)));
}

// ── 비교 ─────────────────────────────────────────────
const PUNCT = /[.,?!·:;'"“”‘’()\[\]…~\-—]/;
function skippable(ch) {
  return (S.opt.spaces && /\s/.test(ch)) || (S.opt.punct && PUNCT.test(ch));
}
function prepTyped(s) {
  let out = s.replace(/\s+/g, " ").replace(/^ /, "");
  return [...out].filter((ch) => !skippable(ch));
}
// 한글 조합 중인 글자인지: 마지막 글자가 목표 글자를 '쓰는 중'이면 틀림으로 보지 않는다.
const H0 = 0xac00;
const parts = (ch) => { const c = ch.charCodeAt(0) - H0; return c < 0 || c > 11171 ? null : [Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28]; };
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JONG2CHO = { 1: 0, 2: 1, 4: 2, 7: 3, 8: 5, 16: 6, 17: 7, 19: 9, 20: 10, 21: 11, 22: 12, 23: 14, 24: 15, 25: 16, 26: 17, 27: 18 };
function partial(typed, target, next) {
  if (!typed || !target) return false;
  const code = typed.charCodeAt(0);
  if (code >= 0x3131 && code <= 0x318e) return true;                // 낱자 (ㅇ, ㅎ …)
  const a = parts(typed), b = parts(target);
  if (!a || !b || a[0] !== b[0]) return false;
  if (a[1] !== b[1]) return a[2] === 0;                                 // 겹모음 쓰는 중 (오 → 와)
  if (a[2] === 0) return b[2] !== 0;                                    // 받침 아직
  if (b[2] === 0) {                                                     // 다음 글자 첫소리가 받침으로 붙은 상태 (여+ㅎ → 옇)
    const n = next && parts(next);
    return !!n && JONG2CHO[a[2]] === n[0];
  }
  return a[2] !== b[2];                                                 // 겹받침 쓰는 중 (갑 → 값) 등
}

// ── 필사 화면 ────────────────────────────────────────
let R = null;   // 현재 장 상태

async function read(code, c) {
  const B = BOOK[code];
  c = +c;
  if (!B || !(c >= 1 && c <= B.counts.length)) return (location.hash = "#/");
  setBar(chName(code, c), `#/b/${code}`);
  view.innerHTML = `<p class="hint">본문을 불러오는 중…</p>`;
  let verses;
  try { verses = (await loadBook(code))[c - 1]; }
  catch (e) { view.innerHTML = `<p class="hint">본문을 불러오지 못했어요. (${esc(String(e.message))})</p>`; return; }
  if (location.hash !== `#/r/${code}/${c}`) return;

  const done = doneSet(code, c);
  R = { code, c, verses, cur: -1, composing: false };
  S.last = { b: code, c, t: Date.now() }; save();

  view.innerHTML = `${W() ? `<div id="wtop">${workTop(code, c, verses.length)}</div>` : ""}
    <div class="chhead"><span id="prog"></span><span>${T("개역개정", `원문 대조 입력 · ${chName(code, c)}`)}</span></div>
    <div class="page">${verses.map((v, i) =>
      `${v.h ? `<h3>${esc(v.h)}</h3>` : ""}<div class="v ${done.has(v.n) ? "done" : ""}" data-i="${i}"><sup>${W() ? "#" : ""}${v.l || v.n}</sup><span class="t">${esc(v.t)}</span></div>${v.m ? `<h3>${esc(v.m)}</h3>` : ""}`
    ).join("")}</div>
    <div id="finish"></div>
    <div class="chnav">
      ${c > 1 ? `<a class="navbtn" href="#/r/${code}/${c - 1}">‹ ${W() ? pad(c - 1) : c - 1 + "장"}</a>` : "<span></span>"}
      ${c < B.counts.length ? `<a class="navbtn" href="#/r/${code}/${c + 1}">${W() ? pad(c + 1) : c + 1 + "장"} ›</a>` : nextBookLink(code)}
    </div>`;
  view.querySelectorAll(".navbtn").forEach((a) => { a.style.textDecoration = "none"; a.style.color = "inherit"; });

  // 입력칸은 하나만 만들어 절 사이로 옮겨 다닌다 (모바일 키보드가 닫히지 않게)
  const ta = newTA();
  const tools = document.createElement("div");
  tools.className = "vtools";
  tools.innerHTML = `<span id="acc"></span><button type="button" id="skip">${T("이 절 건너뛰기", "보류")}</button>`;
  R.ta = ta; R.tools = tools;
  tools.querySelector("#skip").onclick = () => { const n = nextTodo(R.cur + 1); go(n === -1 ? -1 : n); };

  view.querySelectorAll(".v").forEach((el) => (el.onclick = () => { const i = +el.dataset.i; if (i !== R.cur) go(i); }));
  go(nextTodo(0), true);
}

function nextBookLink(code) {
  const nb = BOOKS[BOOK[code].i + 1];
  return nb ? `<a class="navbtn" href="#/r/${nb[0]}/1">${bookName(nb[0])} ›</a>` : "<span></span>";
}
// 절마다 새 입력칸을 쓴다: 같은 칸을 비워 다시 쓰면 맥 받아쓰기가 앞 절 문장을 도로 넣는다
// 받아쓰기가 도로 넣은 앞 절 문장은 입력칸 안에서 흐린 취소선으로 보여 준다 (글자는 투명 입력칸 위에 겹쳐 그림)
function cutAt(raw, n) {          // 친 글자 n자가 끝나는 원문 위치
  for (let k = 1; k <= raw.length; k++) if (prepTyped(raw.slice(0, k)).length >= n) return k;
  return raw.length;
}
function mask(skipN) {
  const ta = R.ta, raw = ta.value, i = skipN ? cutAt(raw, skipN) : 0;
  ta._wrap.classList.toggle("masked", !!skipN);
  ta._mir.innerHTML = skipN ? `<s>${esc(raw.slice(0, i))}</s>${esc(raw.slice(i))}\u200b` : "";
}
function newTA() {
  const ta = document.createElement("textarea");
  ta.className = "type"; ta.rows = 2;
  ta.setAttribute("autocomplete", "off"); ta.setAttribute("autocorrect", "off");
  ta.setAttribute("autocapitalize", "off"); ta.spellcheck = false;
  ta.placeholder = T("위 말씀을 따라 써 보세요", "원문 내용을 입력하세요");
  ta.addEventListener("compositionstart", () => (R.composing = true));
  ta.addEventListener("compositionend", () => { R.composing = false; paint(); });
  ta.addEventListener("input", () => { autoGrow(ta); paint(); });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (!check(true)) shake(ta); }
  });
  const wrap = document.createElement("div"), mir = document.createElement("div");
  wrap.className = "tawrap"; mir.className = "type mirror"; mir.setAttribute("aria-hidden", "true");
  wrap.append(ta, mir); ta._wrap = wrap; ta._mir = mir;
  return ta;
}
function nextTodo(from) {
  const done = doneSet(R.code, R.c);
  for (let i = from; i < R.verses.length; i++) if (!done.has(R.verses[i].n)) return i;
  for (let i = 0; i < from; i++) if (!done.has(R.verses[i].n)) return i;
  return -1;
}
function autoGrow(ta) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + 2 + "px"; }
function shake(el) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }

function progress() {
  const d = doneCount(R.code, R.c), n = R.verses.length;
  $("#prog").textContent = `${d} / ${n}${U()}`;
  if (W() && $("#wtop")) $("#wtop").innerHTML = workTop(R.code, R.c, n);   // 지표·그래프를 바로 갱신
  const fin = $("#finish");
  if (d === n && R.cur === -1) {
    const B = BOOK[R.code], hasNext = R.c < B.counts.length, nb = BOOKS[B.i + 1];
    const href = hasNext ? `#/r/${R.code}/${R.c + 1}` : nb ? `#/r/${nb[0]}/1` : "#/";
    fin.innerHTML = W()
      ? `<div class="finish"><p>${chName(R.code, R.c)} 배치 처리 완료</p>
      <small>금일 ${dayN(today())}건 처리</small>
      <div class="btns"><button class="primary" id="nextCh">${hasNext ? `다음 배치 (${pad(R.c + 1)})` : nb ? `${CODE(nb[0])} 시작` : "대시보드"}</button>
      <button id="toBook">배치 목록</button></div></div>`
      : `<div class="finish"><p>${B.name} ${R.c}장 필사를 마쳤어요</p>
      <small>오늘 ${dayN(today())}절 썼어요</small>
      <div class="btns"><button class="primary" id="nextCh">${hasNext ? `${R.c + 1}장 쓰기` : nb ? `${nb[1]} 시작` : "처음으로"}</button>
      <button id="toBook">${B.name} 목록</button></div></div>`;
    $("#nextCh").onclick = () => (location.hash = href);
    $("#toBook").onclick = () => (location.hash = `#/b/${R.code}`);
  } else fin.innerHTML = "";
}

function go(i, first) {
  const prev = view.querySelector(".v.cur");
  if (prev) {
    prev.classList.remove("cur");
    $(".t", prev).textContent = R.verses[+prev.dataset.i].t;
  }
  R.cur = i;
  if (!first || R.ta.value) { const old = R.ta; R.ta = newTA(); old._wrap.remove(); }
  R.composing = false; clearTimeout(R.advT); R.skip = null;
  if (i === -1) { R.ta._wrap.remove(); R.tools.remove(); R.ta.blur(); progress(); $("#finish").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  const el = view.querySelector(`.v[data-i="${i}"]`);
  el.classList.add("cur");
  el.append(R.ta._wrap, R.tools);
  autoGrow(R.ta);
  paint();
  progress();
  R.ta.focus({ preventScroll: true });
  // PC 에서 마지막 글자를 확정시키느라 입력칸을 놓았을 때는 한 박자 뒤에 다시 커서를 넣는다
  setTimeout(() => { if (R && R.cur === i && document.activeElement !== R.ta && $("#cover").hidden) R.ta.focus({ preventScroll: true }); }, 0);
  const r = el.getBoundingClientRect();
  if (!first || r.top > innerHeight * 0.6) el.scrollIntoView({ behavior: first ? "auto" : "smooth", block: "center" });
}

// 현재 절을 글자 단위로 칠한다
function paint() {
  const v = R.verses[R.cur], target = [...v.t];
  const keep = [];
  target.forEach((ch, k) => { if (!skippable(ch)) keep.push(k); });
  let typed = prepTyped(R.ta.value), skipN = 0;
  // 맥 받아쓰기(음성)는 말을 시작한 뒤의 내용 전체를 다시 넣어 앞 절이 딸려 온다 → 이미 끝낸 앞부분은 무시
  if (R.skip && typed.length >= R.skip.length && R.skip.every((ch, k) => typed[k] === ch)) { skipN = R.skip.length; typed = typed.slice(skipN); }
  if (skipN && !R.composing) {   // 확정된 글자면 입력칸에서 아예 지운다 (조합 중일 땐 건드리면 꼬이므로 흐리게만 표시)
    const rest = R.ta.value.slice(cutAt(R.ta.value, skipN)).replace(/^\s+/, "");
    R.ta.value = rest; R.ta.setSelectionRange(rest.length, rest.length); autoGrow(R.ta);
    typed = prepTyped(rest); skipN = 0;
  }
  mask(skipN);
  const cls = new Array(target.length).fill("");
  let ok = 0, bad = 0;
  typed.forEach((ch, k) => {
    if (k >= keep.length) return;   // 넘친 글자는 다음 문단으로 옮긴다
    const ti = keep[k];
    if (ch === target[ti]) { cls[ti] = "ok"; ok++; }
    else if (k === typed.length - 1 && (R.composing || partial(ch, target[ti], target[keep[k + 1]]))) cls[ti] = "now";
    else { cls[ti] = "bad"; bad++; }
  });
  // 건너뛴 글자(띄어쓰기·부호)는 앞까지 쓴 만큼 채운다
  const upto = typed.length >= keep.length ? target.length : keep[typed.length];
  for (let k = 0; k < upto; k++) if (!cls[k]) cls[k] = "ok";
  if (typed.length < keep.length && !cls[keep[typed.length]] && !typed.length) cls[keep[0]] = "now";
  $(".t", view.querySelector(".v.cur")).innerHTML = target.map((ch, k) =>
    `<c class="${cls[k]}${ch === " " ? " space" : ""}">${esc(ch)}</c>`).join("");
  const acc = $("#acc");
  acc.textContent = typed.length ? `${Math.min(typed.length, keep.length)} / ${keep.length}자${bad ? ` · 틀린 글자 ${bad}` : ""}` : "";
  R.state = { ok, bad, total: keep.length, over: Math.max(0, typed.length - keep.length), skipN };
  check(false);
}

// 친 글자 중 문단 길이(n자)를 넘어선 뒷부분 (원래 친 그대로)
function overflow(raw, n) {
  for (let i = 1; i <= raw.length; i++) if (prepTyped(raw.slice(0, i)).length >= n) return raw.slice(i).replace(/^\s+/, "");
  return "";
}
function check(enter) {
  const st = R.state;
  if (!st) return false;
  clearTimeout(R.advT);
  if (!(st.ok === st.total && st.bad === 0)) return false;
  if (R.composing) {
    // PC 한글 입력기는 마지막 글자를 '조합 중'으로 붙잡고 있다. 바로 넘기면 이어 치던 다음 문단 첫 글자가 사라지므로
    // 손을 뗄 때(0.4초)까지 기다렸다가 입력칸을 잠깐 놓아 글자를 확정시키고 넘어간다. 이어 친 글자는 다음 문단으로 옮긴다.
    if (!matchMedia("(pointer: fine)").matches && !enter) return false;   // 휴대폰은 원래대로
    R.advT = setTimeout(() => {
      if (!R || !R.composing) return;
      R.ta.blur();
      setTimeout(() => { if (R && R.composing) { R.composing = false; paint(); } }, 60);   // compositionend 가 안 오는 브라우저 대비
    }, enter ? 0 : 400);
    return true;
  }
  const carry = st.over ? overflow(R.ta.value, st.skipN + st.total) : "";
  const nextSkip = prepTyped(R.ta.value).slice(0, st.skipN + st.total);   // 다음 절에서 무시할 앞부분
  const v = R.verses[R.cur], el = view.querySelector(`.v[data-i="${R.cur}"]`);
  markDone(R.code, R.c, v.n);
  el.classList.add("done");
  const n = nextTodo(R.cur + 1);
  if (n === -1) toast(W() ? `${chName(R.code, R.c)} 처리 완료` : `${BOOK[R.code].name} ${R.c}장 완료!`);
  go(n);
  if (R.cur !== -1) { R.skip = nextSkip; if (carry) { R.ta.value = carry; autoGrow(R.ta); } paint(); }
  return true;
}

// ── 설정·백업 ────────────────────────────────────────
const menu = $("#menu");
$("#optWork").onchange = (e) => { S.work = e.target.checked; save(); applyMode(); route(); };
$("#menuBtn").onclick = () => { syncUI(); whoUI(); $("#optWork").checked = W(); $("#optSpaces").checked = S.opt.spaces; $("#optPunct").checked = S.opt.punct; menu.showModal(); };
$("#optSpaces").onchange = (e) => { S.opt.spaces = e.target.checked; save(); if (R && R.cur >= 0 && location.hash.startsWith("#/r/")) paint(); };
$("#optPunct").onchange = (e) => { S.opt.punct = e.target.checked; save(); if (R && R.cur >= 0 && location.hash.startsWith("#/r/")) paint(); };
$("#exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(S)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: W() ? `workspace-backup-${today()}.json` : `성경필사-기록-${today()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("#importBtn").onclick = () => $("#importFile").click();
$("#importFile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || typeof d.done !== "object") throw 0;
    if (!confirm("지금 기록을 불러온 파일로 바꿀까요?")) return;
    Object.assign(S, d); save(); applyFont(); menu.close(); route(); toast("기록을 불러왔어요");
  } catch { alert("성경필사 기록 파일이 아니에요."); }
  e.target.value = "";
};

// ── 길 찾기 ──────────────────────────────────────────
function route() {
  if (location.hash.startsWith("#join=")) return location.reload();   // 이미 열린 탭에서 초대 링크를 눌렀을 때
  const p = location.hash.replace(/^#\/?/, "").split("/");
  R = p[0] === "r" ? R : null;
  if (p[0] === "b") book(p[1]);
  else if (p[0] === "r") read(p[1], p[2]);
  else home();
  if (p[0] !== "r") scrollTo(0, 0);
  sideActive();
}
addEventListener("hashchange", route);
// ── 기기 간 동기화 (GitHub 비공개 gist 에 기록 파일 하나) ──────
const SYNCKEY = "pilsa.sync", FILE = ME ? `bible-pilsa-${pid(ME)}.json` : "bible-pilsa.json";
const SY = JSON.parse(localStorage.getItem(SYNCKEY) || "{}");      // { token, gist, at }
const saveSY = () => localStorage.setItem(SYNCKEY, JSON.stringify(SY));
let pushTimer = null, syncing = null, dirty = false;
function schedulePush() {
  if (!SY.token) return;
  dirty = true; clearTimeout(pushTimer);
  pushTimer = setTimeout(() => sync(), 4000);
}
async function gh(path, opt = {}) {
  const r = await fetch("https://api.github.com" + path, { ...opt, cache: "no-store",
    headers: { Authorization: "Bearer " + SY.token, Accept: "application/vnd.github+json", ...(opt.body ? { "Content-Type": "application/json" } : {}) } });
  if (r.status === 401) throw new Error("연결 키가 맞지 않거나 만료됐어요");
  if (!r.ok) throw new Error("GitHub 응답 " + r.status);
  return r.json();
}
const mine = () => ({ v: 1, done: S.done, days: { ...S.other, [S.dev]: S.days }, last: S.last, opt: S.opt });
function merge(R) {
  for (const [k, arr] of Object.entries(R.done || {})) {
    const set = new Set([...(S.done[k] || []), ...arr]);
    S.done[k] = [...set].sort((a, b) => a - b);
  }
  for (const [dev, days] of Object.entries(R.days || {})) if (dev !== S.dev) S.other[dev] = days;
  if (R.last && (!S.last || (R.last.t || 0) > (S.last.t || 0))) S.last = R.last;
}
async function readRemote() {
  if (!SY.gist) {
    const list = await gh("/gists?per_page=100");
    const g = list.find((g) => g.files && Object.keys(g.files).some((n) => n.startsWith("bible-pilsa")));   // 가족이 같은 gist 를 함께 씀
    if (g) SY.gist = g.id;
    else { const ng = await gh("/gists", { method: "POST", body: JSON.stringify({ public: false, description: "성경필사 기록 (앱이 자동으로 씀)", files: { [FILE]: { content: JSON.stringify(mine()) } } }) }); SY.gist = ng.id; }
    saveSY();
  }
  const g = await gh("/gists/" + SY.gist);
  const f = g.files[FILE];
  if (!f) return null;
  return JSON.parse(f.truncated ? await (await fetch(f.raw_url)).text() : f.content);
}
async function sync(quiet = true) {
  if (!SY.token) return;
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      dirty = false;
      const before = JSON.stringify(mine());
      const R = await readRemote();
      if (R) merge(R);
      localStorage.setItem(KEY, JSON.stringify(S));
      const now = JSON.stringify(mine());
      if (!R || now !== JSON.stringify({ v: 1, done: R.done, days: R.days, last: R.last, opt: R.opt }))
        await gh("/gists/" + SY.gist, { method: "PATCH", body: JSON.stringify({ files: { [FILE]: { content: now } } }) });
      SY.at = Date.now(); SY.err = ""; saveSY();
      if (before !== now && !location.hash.startsWith("#/r/")) route();   // 다른 기기 기록이 들어오면 화면 새로 그림 (필사 중엔 건드리지 않음)
      if (!quiet) toast("동기화했어요");
    } catch (e) {
      SY.err = e.message; saveSY();
      if (!quiet) toast(e.message);
    } finally { syncing = null; syncUI(); if (dirty) schedulePush(); }
  })();
  return syncing;
}
function syncUI() {
  const on = !!SY.token;
  $("#syncOff").hidden = on; $("#syncOn").hidden = !on;
  $("#syncState").textContent = SY.err ? "문제: " + SY.err
    : SY.at ? "마지막 동기화: " + new Date(SY.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "연결됨";
}
$("#syncConnect").onclick = async () => {
  const t = $("#syncToken").value.trim();
  if (!t) return;
  SY.token = t; SY.gist = ""; SY.err = ""; saveSY();
  $("#syncState").textContent = "연결 중…"; syncUI();
  await sync(false);
  if (SY.err) { delete SY.token; saveSY(); syncUI(); alert("연결하지 못했어요: " + SY.err); }
  else $("#syncToken").value = "";
};
$("#syncNow").onclick = () => sync(false);
$("#syncCopy").onclick = async () => {        // 홈 화면 앱끼리는 저장 공간이 달라 키를 직접 옮겨야 한다
  const t = SY.token;
  if (!t) return;
  try { await navigator.clipboard.writeText(t); }
  catch { const i = document.createElement("input"); i.value = t; document.body.append(i); i.select(); document.execCommand("copy"); i.remove(); }
  alert("연결 키를 복사했어요. 다른 앱의 '기기 간 동기화' 칸에 붙여넣고 연결을 누르세요.");
};
function whoUI() {
  $("#inviteBtn").hidden = GUEST;
  const sel = $("#who");
  sel.innerHTML = [...(GUEST ? [] : [["", (localStorage.getItem("pilsa.mainName") || "나") + " (기본)"]]), ...PROFILES.map((n) => [n, n])]
    .map(([v, l]) => `<option value="${esc(v)}"${v === ME ? " selected" : ""}>${esc(l)}</option>`).join("");
}
$("#who").onchange = (e) => { localStorage.setItem("pilsa.profile", e.target.value); location.hash = ""; location.reload(); };
$("#whoAdd").onclick = () => {
  const n = (prompt("새 사용자 이름 (예: 아내)") || "").trim();
  if (!n) return;
  if (!PROFILES.includes(n)) { PROFILES.push(n); saveProfiles(); }
  localStorage.setItem("pilsa.profile", n); location.hash = ""; location.reload();
};
$("#inviteBtn").onclick = async () => {
  const n = (prompt("초대할 분의 이름 (예: 아내)\n그분의 기록은 이 이름으로 따로 저장돼요.") || "").trim();
  if (!n) return;
  const link = location.origin + location.pathname + "#join=" + b64u.enc({ n, k: SY.token, g: SY.gist });
  $("#inviteLink").value = link; $("#inviteLink").hidden = false; $("#inviteLink").select();
  try { await navigator.clipboard.writeText(link); toast("초대 링크를 복사했어요"); } catch { toast("아래 링크를 길게 눌러 복사하세요"); }
};
$("#syncDisconnect").onclick = () => {
  if (!confirm("이 기기의 동기화를 끌까요? (기록은 이 기기에 그대로 남아요)")) return;
  for (const k of Object.keys(SY)) delete SY[k]; saveSY(); syncUI();
};
document.addEventListener("visibilitychange", () => { if (SY.token) sync(); });   // 앱을 열거나 닫을 때마다 맞춤
syncUI();

// 화면 가리기: Esc 또는 ⧉ 버튼 → 가짜 업무 화면, 다시 누르거나 화면을 누르면 돌아옴
function cover(on) {
  const c = $("#cover");
  on = on ?? c.hidden;
  if (on === !c.hidden) return;
  if (on) { buildCover(); document.activeElement?.blur(); cover.title = document.title; document.title = "업무 현황 - Workspace"; }
  else { document.title = cover.title || document.title; if (R && R.ta && R.cur >= 0) R.ta.focus({ preventScroll: true }); }
  c.hidden = !on;
}
function buildCover() {
  const r = (a, b) => Math.round(a + Math.random() * (b - a));
  const bars = Array.from({ length: 12 }, (_, i) => `<i style="height:${r(30, 95)}%"><em>${i + 1}월</em></i>`).join("");
  const rows = [["REQ-2041", "분기 실적 자료 취합", "진행 중"], ["REQ-2038", "협력사 계약 갱신 검토", "검토"], ["REQ-2035", "서버 점검 일정 공유", "완료"],
    ["REQ-2033", "신규 입사자 계정 발급", "완료"], ["REQ-2029", "예산 집행 내역 정리", "진행 중"], ["REQ-2027", "주간 회의록 배포", "완료"]];
  $("#cover").innerHTML = `<div class="cv">
    <div class="cv-top"><b>Workspace</b><span>대시보드 · 리포트 · 일정 · 결재</span></div>
    <h1>주간 운영 현황</h1>
    <div class="cv-kpi">
      <div><span>처리 요청</span><b>${r(1100, 1400).toLocaleString()}</b><em>▲ ${r(2, 9)}.${r(0, 9)}%</em></div>
      <div><span>평균 처리 시간</span><b>${r(1, 3)}.${r(0, 9)}h</b><em>▼ ${r(1, 6)}.${r(0, 9)}%</em></div>
      <div><span>SLA 준수율</span><b>9${r(6, 9)}.${r(0, 9)}%</b><em>▲ 0.${r(1, 9)}%p</em></div>
      <div><span>미결 건</span><b>${r(20, 60)}</b><em>전주 대비</em></div>
    </div>
    <div class="cv-grid">
      <div class="cv-card"><h2>월별 처리량</h2><div class="cv-bars">${bars}</div></div>
      <div class="cv-card"><h2>최근 요청</h2><table>${rows.map((x) => `<tr><td>${x[0]}</td><td>${x[1]}</td><td><span class="tag">${x[2]}</span></td></tr>`).join("")}</table></div>
    </div></div>`;
}
$("#cover").onclick = () => cover(false);
$("#hideBtn").onclick = () => cover(true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); cover(); } });

document.querySelectorAll("#side [data-nav]").forEach((a) => (a.onclick = (e) => {
  e.preventDefault();
  const n = a.dataset.nav;
  if (n === "home" || n === "docs") location.hash = "#/";
  else if (n === "queue") { location.hash = "#/"; setTimeout(() => $("#resume")?.click(), 0); }
  else if (n === "settings") $("#menuBtn").click();
}));
if (sessionStorage.getItem("pilsa.joined")) {
  const n = sessionStorage.getItem("pilsa.joined"); sessionStorage.removeItem("pilsa.joined");
  setTimeout(() => toast(`${n === "1" ? "" : n + "님, "}환영해요! 기록은 따로 저장돼요`), 800);
}
applyMode();
applyFont();
sync();
(async () => {
  const saved = localStorage.getItem(KEYSTORE);
  if (saved && window.crypto?.subtle) { try { await useRaw(unb64(saved)); route(); return; } catch {} }
  showLock();
})();
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
