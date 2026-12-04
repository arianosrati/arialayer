import assert from "node:assert/strict";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {readFile, writeFile, mkdir} from "node:fs/promises";
import {join, dirname, extname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
const root=resolve(process.argv[2]), out=dirname(fileURLToPath(import.meta.url));
const csp=(await readFile(join(root,"_headers"),"utf8")).match(/Content-Security-Policy:\s*([^\r\n]+)/)[1];
const credential="only-for-the-isolated-local-test", items=[{id:1,title_fa:"کتابخانهٔ شخصی",body_fa:"یک پروژهٔ آزمایشی",published:true},{id:2,title_fa:"دفترچهٔ آفلاین",body_fa:"آزمون رابط کاربری",published:false}];
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".woff2":"font/woff2",".ico":"image/x-icon"};
let outage=false,writes=0;
const server=createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,"http://127.0.0.1").pathname;
    if(outage){req.socket.destroy();return;}
    if(["/admin","/admin.html"].includes(path)){res.writeHead(301,{Location:"/admin/"}).end();return;}
    if(path==="/api/portrait"){res.writeHead(204,{"Cache-Control":"no-store"}).end();return;}
    if(path.startsWith("/api/admin/")){
      const ok=req.headers.authorization==="Bearer "+credential, list=req.method==="GET";
      if(ok&&!list)writes++;
      res.writeHead(ok?200:401,{"Content-Type":"application/json","Cache-Control":"no-store"}).end(JSON.stringify(ok?(list?items:{id:3}):{detail:"کلید ورود درست نیست."}));return;
    }
    const f=path==="/"?"index.html":path==="/admin/"?"admin/index.html":path==="/admin/offline"?"admin/offline.html":path.slice(1);
    if(!(f==="index.html"||/^(admin|assets|portfolio-assets)\/[\w.-]+$/.test(f))){res.writeHead(404).end();return;}
    const bytes=await readFile(join(root,f));
    res.writeHead(200,{"Content-Type":mime[extname(f)]||"application/octet-stream","Content-Security-Policy":csp,"Cache-Control":"no-cache"}).end(req.method==="HEAD"?undefined:bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r)); const origin="http://127.0.0.1:"+server.address().port;
const profile=join(out,"isolated-chrome-"+Date.now());await mkdir(profile,{recursive:true});
const browser=spawn(process.env.ARIA_QA_BROWSER || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",["--headless=new","--disable-gpu","--disable-extensions","--disable-background-networking","--no-first-run","--no-default-browser-check","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:["ignore","ignore","pipe"]});
let ws,session,seq=0; const pending=new Map(), failures=[];const logs=[];browser.stderr.on("data",b=>{if(logs.length<3)logs.push(b.toString().slice(0,200));});
async function endpoint(){for(let i=0;i<100;i++){try{const [port,path]=(await readFile(join(profile,"DevToolsActivePort"),"utf8")).trim().split(/\r?\n/);if(port&&path)return "ws://127.0.0.1:"+port+path;}catch{}if(browser.exitCode!==null)break;await delay(150);}throw Error("Isolated browser unavailable "+browser.exitCode+" "+logs.join(" "));}
function call(method,params={},sessionId=session){
  const id=++seq;return new Promise((ok,no)=>{const timer=setTimeout(()=>{pending.delete(id);no(Error("Timed out in "+method));},12000);pending.set(id,{ok,no,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
}
async function ev(expression){const r=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(expr){for(let i=0;i<90;i++){try{if(await ev(expr))return;}catch(e){if(!/context|navigat|Execution/i.test(e.message))throw e;}await delay(100);}throw Error("Timed out waiting for "+expr);}
async function shot(name){const r=await call("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await writeFile(join(out,name+".png"),Buffer.from(r.data,"base64"));}
async function size(width,height,mobile){await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile});}
const visible='Boolean(document.getElementById("login")) && document.readyState==="complete" && !document.getElementById("install").hidden';
try{
  ws=new WebSocket(await endpoint());await once(ws,"open");ws.addEventListener("message",e=>{const p=JSON.parse(e.data),a=pending.get(p.id);if(a){clearTimeout(a.timer);pending.delete(p.id);if(p.error)a.no(Error(p.error.message));else a.ok(p.result);}else if(p.method==="Runtime.exceptionThrown")failures.push(p.params.exceptionDetails.exception?.description||p.params.exceptionDetails.text);});
  const t=await call("Target.createTarget",{url:"about:blank"},null);session=(await call("Target.attachToTarget",{targetId:t.targetId,flatten:true},null)).sessionId;
  await call("Runtime.enable");await call("Page.enable");await size(1366,850,false);await call("Page.navigate",{url:origin+"/admin"});await until(visible);
  await ev("document.fonts.ready.then(()=>true)");assert(await ev('document.fonts.check("16px Vazirmatn") && document.querySelector(".identity img").naturalWidth>0'));await shot("login-desktop");
  let manifest=await call("Page.getAppManifest");assert.deepEqual(manifest.errors,[]);const m=JSON.parse(manifest.data);assert.equal(m.scope,"/admin/");assert.equal(m.start_url,"/admin/");assert.equal(m.display,"standalone");await until("Boolean(navigator.serviceWorker.controller)");
  const errors=await call("Page.getInstallabilityErrors");console.log("Chromium installability",JSON.stringify(errors.installabilityErrors));assert.equal(errors.installabilityErrors.length,0);
  assert.equal(await ev('navigator.serviceWorker.getRegistration("/").then(Boolean)'),false);
  assert.deepEqual(await ev('(async()=>{const c=await caches.open("arialayer-panel-offline-v1");return (await c.keys()).map(x=>new URL(x.url).pathname).sort()})()'),["/admin/offline","/assets/arialayer-mark.svg","/assets/favicon.svg","/assets/vazirmatn-variable.woff2","/portfolio-assets/panel.css"].sort());
  for(const [w,h] of [[390,844],[320,740]]){await size(w,h,true);await until("innerWidth==="+w);assert(await ev("document.documentElement.scrollWidth<=innerWidth"));if(w===390)await shot("login-mobile");}
  await ev('document.querySelector("#token").value="wrong";document.querySelector("#login").requestSubmit()');await until('document.querySelector("#status").textContent.includes("کلید") && document.querySelector("#workspace").hidden');
  await ev('document.querySelector("#token").value='+JSON.stringify(credential)+';document.querySelector("#login").requestSubmit()');await until('!document.querySelector("#workspace").hidden && document.querySelectorAll(".row").length===2');
  assert(await ev('document.querySelector("#access").hidden && document.querySelector("#token").value==="" && document.querySelector("#projectSummary").textContent.includes("۱")'));
  assert(await ev("document.documentElement.scrollWidth<=innerWidth"));await size(1366,850,false);await shot("workspace-desktop");
  await ev('document.querySelector(".row-action").click()');assert(await ev('!document.querySelector("#editor").hidden && document.activeElement.name==="title_fa" && document.activeElement.value==="کتابخانهٔ شخصی"'));
  await ev('document.querySelector("#cancel").click();document.querySelector("#new").click()');assert(await ev('document.querySelector("#project").elements.title_fa.value===""'));
  await size(320,740,true);assert(await ev("document.documentElement.scrollWidth<=innerWidth"));
  await ev('const cover=document.querySelector("[name=cover]");const transfer=new DataTransfer();transfer.items.add(new File(["test"],"sample.png",{type:"image/png"}));cover.files=transfer.files;cover.dispatchEvent(new Event("change",{bubbles:true}));');
  assert.equal(await ev('document.querySelector("[name=cover]").parentElement.querySelector(".file-name").textContent'),"sample.png");
  await ev('document.querySelector("#project").reset()');assert.equal(await ev('document.querySelector("[name=cover]").parentElement.querySelector(".file-name").textContent'),"فایلی انتخاب نشده");
  await ev('const form=document.querySelector("#project");form.elements.title_fa.value="تست";form.elements.body_fa.value="شرح پروژه";form.requestSubmit()');await until('document.querySelector("#editor").hidden && document.querySelector("#status").textContent.includes("ذخیره")');assert.equal(writes,1);
  await ev('document.querySelector("#logout").click()');assert(await ev('document.querySelector("#workspace").hidden && !document.querySelector("#access").hidden && !document.querySelector("#list").children.length'));
  outage=true;await call("Page.navigate",{url:origin+"/admin/?offline-check"});await until('Boolean(document.querySelector(".offline-content"))');
  assert.equal(await ev('fetch("/api/admin/projects",{headers:{Authorization:"Bearer local-fixture"}}).then(()=>true,()=>false)'),false);
  outage=false;await ev('document.querySelector(".offline-content a").click()');await until(visible);
  await call("Page.navigate",{url:origin+"/admin.html"});await until('location.pathname==="/admin/" && '+visible);
  await call("Page.addScriptToEvaluateOnNewDocument",{source:'window.addEventListener("beforeinstallprompt", e=>{if(e.isTrusted){e.preventDefault();e.stopImmediatePropagation();}},true)'});
  await call("Page.navigate",{url:origin+"/admin/?install-ui"});await until('location.search==="?install-ui" && '+visible);
  await ev('document.querySelector("#install").click()');await until('document.querySelector("#installGuide").open');
  await ev('document.querySelector("#installGuide form button").click()');assert.equal(await ev('document.querySelector("#installGuide").open'),false);
  await ev('window.promptCalls=0;const deferred=new Event("beforeinstallprompt",{cancelable:true});deferred.prompt=async()=>{window.promptCalls++};deferred.userChoice=Promise.resolve({outcome:"dismissed"});window.dispatchEvent(deferred);document.querySelector("#install").click()');assert.equal(await ev('window.promptCalls'),1);
  await ev('window.dispatchEvent(new Event("appinstalled"))');assert(await ev('document.querySelector("#install").hidden'));
  const liveOrigin=process.env.ARIA_LIVE_ORIGIN;
  if(liveOrigin){
    await size(1366,850,false);await call("Page.navigate",{url:liveOrigin+"/admin/"});
    await until('location.origin==='+JSON.stringify(liveOrigin)+' && '+visible);
    await until('Boolean(navigator.serviceWorker.controller)');
    const realManifest=await call("Page.getAppManifest");assert.deepEqual(realManifest.errors,[]);
    const declared=JSON.parse(realManifest.data);assert.equal(declared.scope,"/admin/");assert.equal(declared.display,"standalone");
    const realInstall=await call("Page.getInstallabilityErrors");assert.deepEqual(realInstall.installabilityErrors,[]);
    assert.equal(await ev('navigator.serviceWorker.getRegistration("/").then(Boolean)'),false);
    assert(await ev('document.fonts.ready.then(()=>document.fonts.check("16px Vazirmatn"))'));
    console.log("Published domain confirmed in Chromium: installability, manifest, panel scope, font and service worker.");
  }
  assert.deepEqual(failures,[]);console.log("PASS: PWA install, offline/retry, scoped cache, mobile and desktop, legacy links, login, create/edit, save and logout.");
}finally{if(ws?.readyState===WebSocket.OPEN){try{await call("Browser.close",{},null);}catch{}ws.close();}if(browser.exitCode===null){await Promise.race([once(browser,"exit"),delay(1500)]);if(browser.exitCode===null)browser.kill();}server.closeAllConnections();server.close();}
