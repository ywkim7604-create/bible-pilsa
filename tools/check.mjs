// Headless Chrome 를 DevTools 프로토콜로 직접 움직여 앱을 점검한다 (추가 패키지 없음).
// 사용법: node tools/check.mjs http://127.0.0.1:8770/ out-dir
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8770/";
const out = process.argv[3] || "/tmp";
const CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9334;
const chrome = spawn(CH, [
  "--headless=new", `--remote-debugging-port=${port}`, "--no-first-run",
  "--autoplay-policy=no-user-gesture-required", "--mute-audio",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "chk-"))}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map(); const logs = [];
ws.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === "Runtime.exceptionThrown") logs.push("EXC " + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") logs.push("ERR " + d.params.args.map((a) => a.value).join(" "));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(out, name), Buffer.from(r.result.data, "base64")); };
await send("Runtime.enable"); await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send("Page.navigate", { url }); await sleep(1500);
await ev("localStorage.clear()"); await send("Page.reload"); await sleep(1500);
const R = {};
R.lockShown = await ev("!document.querySelector('#lock').hidden");
const tryPw = async (pw) => { await ev(`document.querySelector('#pw').value=${JSON.stringify(pw)}; document.querySelector('#lockForm').requestSubmit()`);
  for (let i = 0; i < 40; i++) { await sleep(250); if (!(await ev("document.querySelector('#lockMsg').textContent")).includes("여는 중")) break; } };
await tryPw("0000"); R.wrongPw = await ev("document.querySelector('#lockMsg').textContent");
await tryPw(process.env.PW || ""); R.unlocked = await ev("document.querySelector('#lock').hidden");
R.books = await ev("document.querySelectorAll('.book').length");
await ev("location.hash='#/r/gen/1'"); await sleep(1200);
R.verses = await ev("document.querySelectorAll('.v').length");
R.focused = await ev("document.activeElement.className");
// 1절: 한글 조합(IME) 흉내 — '태초에' 를 낱자로 조합
const ime = async (steps) => { for (const s of steps) { await send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length }); await sleep(30); } };
await ime(["ㅌ", "태", "탳"]); R.midComp = await ev("[...document.querySelectorAll('.v.cur .t c')].slice(0,2).map(c=>c.className).join('|')");
await ime(["태"]); await send("Input.insertText", { text: "태" });
await send("Input.insertText", { text: "초에 하나님이 천지를 창조하시니라" });
await sleep(300);
R.after1 = await ev("JSON.stringify({cur: document.querySelector('.v.cur')?.dataset.i, done: document.querySelectorAll('.v.done').length, focus: document.activeElement.className})");
// 2절: 틀리게 쓰기
await send("Input.insertText", { text: "땅이 혼든하고" }); await sleep(200);
R.bad = await ev("document.querySelectorAll('.v.cur .t c.bad').length + ' / ' + document.querySelector('#acc').textContent");
await shot("2-typing.png");
// 나머지 절은 정답 넣어서 장 끝내기
await ev("document.querySelector('.type').value=''");
for (let i = 0; i < 40; i++) {
  const t = await ev("document.querySelector('.v.cur') ? (()=>{const i=+document.querySelector('.v.cur').dataset.i; return R.verses[i].t})() : null");
  if (!t) break;
  await ev(`(()=>{const ta=document.querySelector('.type'); ta.value=${JSON.stringify("")}; ta.dispatchEvent(new Event('input'));})()`);
  await send("Input.insertText", { text: t }); await sleep(60);
}
R.finish = await ev("document.querySelector('.finish p')?.textContent");
await shot("3-finish.png");
await ev("location.hash='#/'"); await sleep(600);
R.home = await ev("document.querySelector('.hero .big').textContent + ' ' + document.querySelector('.stat b').textContent");
await shot("1-home.png");
await ev("location.hash='#/b/gen'"); await sleep(500);
await shot("4-book.png");
console.log(JSON.stringify(R, null, 1)); console.log(logs.join("\n") || "오류 없음");
ws.close(); chrome.kill(); process.exit(0);
