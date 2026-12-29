const CONFIG = {"projects":[{"projectId":"proj-expense-tracker","slug":"expense-tracker","productName":"Expense Tracker","launchEnabled":true,"defaultVersionId":"v2","versions":[{"id":"v1","label":"V1","defaultMode":"python","experiences":[{"mode":"python","targetId":"expense-v1","enabled":true}]},{"id":"v2","label":"V2","defaultMode":"python","experiences":[{"mode":"python","targetId":"expense-v2","enabled":true}]}]}],"targets":{"expense-v1":{"entry":"main.py","files":["main.py"],"storage":"ephemeral","sample":["1","Coffee","80000","Food","2","0"],"revision":"24db6e999824261df2ceab7d348aad6420890efabbdfb29015eeaaca764876c3","source":"https://github.com/arianosrati/expense-tracker/tree/7977d832488d740789d6ee18ca0b60e4ab3c835e/expense_tracker_v1","bundle":{"url":"/assets/immutable/expense-v1.187c4d3c77bafcbef4cf34c4.json","hash":"187c4d3c77bafcbef4cf34c463fce451c679f910a1ff900fcd097190413a13d4","size":4807,"sri":"sha384-a312uAsrwJvZ/kopDyiyCmeWgmRCc6NF+suxSpXXoXeV2WZkeMeOUafRIAs3YnS5"}},"expense-v2":{"entry":"main.py","files":["main.py","decorators.py","exceptions.py","models.py","reports.py","services.py","storage.py","validators.py"],"storage":"expense-list-1","sample":["1","Coffee","80000","Food","2026-12-01","2","0"],"revision":"e397a52e417ed4846e918211bc32c9b8528b3d033f404088bd3ffc7e4c2c65ec","source":"https://github.com/arianosrati/expense-tracker/tree/7977d832488d740789d6ee18ca0b60e4ab3c835e/expense_tracker_v2","bundle":{"url":"/assets/immutable/expense-v2.53b10c692bace2bf5e7ad233.json","hash":"53b10c692bace2bf5e7ad2338a55d4a8063f3ccc3dd217f74039faff0720d693","size":18040,"sri":"sha384-wBwjf4KKUdb5HxG9FnSmPe3R3L4k08x/54OCo7gGlc0dWU/Z8s74Wjg9joZquHd4"}}},"wasm":{"url":"/assets/immutable/python.dbfe48f30ca31fc34404cf91.wasm","hash":"dbfe48f30ca31fc34404cf915b67d91f5adf373df2fb91dd85978a835c7507b1","size":11059665,"sri":"sha384-Eq/7pomTK04NePq60fC7pgdYoSwloCVl+zAar+guZ5TQOA2kBkyHV+8R/5pRAkTk"},"lib":{"url":"/assets/immutable/stdlib.8d9279bf40319aa15d7e4396.bin","hash":"8d9279bf40319aa15d7e43966ea0691e52535bc048967ad9d658ab363b3fcc55","size":1824538,"sri":"sha384-U9E6CCJnctoWf8MhEU5DTjMFgUcKEv1zskaMExHweMzMxkpBw7Qcav+R9obKnG81"},"frame":"/sandbox/abf3d7db7edfe502e67e7a23/"};
const PYTHON_MODULE = {"url":"/assets/immutable/python-editor.ea2d7d5cd2b90bbade8b5f33.js","hash":"ea2d7d5cd2b90bbade8b5f33e3efc68463f8bb889abaee31cdb98970ac2bfce4","size":31671,"sri":"sha384-KIPa6/Le98Onbyw6p1vEqICv2uFaa6BYb3ZjD9RjRMwcwBu1V9Vu30objK1yJ3LR"};
/** Resolve only reviewed, visible settings. Used by static links and the client. */
export function resolveSelection(list, query) {
  if (typeof query!=='string' || query.length>1024) return {kind:'invalid'};
  const params = new URLSearchParams(query);
  const fields = ['project','version','mode'];
  const values = {};
  for (const [k,v] of params) {
    if (!fields.includes(k)) {
      if (/^(?:utm_[a-z]{1,20}|ref|gclid|fbclid)$/.test(k) && /^[a-zA-Z0-9 ._~-]{1,128}$/.test(v)) continue;
      return {kind:'invalid'};
    }
    if (Object.hasOwn(values,k) || v.length>64 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(v))
      return {kind:'invalid'};
    values[k]=v;
  }
  if (!Object.keys(values).length) return {kind:'selector'};
  const project = list.find(p=>p.slug===values.project);
  if (!project?.launchEnabled) return {kind:'invalid'};
  const version = project.versions.find(v=>v.id===(values.version ?? project.defaultVersionId));
  if (!version) return {kind:'invalid',project};
  const experience = version.experiences.find(x=>x.mode===(values.mode ?? version.defaultMode) && x.enabled);
  return experience ? {kind:'open',project,version,experience} : {kind:'invalid',project,version};
}

export function linkFor(path, selection) {
  if (selection?.kind !== 'open') return null;
  const {project,version,experience}=selection;
  return path+'?'+new URLSearchParams({project:project.slug,version:version.id,mode:experience.mode});
}

export function selectDefault(project, version, mode) {
  const params = new URLSearchParams({project:project.slug});
  if (version) params.set('version',version.id);
  if (mode) params.set('mode',mode);
  return resolveSelection([project],params.toString());
}

/** The registry is code, never data. Always release the previous adapter first. */
export function lifecycle(registry) {
  let active, generation=0;
  function dispose() {
    generation++;
    active?.dispose();
    active=null;
  }
  async function open(selection, context) {
    dispose();
    if (selection.kind!=='open') return false;
    const mode=selection.experience.mode;
    if (!Object.hasOwn(registry,mode)) return false;
    const current=generation;
    const adapter=await registry[mode](selection);
    if (generation!==current || !adapter.available(context)) return false;
    active=adapter;
    await adapter.open(selection, context);
    return generation===current;
  }
  return {open, reset:()=>active?.reset(),dispose};
}


/* This file is linked after the generated CONFIG and the pure resolver. */
const get=id=>document.getElementById(id);
const fa=document.documentElement.lang==='fa';
const t=(faText,enText)=>fa?faText:enText;
const prefix=fa?'/':'/en/';
const language=get('language');
const workspace=get('workspace'), selector=get('selector');
const selection=resolveSelection(CONFIG.projects,location.search);
let guarded=false;
const warn=t('با خروج، اجرای فعال متوقف می‌شود و کد یا دادهٔ ذخیره‌نشده از دست می‌رود. ادامه می‌دهید؟','Leaving will stop the program and discard any unsaved code or data. Continue?');
const before=e=>{e.preventDefault();e.returnValue=true;};
function guard(value) {
  guarded=value;
  if(value) window.addEventListener('beforeunload',before);
  else window.removeEventListener('beforeunload',before);
}
function visit(url) {
  if(guarded && !window.confirm(warn)) return false;
  guard(false);
  location.assign(url);
  return true;
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a[href]');
  if(!guarded || !link || event.defaultPrevented || event.button!==0 ||
     event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || link.target==='_blank' ||
     link.hasAttribute('download') || link.getAttribute('href').startsWith('#')) return;
  event.preventDefault();
  visit(link.href);
});
function problem(message,retry=false) {
  get('reason').textContent=message;
  get('problem').hidden=false;get('retry').hidden=!retry;
  get('opening').hidden=true;
  selector.hidden=false;workspace.hidden=true;
}
get('retry').addEventListener('click',()=>location.reload());

/* A module script with SRI populates the module map first. import() then
 * reads the same verified module. The registry has no editorial import URLs. */
async function editorModule() {
  const script=document.createElement('script');
  script.type='module';
  script.integrity=PYTHON_MODULE.sri;
  script.src=PYTHON_MODULE.url;
  script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('timeout')),25000);
    script.onload=()=>{clearTimeout(timer);resolve();};
    script.onerror=()=>{clearTimeout(timer);reject(Error('load'));};
    document.head.append(script);
  });
  return import(PYTHON_MODULE.url);
}
// Narrow the response's self-only policy before the editor loads, including
// on localhost and noncanonical previews. Resolve only build-pinned paths.
// This second policy can only add restrictions. Nothing comes from the query.
const resourcePath=/^\/assets\/immutable\/[a-z0-9-]+\.[a-f0-9]{24}\.(json|wasm|bin)$/;
function limitNetwork() {
  const policy=document.createElement('meta');
  policy.httpEquiv='Content-Security-Policy';
  policy.content="connect-src 'none'; frame-src 'none'";
  if(selection.kind==='open' && window.isSecureContext && /^https?:$/.test(location.protocol)) {
    const source=CONFIG.targets[selection.experience.targetId].bundle;
    const paths=[source,CONFIG.wasm,CONFIG.lib].map(asset=>asset.url);
    if(!paths.every(path=>resourcePath.test(path)) || !/^\/sandbox\/[a-f0-9]{24}\/$/.test(CONFIG.frame))
      throw Error('resource');
    policy.content='connect-src '+paths.map(path=>location.origin+path).join(' ')+
      '; frame-src '+location.origin+CONFIG.frame;
  }
  document.head.append(policy);
}

/* Integrity-checked loader in the trusted page. The only paths here come
 * from the generated build, never from a guest, search parameter or draft. */
async function verifiedBytes(asset,signal) {
  if(!resourcePath.test(asset.url))
    throw Error('resource');
  const response=await fetch(asset.url,{signal,credentials:'omit',mode:'same-origin',
    redirect:'error',referrerPolicy:'no-referrer',integrity:asset.sri});
  if(response.status!==200 || !response.body || response.redirected ||
     response.type!=='basic' || response.url!==location.origin+asset.url) throw Error('resource');
  const bytes=new Uint8Array(asset.size);
  const reader=response.body.getReader();
  let n=0;
  while(true) {
    const {value,done}=await reader.read();
    if(done) break;
    if(n+value.byteLength>bytes.length) {await reader.cancel(); throw Error('resource');}
    bytes.set(value,n); n+=value.byteLength;
  }
  if(n!==asset.size) throw Error('resource');
  const result=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(result,x=>x.toString(16).padStart(2,'0')).join('')!==asset.hash)
    throw Error('resource');
  return bytes.buffer;
}

// Both files are bound to a selection the resolver has accepted. The
// interpreter is never requested here. Import and fetch can run together.
async function python(choice) {
  if(!window.isSecureContext || !window.crypto?.subtle || typeof AbortController!=='function')
    return {available:()=>false};
  const target=CONFIG.targets[choice.experience.targetId];
  const pending=new AbortController();
  const cancel=()=>pending.abort();
  const timer=setTimeout(cancel,30000);
  window.addEventListener('pagehide',cancel,{once:true});
  try {
    const [adapter,bundle]=await Promise.all([
      editorModule(),verifiedBytes(target.bundle,pending.signal)
    ]);
    if(pending.signal.aborted) throw Error('aborted');
    return {...adapter,open(next,ctx) {
      if(next!==choice) throw Error('selection');
      return adapter.open(next,{...ctx,verifiedBytes,bundle});
    }};
  } finally {
    cancel();clearTimeout(timer);window.removeEventListener('pagehide',cancel);
  }
}
const adapters=lifecycle({python});
function options(id,choices,selected,change) {
  const el=get(id);
  for(const [key,name] of choices) el.add(new Option(name,key));
  el.value=selected;
  el.addEventListener('change',()=>{
    const choice=change(el.value);
    const next=linkFor(prefix+'playground/',choice) ||
      (id==='lab-project' && choice.project?.launchEnabled ? prefix+'playground/?project='+encodeURIComponent(choice.project.slug) : null);
    if(!next || !visit(next)) el.value=selected;
  });
}
async function initialize() {
  limitNetwork();
  const {project,version,experience}=selection;
  if(project) {
    for(const a of document.querySelectorAll('a.back')) a.href=prefix+'projects/'+project.slug+'/'+(version?'#version-'+version.id:'');
  }
  if(selection.kind==='selector') return;
  if(selection.kind!=='open') {
    problem(t('این انتخاب در دسترس نیست. از فهرست، یک نسخهٔ فعال را انتخاب کنید.','This selection is unavailable. Choose a listed version to continue.'));
    return;
  }
  selector.hidden=true;
  get('opening').hidden=false;
  language.href=linkFor(language.getAttribute('href'),selection);
  get('selected').textContent=project.productName;
  get('lab-project').parentElement.hidden=CONFIG.projects.length<2;
  options('lab-project',CONFIG.projects.map(p=>[p.slug,p.productName]),project.slug,
    slug=>resolveSelection(CONFIG.projects,'project='+encodeURIComponent(slug)));
  options('lab-version',project.versions.map(v=>[v.id,v.label]),version.id,
    id=>selectDefault(project,project.versions.find(v=>v.id===id)));
  const labels={python:t('آزمایش کد','Code Playground')};
  if(version.experiences.length>1) {
    get('lab-mode').parentElement.hidden=false;
    options('lab-mode',version.experiences.map(e=>[e.mode,labels[e.mode]]),experience.mode,
      mode=>selectDefault(project,version,mode));
  }
  const ok=await adapters.open(selection,{config:CONFIG,get,t,guard});
  if(!ok) {
    problem(t('مرورگر شما امکانات لازم برای اجرای ایمن پایتون را ندارد. راهنمای اجرای محلی را در صفحهٔ پروژه ببینید.','This browser cannot run Python safely here. Open the local instructions on the project page.'));
    return;
  }
  get('opening').hidden=true;workspace.hidden=false;
}
window.addEventListener('pagehide',e=>{
  if(e.persisted && !workspace.hidden) {
    if(!get('stop').disabled) get('stop').click();
    get('stdin').value='';
  } else adapters.dispose();
});
window.addEventListener('pageshow',e=>{
  if(e.persisted && !get('opening').hidden) location.reload();
});
initialize().catch(()=>{
  adapters.dispose();
  problem(t('فایل‌های ویرایشگر بارگیری یا تأیید نشدند. اتصال را بررسی کنید یا از راهنمای محلی استفاده کنید.','Editor files could not be loaded and verified. Check the connection or use the local instructions.'),true);
});
