/* Native, keyboard-navigable textarea. Highlighting is an optional,
 * non-interactive mirror. User text never enters an HTML parser. */
function paintPython(value,mirror,wrap) {
  const tokens=/(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|match|case)\b|\b(True|None|False|\d+(?:\.\d+)?)\b|\b(print|input|len|open|int|str|dict|list|range|float|bool|sum|tuple|set|isinstance|enumerate|super)\b/g;
  const colors=['comment','string','keyword','literal','builtin'];
  const nodes=document.createDocumentFragment();
  // A marker belongs to a logical line, not to the visual rows created
  // by soft wrapping. It never becomes part of the text or the clipboard.
  let line=0,end=0;
  function marker() {
    const n=document.createElement('span');
    n.className='line-index';n.dataset.line=String(++line);
    nodes.append(n);
  }
  function emit(text,tone) {
    const parts=wrap?text.split('\n'):[text];
    for(let i=0;i<parts.length;i++) {
      if(i) {nodes.append('\n');marker();}
      if(!parts[i]) continue;
      if(!tone) {nodes.append(parts[i]);continue;}
      const span=document.createElement('span');
      span.className='py-'+tone;span.textContent=parts[i];nodes.append(span);
    }
  }
  if(wrap) marker();
  for (const match of value.matchAll(tokens)) {
    if(match.index>end) emit(value.slice(end,match.index));
    emit(match[0],colors[match.slice(1).findIndex(s=>s!==undefined)]);
    end=match.index+match[0].length;
  }
  emit(value.slice(end));nodes.append('\n');
  mirror.replaceChildren(nodes);
}

function createEditor({get,t,on,notice,changed},target,reference) {
  const code=get('code'),select=get('files'),mirror=get('highlight'),numbers=get('numbers');
  const plain=get('plain'),frame=code.closest('.editor-frame');
  const wrap=get('wrap-code'),colors=matchMedia('(forced-colors: active)');
  const positions=new Map();
  let soft=true;
  let files={...reference},active=target.entry,painting=0,broken=false;
  for(const name of target.files) select.add(new Option(name,name));
  get('entry').textContent=t('شروع از ','Entry ')+target.entry;
  function align() {
    mirror.scrollTop=code.scrollTop; mirror.scrollLeft=code.scrollLeft;
    numbers.scrollTop=code.scrollTop;
  }
  function refresh() {
    cancelAnimationFrame(painting);
    const value=code.value;
    const count=value.split('\n').length;
    const simple=broken || plain.checked || colors.matches || value.length>32768 || count>1200;
    const wrapped=soft && !simple;
    frame.classList.remove('painted');
    if(!simple) {
      try {paintPython(value,mirror,wrapped); frame.classList.add('painted');}
      catch {broken=true;plain.checked=true;return refresh();}
    } else mirror.replaceChildren();
    wrap.disabled=simple;
    wrap.setAttribute('aria-pressed',String(wrapped));
    frame.classList.toggle('wrapped',wrapped);
    const mode=wrapped?'soft':'off';
    if(code.wrap!==mode) code.wrap=mode;
    numbers.textContent=wrapped || count>3500?'':Array.from({length:count},(_,i)=>i+1).join('\n')+'\n';
    align();
  }
  function show(name) {
    active=name; select.value=name; code.value=files[name];
    get('entry').hidden=name===target.entry;
    const [top,left,start,end]=positions.get(name)||[0,0,0,0];
    code.setSelectionRange(start,end);
    code.scrollTop=top; code.scrollLeft=left;
    refresh();
  }
  on(select,'change',()=>{
    positions.set(active,[code.scrollTop,code.scrollLeft,code.selectionStart,code.selectionEnd]);
    show(select.value);
  });
  on(plain,'change',refresh);
  on(wrap,'click',()=>{soft=!soft;refresh();});
  if(colors.addEventListener) on(colors,'change',refresh);
  on(code,'scroll',align);
  // Some engines reveal only the first line when entering by Tab.
  // Leave touch selection undisturbed and show the whole field if it fits.
  let tabbing=false;
  on(document,'keydown',event=>{tabbing=event.key==='Tab';});
  on(document,'pointerdown',()=>{tabbing=false;});
  on(code,'focus',()=>{
    if(!tabbing) return;
    tabbing=false;
    const rect=frame.getBoundingClientRect();
    if(rect.top<0 || rect.bottom>innerHeight)
      frame.scrollIntoView({block:rect.height>innerHeight?'start':'nearest'});
  });
  on(code,'input',()=>{
    files[active]=code.value;
    changed();
    cancelAnimationFrame(painting);
    painting=requestAnimationFrame(refresh);
  });
  on(code,'keydown',event=>{
    if(event.key==='Escape') {
      event.preventDefault();
      (get('run').hidden ? get('stop') : get('run').disabled ? get('reset-data') : get('run')).focus();
    }
  });
  on(get('copy'),'click',async()=>{
    try {
      await navigator.clipboard.writeText(code.value);
      notice(t('کد این فایل کپی شد.','File copied.'));
    } catch {
      code.focus(); code.select();
      notice(t('متن انتخاب شد. آن را با فرمان کپی دستگاهتان بردارید.','Text selected. Use your device’s Copy command.'));
    }
  });
  show(active);
  return {
    snapshot:()=>({...files}),
    load(values=reference) {positions.clear(); files={...values}; show(target.entry);},
    dispose(){cancelAnimationFrame(painting);}
  };
}

const utf8=new TextEncoder();
const textBytes = value => utf8.encode(value).byteLength;
const onlyKeys=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
export function validSources(files,names) {
  return onlyKeys(files,names) && names.every(k=>/^[a-z][a-z0-9_]{0,62}\.py$/.test(k) &&
    typeof files[k]==='string' && textBytes(files[k])<=65536) &&
    names.reduce((bytes,k)=>bytes+textBytes(files[k]),0)<=196608;
}
export function validData(raw) {
  if(typeof raw!=='string' || textBytes(raw)>65536) return false;
  try {
    const rows=JSON.parse(raw);
    if(!Array.isArray(rows) || rows.length>256) return false;
    const ids=new Set();
    for(const row of rows) {
      if(!onlyKeys(row,['id','title','amount','category','date'])) return false;
      if(![row.id,row.amount].every(n=>Number.isSafeInteger(n)&&n>0) || ids.has(row.id)) return false;
      ids.add(row.id);
      if(![row.title,row.category].every(v=>typeof v==='string' && v===v.trim() && v.length &&
        v.length<=160 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(v))) return false;
      if(typeof row.date!=='string' || !/^(?!0000)\d{4}-\d\d-\d\d$/.test(row.date) ||
          new Date(row.date+'T00:00:00Z').toISOString().slice(0,10)!==row.date) return false;
    }
    // Require the original JsonStorage encoding, also rejecting duplicate keys
    // and numeric values that JSON.parse would silently round.
    return JSON.stringify(rows,null,4)+'\n'===raw;
  } catch { return false; }
}

export function namespace(selection,target) {
  return ['arialayer','1',selection.project.projectId,selection.version.id,
    selection.experience.mode,target.revision].join(':');
}
export function sessionFor(selection,target) {
  const prefix=namespace(selection,target);
  const draftKey=prefix+':draft', dataKey=prefix+':demo';
  let saved=null, damaged=false, tab=null;
  const keep=target.storage==='expense-list-1';
  if(keep) {
    try {
      tab=window.sessionStorage;
      const data=tab.getItem(dataKey);
      if(data!==null) {
        if(validData(data)) saved=data;
        else damaged=true;
      }
    } catch { tab=null; }
  }
  return {
    keep, draftKey,
    get blocked(){return damaged;},
    get tab(){return !!tab;},
    get data(){return saved;},
    commit(value) {
      if(!keep) return value===null;
      if(value===null) return saved===null;
      if(damaged || !validData(value)) return false;
      if(tab) {
        try { tab.setItem(dataKey,value); }
        catch {
          // A full store may still contain the last valid checkpoint.
          if(saved!==null) return false;
          tab=null;
        }
      }
      saved=value;
      return true;
    },
    clear(){
      if(!keep) return;
      if(tab) tab.removeItem(dataKey);
      saved=null;
      damaged=false;
    },
    draft() {
      const raw=window.localStorage.getItem(draftKey);
      if(raw===null) return null;
      if(raw.length>1200000) throw Error('draft');
      const files=JSON.parse(raw);
      if(!validSources(files,target.files)) throw Error('draft');
      return files;
    },
    exists(){ return window.localStorage.getItem(draftKey)!==null; },
    save(files){
      if(!validSources(files,target.files)) throw Error('draft');
      window.localStorage.setItem(draftKey,JSON.stringify(files));
    },
    forget(){ window.localStorage.removeItem(draftKey); }
  };
}

// A stored ZIP with fixed ASCII names, never a traversal of the virtual FS.
export function codeZip(names,sources,license) {
  if(!validSources(sources,names)) throw Error('files');
  const chunks=[], central=[];
  let offset=0, size=0;
  function header(length,fields) {
    const data=new Uint8Array(length);
    const view=new DataView(data.buffer);
    for(const [pos,n,kind=2] of fields) {
      if(kind===4) view.setUint32(pos,n,true);
      else view.setUint16(pos,n,true);
    }
    return data;
  }
  for(const name of [...names,'LICENSE']) {
    const label=utf8.encode(name),data=utf8.encode(name==='LICENSE'?license:sources[name]);
    let crc=0xffffffff;
    for(const byte of data) {
      crc^=byte;
      for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    crc=(crc^0xffffffff)>>>0;
    const common=[[4,20],[12,33],[14,crc,4],[18,data.length,4],[22,data.length,4],[26,label.length]];
    chunks.push(header(30,[[0,0x04034b50,4],...common]),label,data);
    central.push(header(46,[[0,0x02014b50,4],[4,20],
      ...common.map(([i,...fields])=>[i+2,...fields]),[42,offset,4]]),label);
    size+=46+label.length;
    offset+=30+label.length+data.length;
  }
  const count=names.length+1;
  return new Blob([...chunks,...central,header(22,[[0,0x06054b50,4],[8,count],[10,count],
    [12,size,4],[16,offset,4]])],{type:'application/zip'});
}


function runProcess({verifiedBytes,config,target,sources,saved,show,output,finish,progress}) {
  const request=new AbortController();
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  const frame=document.createElement('iframe');
  frame.sandbox='allow-scripts';
  if('credentialless' in frame) frame.credentialless=true;
  frame.hidden=true;frame.title='CPython';frame.referrerPolicy='no-referrer';
  let phase='loading',port,control,timer,slow,handshake,ready=false,wasm,lib;
  let opened=0,remaining=10000,total=0,n=0,second=0,count=0;
  function close() {
    if(phase==='closed') return;
    phase='closed';
    clearTimeout(timer);clearTimeout(slow);clearTimeout(handshake);
    request.abort();
    window.removeEventListener('message',accept);
    if(control) {control.postMessage('end');control.close();}
    port?.close();
    frame.remove();
    wasm=lib=null;
  }
  function end(reason,next=null) {
    if(phase==='closed') return;
    close(); finish(reason,next);
  }
  function watch(ms,reason) {
    clearTimeout(timer);
    timer=setTimeout(()=>end(reason),ms);
  }
  function running() {
    phase='running'; opened=performance.now();
    watch(remaining,'timeout'); show('running');
  }
  function begin() {
    if(!ready || !wasm || !lib || phase!=='loading') return;
    phase='starting';
    port.postMessage({id,type:'run',entry:target.entry,storage:target.storage,
      sources,saved,wasm,lib},[wasm,lib]);
    wasm=lib=null;
  }
  function receive(event) {
    if(phase==='closed') return;
    const m=event.data;
    const now=performance.now();
    if(now-second>=1000) {second=now;count=0;}
    if(++count>220 || ++n>1205) return end('rate');
    if(event.ports.length!==0) return end('protocol');
    if(!ready && phase==='loading' && onlyKeys(m,['type','origin']) && m.type==='ready' && m.origin==='null') {
      clearTimeout(handshake);ready=true;begin();return;
    }
    if(!onlyKeys(m,['type','value','id']) || m.id!==id) return end('protocol');
    if(m.type==='error' && ['output','rate','data','fs-limit','runtime'].includes(m.value))
      return end(m.value);
    if(phase==='starting' && m.type==='running' && m.value===null) {
      clearTimeout(slow);running();return;
    }
    if(phase!=='running') return end('protocol');
    if(now-opened>=remaining) return end('timeout');
    if(m.type==='text' && typeof m.value==='string' && m.value.length<=8192) {
      if((total+=textBytes(m.value))>262144) return end('output');
      output(m.value);
    } else if(m.type==='prompt' && m.value===null) {
      remaining-=now-opened;
      phase='waiting';watch(180000,'idle');show('waiting');
    } else if(m.type==='failure' && m.value===null) end('failure');
    else if(m.type==='done' && (m.value===null || (typeof m.value==='string' && m.value.length<=65536))) end('done',m.value);
    else end('protocol');
  }
  function accept(event) {
    if(port || phase!=='loading' || event.source!==frame.contentWindow || event.origin!=='null' ||
        event.data!=='arialayer-channel-1' || event.ports.length!==2) return;
    window.removeEventListener('message',accept);
    [port,control]=event.ports;
    control.onmessage=e=>end(e.data==='failed'?'runtime':'protocol');
    port.onmessageerror=control.onmessageerror=()=>end('protocol');
    port.onmessage=receive;
  }
  window.addEventListener('message',accept);
  frame.onload=()=>{
    if(!ready && phase==='loading') handshake=setTimeout(()=>end('runtime'),10000);
  };
  frame.src=config.frame;
  document.body.append(frame);
  watch(120000,'network');
  slow=setTimeout(()=>show('slow'),4000);
  let completed=0;
  async function part(asset) {
    const bytes=await verifiedBytes(asset,request.signal);
    if(phase!=='closed') progress?.(++completed);
    return bytes;
  }
  Promise.all([part(config.wasm),part(config.lib)])
    .then(values=>{
      if(phase==='closed') return;
      [wasm,lib]=values;begin();
    }).catch(()=>end('network'));
  return {
    answer(value) {
      if(phase!=='waiting' || !(value===null || (typeof value==='string' &&
          !/[\n\r\0]/.test(value) && textBytes(value)<=4096))) return false;
      if((total+=textBytes((value??'')+'\n'))>262144) {end('output');return false;}
      running();
      port.postMessage({id,type:'answer',value});return true;
    },
    stop:()=>end('stopped'), dispose:close
  };
}

let release=null;
export function available() {
  return window.isSecureContext && !!window.crypto?.subtle && typeof WebAssembly==='object' &&
    typeof Worker==='function' && typeof MessageChannel==='function' && typeof DecompressionStream==='function' &&
    typeof TextDecoder==='function' && typeof Object.hasOwn==='function' && typeof BigInt==='function' &&
    'sandbox' in HTMLIFrameElement.prototype && 'stream' in Blob.prototype;
}
export function dispose() { release?.dispose(); release=null; }
export function reset() { release?.reset(); }

export async function open(selection,context) {
  dispose();
  const controller=new AbortController();
  const signal=controller.signal;
  const {config,t,get,guard,bundle,verifiedBytes}=context;
  const target=config.targets[selection.experience.targetId];
  const abort=()=>controller.abort();
  release={dispose:abort};
  const reference=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bundle));
  if(!onlyKeys(reference,['sources','license']) || !validSources(reference.sources,target.files) ||
     typeof reference.license!=='string') throw Error('bundle');
  const on=(node,kind,fn)=>node.addEventListener(kind,fn,{signal});
  const notice=message=>{if(!signal.aborted) get('notice').textContent=message;};
  let session=sessionFor(selection,target);
  const run=get('run'),stop=get('stop'),prompt=get('prompt'),input=get('stdin');
  const terminal=get('terminal'),output=get('output'),grid=document.querySelector('.lab-grid');
  // Match a sample only against an unmodified verified bundle. Never infer
  // a reply from program output, replace a typed answer or submit for the user.
  const fill=get('fill-example');
  // Explain only the known Expense Tracker walkthroughs. Another adapter,
  // version or reviewed sample still gets the generic one-reply-at-a-time UI.
  const key=selection.experience.targetId;
  const expense=['expense-v1','expense-v2'].includes(key);
  const dated=key==='expense-v2';
  const example=expense?[
    ['1',t('ثبت هزینهٔ تازه','Add an expense')],
    ['Coffee',t('عنوان هزینه','Expense title')],
    ['80000',t('مبلغ هزینه','Amount')],
    ['Food',t('دستهٔ هزینه','Category')],
    ...(dated?[['2026-12-01',t('تاریخ هزینه','Date')]]:[]),
    ['2',t('دیدن فهرست هزینه‌ها','List expenses')],
    ['0',t('خروج از برنامه','Exit the program')]
  ]:[];
  const explainExample=example.length===target.sample.length &&
    example.every(([value],i)=>value===target.sample[i]);
  let sampleIndex=-1;
  function showExample() {
    const value=target.sample[sampleIndex];
    const hint=get('example-hint');
    fill.hidden=!waiting || !value;
    fill.disabled=input.value!=='';
    get('suggestion').textContent=fill.hidden?'':value;
    hint.hidden=fill.hidden || !explainExample;
    hint.textContent=hint.hidden?'':example[sampleIndex][1];
    get('example-row').hidden=fill.hidden;
  }
  on(input,'input',showExample);
  on(fill,'click',()=>{
    if(!waiting || input.value || !target.sample[sampleIndex]) return;
    input.value=target.sample[sampleIndex];
    input.focus();
    showExample();
  });
  const statuses={
    ready:t('آماده','Ready'),loading:t('بارگیری پایتون…','Loading Python…'),
    slow:t('بارگیری ادامه دارد…','Still loading…'),running:t('در حال اجرا','Running'),
    waiting:t('منتظر پاسخ','Waiting for input'),stopped:t('متوقف شد','Stopped'),
    done:t('اجرا تمام شد','Finished'),failure:t('خطای پایتون','Python error'),
    failed:t('اجرا ناموفق بود','Run failed')
  };
  const faults={
    slow:t('بارگیری نخستین اجرا کمی زمان می‌برد. می‌توانید آن را متوقف کنید.','The first download may take a little while. You can stop it.'),
    failure:t('پیام پایتون را در ترمینال بخوانید، کد را اصلاح و دوباره اجرا کنید.','Check the Python message in the terminal, edit the code and run it again.'),
    network:t('بارگیری یا تأیید فایل‌ها انجام نشد. اتصال را بررسی کنید و دوباره «اجرا» را بزنید.','Could not load and verify the runtime. Check the connection and choose Run to retry.'),
    data:t('دادهٔ تازه قابل ذخیره نبود. آخرین دادهٔ معتبر تغییر نکرد.','Could not save this dataset. The last valid session is unchanged.'),
    damaged:t('دادهٔ قبلی خواندنی نیست. برای شروع دوباره، «بازنشانی داده‌ها» را انتخاب کنید.','Saved data is unreadable. Use Reset Data to start again.'),
    runtime:t('پایتون در این مرورگر اجرا نشد. دوباره امتحان کنید یا به راهنمای اجرای محلی پروژه برگردید.','Python could not run here. Retry or use the local instructions on the project page.'),
    protocol:t('ارتباط با محیط اجرا قطع شد. دوباره اجرا کنید.','Runner disconnected. Choose Run to retry.'),
    output:t('حجم خروجی از ۲۵۶ کیبی‌بایت گذشت. خروجی را کوتاه‌تر کنید.','Output exceeded 256 KiB. Print less and retry.'),
    rate:t('تعداد پیام‌های برنامه از حد مجاز گذشت.','The program sent too many messages.'),
    'fs-limit':t('فضای مجازی پر شد. حجم فایل‌های برنامه را کمتر کنید.','Virtual file limit reached. Reduce file sizes.'),
    timeout:t('۱۰ ثانیهٔ اجرای فعال تمام شد. حلقه‌ها را بررسی کنید.','10 seconds of active time elapsed. Check any loops.'),
    idle:t('سه دقیقه برای دریافت پاسخ گذشت. برنامه را دوباره اجرا کنید.','Input timed out after 3 minutes. Run again.'),
    files:t('هر فایل تا ۶۴ و کل کد تا ۱۹۲ کیبی‌بایت مجاز است.','Use up to 64 KiB per file and 192 KiB in total.'),
    input:t('هر پاسخ باید یک خط و حداکثر ۴۰۹۶ بایت باشد.','Enter one line of up to 4096 bytes.')
  };
  let process=null,edited=false,basis=reference.sources,waiting=false,takeFocus=false;
  const hasTemporaryData=()=>session.keep && !session.tab && session.data!==null && session.data!=='[]\n';
  const changed=()=>{
    const files=editor.snapshot();
    edited=target.files.some(f=>basis[f]!==files[f]);
    guard(edited || !!process || hasTemporaryData());
    get('editor-pane').classList.toggle('dirty',edited);
    get('edited').hidden=!edited;
  };
  const editor=createEditor({get,t,on,notice,changed},target,reference.sources);
  function privacy() {
    get('tab-help').hidden=!session.tab;
    get('privacy').textContent=t('پایتون در مرورگرتان اجرا می‌شود. ','Python runs in your browser. ')+(!session.keep?
      t('هر اجرا با فهرست خالی شروع می‌شود.','Each run starts with an empty list.'):
      session.tab?t('با خروج عادی، دادهٔ معتبر تا بستن برگه یا بازنشانی می‌ماند.','Valid data survives a normal exit in this tab until reset or tab closure.'):
      t('ذخیره در برگه در دسترس نیست. پس از خروج عادی، دادهٔ معتبر فقط تا بارگذاری دوباره در حافظه می‌ماند.','Tab storage is unavailable. Valid data survives a normal exit in memory until reload.'));
  }
  function revealQuestion() {
    // The newly visible input row can shrink the terminal. Scroll after
    // that layout, not only when the last text chunk arrived.
    terminal.scrollTop=terminal.scrollHeight;
  }
  function view(name) {
    grid.dataset.view=name;
    if(name==='terminal' && waiting) revealQuestion();
    for(const id of ['editor','terminal']) get('show-'+id).setAttribute('aria-pressed',String(name===id));
  }
  function clearDisplay() {output.replaceChildren(); get('terminal-hint').hidden=true;}
  function append(text) {
    output.append(document.createTextNode(text));
    terminal.scrollTop=terminal.scrollHeight;
  }
  function show(state) {
    waiting=state==='waiting';
    get('runtime-progress').hidden=state!=='loading' && state!=='slow';
    if(state==='loading') get('load-meter').removeAttribute('value');
    const active=!!process || state==='loading';
    get('status').textContent=statuses[state]||statuses.failed;
    get('status').dataset.state=state;
    get('fault').textContent=faults[state]||'';
    get('fault').hidden=!faults[state];
    run.disabled=active||session.blocked;stop.disabled=!active;
    run.hidden=active;stop.hidden=!active;
    for(const id of ['reset-code','reset-data','restore']) get(id).disabled=active;
    get('code').readOnly=active;
    prompt.hidden=!waiting;showExample();
    guard(edited||active||hasTemporaryData());
    if(waiting) {
      get('prompt-label').textContent=output.lastChild?.textContent.split('\n').at(-1).slice(-100)||'';
      revealQuestion();
      if(takeFocus || [stop,run,input,get('send'),get('eof')].includes(document.activeElement)) {
        view('terminal');input.focus({preventScroll:true});
        prompt.scrollIntoView({block:'nearest'});
      }
      takeFocus=false;
    }
  }
  function finish(state,next) {
    process=null;
    if(state==='done' && !session.commit(next)) state='data';
    privacy();
    const refocus=prompt.contains(document.activeElement)||document.activeElement===stop ||
      (takeFocus && document.activeElement===document.body);
    show(state);input.value='';takeFocus=false;
    if(refocus) run.focus({preventScroll:true});
  }
  function runCode() {
    if(process || session.blocked) return;
    const sources=editor.snapshot();
    if(!validSources(sources,target.files)) {show('files');return;}
    sampleIndex=target.files.every(name=>sources[name]===reference.sources[name])?0:-1;
    notice('');clearDisplay();view('terminal');takeFocus=true;
    show('loading');stop.focus({preventScroll:true});
    try {
      process=runProcess({verifiedBytes,config,target,sources,saved:session.data,show,output:append,finish,
        progress:n=>{get('load-meter').value=n;}});
    } catch {finish('runtime');}
  }
  function answer(value) {
    if(!waiting || !process) return;
    takeFocus=true;
    if(!process.answer(value)) {
      if(!process) return;
      get('fault').textContent=faults.input; get('fault').hidden=false;return;
    }
    sampleIndex=sampleIndex>=0 && value===target.sample[sampleIndex]?sampleIndex+1:-1;
    append((value??'')+'\n');
    input.value='';
  }
  const dirtyPrompt=()=>!edited || confirm(t('تغییرات ذخیره‌نشده کنار گذاشته شود؟','Discard unsaved edits?'));
  function resetCode() {
    if(process || !dirtyPrompt()) return;
    basis=reference.sources;
    editor.load();changed();show(session.blocked?'damaged':'ready');view('editor');
    notice(t('کد اصلی این نسخه بازیابی شد.','Original code restored.'));
  }
  function checkDraft() {
    let present=false;
    try {present=session.exists();} catch {}
    get('restore').hidden=get('remove').hidden=!present;
  }
  // A second tab may have replaced the copy we used as our save point.
  // Never apply external text or run it. Restore the unsaved-changes guard
  // if the current buffer is now the only copy of the user's code.
  function syncDraft() {
    checkDraft();
    if(basis===reference.sources) return;
    let current=null;
    try { current=session.draft(); } catch {}
    if(current && target.files.every(name=>current[name]===basis[name])) return;
    basis=reference.sources;
    changed();
    if(edited) notice(t('پیش‌نویس ذخیره‌شده تغییر کرد. کد این برگه هنوز در ویرایشگر است.',
      'The saved draft changed. Your code is still in this tab.'));
  }
  on(window,'storage',event=>{
    if(event.key===session.draftKey || event.key===null) syncDraft();
  });
  const draftError=()=>notice(t('ذخیرهٔ محلی در دسترس نیست یا پیش‌نویس معتبر نیست. می‌توانید کد را دانلود کنید.','Local storage is unavailable or the draft is invalid. You can download your code.'));
  on(run,'click',runCode);
  on(stop,'click',()=>process?.stop());
  on(document,'focusin',event=>{
    if(process && ![stop,input,get('send'),get('eof')].includes(event.target)) takeFocus=false;
  });
  // A virtual keyboard can reduce the visual viewport after focus without
  // changing layout. Never reposition the page on an ordinary scroll or zoom.
  if(window.visualViewport) on(visualViewport,'resize',()=>{
    if(!waiting || document.activeElement!==input || visualViewport.scale!==1) return;
    const rect=input.getBoundingClientRect();
    const top=visualViewport.offsetTop+8, bottom=top+visualViewport.height-16;
    if(rect.bottom>bottom) window.scrollBy(0,rect.bottom-bottom);
    else if(rect.top<top) window.scrollBy(0,rect.top-top);
  });
  if(typeof ResizeObserver==='function') {
    const observer=new ResizeObserver(()=>{
      if(waiting && document.activeElement===input) revealQuestion();
    });
    observer.observe(terminal);
    signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  }
  on(get('clear'),'click',clearDisplay);
  on(get('send'),'click',()=>answer(input.value));
  on(get('eof'),'click',()=>answer(null));
  on(input,'keydown',event=>{
    if(event.key==='Enter' && !event.isComposing && !event.repeat) {event.preventDefault();answer(input.value);}
  });
  on(get('show-editor'),'click',()=>{view('editor');takeFocus=false;});
  on(get('show-terminal'),'click',()=>view('terminal'));
  on(get('reset-code'),'click',resetCode);
  get('reset-data').hidden=!session.keep;
  on(get('reset-data'),'click',()=>{
    if(!session.keep || process || !confirm(t('داده‌های آزمایشی همین نسخه در این برگه پاک شود؟','Clear demo data for this version in this tab?'))) return;
    try {
      session.clear();show('ready');privacy();
      notice(t('اجرای بعد با فهرست خالی شروع می‌شود.','The next run will start empty.'));
    } catch {notice(t('داده‌ها پاک نشد. دسترسی به حافظهٔ برگه را بررسی کنید.','Data was not cleared. Check tab storage permissions.'));}
  });
  on(get('save'),'click',()=>{
    try {
      if(session.exists() && !confirm(t('پیش‌نویس قبلی روی این دستگاه جایگزین شود؟','Replace the saved draft on this device?'))) return;
      const snapshot=editor.snapshot();
      session.save(snapshot);basis=snapshot;changed();checkDraft();
      notice(t('فقط فایل‌های کد روی این دستگاه ذخیره شد.','Only code files were saved on this device.'));
    } catch {draftError();}
  });
  on(get('restore'),'click',()=>{
    if(process || !dirtyPrompt()) return;
    try {
      const draft=session.draft();
      if(!draft) throw Error('missing');
      basis=draft;editor.load(draft);changed();view('editor');
      notice(t('پیش‌نویس باز شد. اجرای آن با شماست.','Draft opened. Choose Run when ready.'));
    } catch {draftError();checkDraft();}
  });
  on(get('remove'),'click',()=>{
    if(!confirm(t('پیش‌نویس ذخیره‌شدهٔ همین نسخه حذف شود؟','Delete the saved draft for this version?'))) return;
    try {
      session.forget();basis=reference.sources;changed();checkDraft();
      notice(t('پیش‌نویس حذف شد. کد داخل ویرایشگر باقی است.','Draft deleted. The editor is unchanged.'));
      get('save').focus();
    } catch {draftError();}
  });
  on(get('download'),'click',()=>{
    const files=editor.snapshot();
    if(!validSources(files,target.files)) {notice(faults.files);return;}
    const url=URL.createObjectURL(codeZip(target.files,files,reference.license));
    const a=document.createElement('a');
    a.href=url;
    a.download=selection.project.slug+'-'+selection.version.id+'.zip';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
  get('source').href=target.source;
  get('sample').textContent=target.sample.join(' → ');
  // A page restored from the back-forward cache may have an older
  // in-memory checkpoint than another view in this tab.
  on(window,'pageshow',event=>{
    if(!event.persisted || process) return;
    if(session.tab) session=sessionFor(selection,target);
    syncDraft();privacy();changed();
    if(session.blocked) show('damaged');
    else if(get('status').dataset.state==='damaged') show('ready');
  });
  privacy();checkDraft();show(session.blocked?'damaged':'ready');
  release={
    reset:resetCode,
    dispose(){
      process?.dispose();editor.dispose();abort();guard(false);
    }
  };
}
