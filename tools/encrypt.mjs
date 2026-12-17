// content/bible/*.json 을 비밀번호로 잠가 enc/ 에 쓴다 (enc/ 만 공개 저장소에 올라감).
//   enc/key.json     공개: salt·반복 횟수
//   enc/<코드>.bin   잠금: 책 한 권 본문 ([12바이트 IV][AES-GCM 암호문])
// 같은 내용이면 같은 파일이 나오도록 IV 를 내용의 HMAC 으로 정한다.
// 사용법: node tools/encrypt.mjs   (비밀번호는 content/.password)
import { webcrypto } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const subtle = webcrypto.subtle;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "content", "bible"), dst = join(root, "enc");
mkdirSync(dst, { recursive: true });

const password = readFileSync(join(root, "content", ".password"), "utf8").trim();
const ITER = 300000;
let info = existsSync(join(dst, "key.json")) ? JSON.parse(readFileSync(join(dst, "key.json"), "utf8")) : null;
if (!info || info.iter !== ITER) info = { v: 1, iter: ITER, salt: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString("base64") };

const base = await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: Buffer.from(info.salt, "base64"), iterations: ITER }, base, 512));
const aes = await subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt"]);   // 앱은 앞 32바이트만 만든다
const hmac = await subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

let n = 0, size = 0;
for (const f of readdirSync(src).filter((f) => f.endsWith(".json")).sort()) {
  const plain = readFileSync(join(src, f));
  const iv = new Uint8Array(await subtle.sign("HMAC", hmac, plain)).slice(0, 12);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  writeFileSync(join(dst, f.replace(".json", ".bin")), out);
  n++; size += out.length;
}
// 비밀번호 확인용: 짧은 글을 잠가 둔다 (책을 받기 전에 비번이 맞는지 빨리 알 수 있게)
const ok = new TextEncoder().encode("pilsa-ok");
const iv = new Uint8Array(await subtle.sign("HMAC", hmac, ok)).slice(0, 12);
info.check = Buffer.concat([Buffer.from(iv), Buffer.from(await subtle.encrypt({ name: "AES-GCM", iv }, aes, ok))]).toString("base64");
writeFileSync(join(dst, "key.json"), JSON.stringify(info) + "\n");
console.log(`잠금 완료: ${n}권, ${(size / 1024 / 1024).toFixed(1)}MB`);
