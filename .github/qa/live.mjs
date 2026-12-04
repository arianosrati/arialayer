import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
const origin = process.argv[2]; 
const routes = ["/admin","/admin/","/admin.html","/admin/index.html","/admin/manifest.webmanifest","/admin/sw.js","/admin/offline","/admin/app.js","/portfolio-assets/panel.css","/","/site.webmanifest"];
for(const path of routes){
  const first=await fetch(origin+path,{redirect:"manual",signal:AbortSignal.timeout(16000)});
  const loc=first.headers.get("location");
  const dest=loc?new URL(loc,first.url):null;
  const r=dest?await fetch(dest.href,{signal:AbortSignal.timeout(16000)}):first;
  const text=await r.text();
  console.log(path,first.status,dest?dest.origin+dest.pathname:"-",r.status,new URL(r.url).origin+new URL(r.url).pathname,r.headers.get("content-type"),"title="+(text.match(/<title[^>]*>([^<]*)/i)?.[1]||"-"),"new="+text.includes("/admin/manifest.webmanifest"),"head="+(path.match(/manifest|sw\.js/) ? text.slice(0,55).replace(/\s+/g," ") : "-"));
}
