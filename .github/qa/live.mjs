import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
const origin = process.argv[2];
if (!origin || new URL(origin).protocol !== "https:") throw Error("A public HTTPS target is required");
for (const path of ["/admin","/admin.html","/admin/"]) {
  const page = await fetch(origin+path,{signal:AbortSignal.timeout(20000)});
  assert.equal(page.status,200);assert.equal(new URL(page.url).pathname,"/admin/");
  const s = await page.text();
  assert(s.includes('id="login"') && s.includes('/admin/manifest.webmanifest'));
  for(const tag of s.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*\bintegrity="(sha384-[^"]+)"[^>]*>/g)){
    const js=await fetch(origin+tag[1]);assert.equal(js.status,200);
    assert.equal("sha384-"+createHash("sha384").update(Buffer.from(await js.arrayBuffer())).digest("base64"),tag[2]);
  }
  console.log(path+" -> "+new URL(page.url).pathname+" "+page.status);
}
for (const [url, file] of Object.entries({
  "/admin/manifest.webmanifest":"admin/manifest.webmanifest","/admin/sw.js":"admin/sw.js",
  "/admin/app.js":"admin/app.js","/admin/offline":"admin/offline.html","/portfolio-assets/panel.css":"portfolio-assets/panel.css",
  "/assets/icon-192.png":"assets/icon-192.png","/assets/icon-512.png":"assets/icon-512.png",
  "/assets/icon-maskable-512.png":"assets/icon-maskable-512.png","/assets/apple-touch-icon.png":"assets/apple-touch-icon.png"
})) {
  const r=await fetch(origin+url,{signal:AbortSignal.timeout(20000)});assert.equal(r.status,200);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile(file));console.log(url+" verified");
}
const main=await (await fetch(origin+"/")).text(), pub=await (await fetch(origin+"/site.webmanifest")).json();
assert(main.includes("data-aria-projects"));assert.equal(pub.start_url,"/");assert.equal(pub.display,"browser");
