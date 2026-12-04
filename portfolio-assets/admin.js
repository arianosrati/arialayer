const el = id => document.getElementById(id);
let editing = null, creationKey = null;
let session = new AbortController();
const message = text => { el(el("workspace").hidden ? "loginStatus" : "status").textContent = text; };
function reportError(error) {
  if (error.name !== "AbortError") message(error.message);
}
for (const input of document.querySelectorAll('.file-picker input[type="file"]')) {
  const label = input.parentElement.querySelector(".file-name");
  const emptyLabel = label.textContent;
  input.addEventListener("change", () => { label.textContent = input.files[0]?.name || emptyLabel; });
  input.form.addEventListener("reset", () => { label.textContent = emptyLabel; });
}
function showPassword(show) {
  el("password").type = show ? "text" : "password";
  el("reveal").textContent = show ? "پنهان" : "نمایش";
  el("reveal").setAttribute("aria-pressed", String(show));
}
el("reveal").onclick = () => showPassword(el("password").type === "password");

function exitPanel(focus = true) {
  session.abort();
  session = new AbortController();
  editing = null; creationKey = null;
  el("list").replaceChildren();
  for (const id of ["totalCount","liveCount","draftCount"]) el(id).textContent = "۰";
  for (const id of ["attachments","loginStatus","status"]) el(id).textContent = "";
  el("preview").removeAttribute("src");
  el("project").reset(); el("portrait").reset(); el("login").reset();
  showPassword(false);
  for (const id of ["workspace","editor","logout"]) el(id).hidden = true;
  el("access").hidden = false;
  if (focus) el("mobile").focus();
}
async function request(path, method = "GET", data, creationKey) {
  const headers = {};
  if (creationKey) headers["Idempotency-Key"] = creationKey;
  const signal = session.signal;
  let r;
  try {
    r = await fetch(path, {method, body: data, headers, credentials: "same-origin", cache: "no-store", signal});
  } catch (error) {
    if (signal.aborted) throw error;
    throw Error("ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کن و دوباره تلاش کن.");
  }
  if (!r.ok) {
    const info = await r.json().catch(() => ({}));
    if (signal.aborted) throw new DOMException("Session ended", "AbortError");
    if (r.status === 401 && path.startsWith("/api/admin/")) exitPanel();
    throw Error(typeof info.detail === "string" ? info.detail : "درخواست انجام نشد. ورودی‌ها و اتصال را بررسی کنید.");
  }
  const result = r.status === 204 ? null : await r.json();
  if (signal.aborted) throw new DOMException("Session ended", "AbortError");
  return result;
}
function handle(form, action) {
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    try { await action(new FormData(form)); } catch (e) { reportError(e); }
    finally {button.disabled = false;}
  };
}
function edit(p) {
  const form = el("project"); form.reset(); editing = p?.id ?? null;
  creationKey = p ? null : crypto.randomUUID();
  for (const name of ["title_fa","title_en","body_fa","body_en","stack","repo"])
    form.elements[name].value = p?.[name] || "";
  form.elements.published.checked = Boolean(p?.published);
  form.querySelector("details").open = Boolean(p?.title_en || p?.body_en);
  el("editorTitle").textContent = p ? "ویرایش پروژه" : "پروژهٔ جدید";
  el("attachments").textContent = [p?.cover && "تصویر ذخیره شده است.",p?.archive && "فایل ZIP ذخیره شده است."].filter(Boolean).join(" ");
  el("editor").hidden = false; form.elements.title_fa.focus();
}
async function populate() {
  const items = await request("/api/admin/projects");
  const list = el("list");
  list.replaceChildren();
  const live = items.filter(item => item.published).length;
  const digits = new Intl.NumberFormat("fa");
  el("totalCount").textContent = digits.format(items.length);
  el("liveCount").textContent = digits.format(live);
  el("draftCount").textContent = digits.format(items.length - live);
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "هنوز پروژه‌ای ثبت نشده است.";
    list.append(empty);
  }
  for (const p of items) {
    const row = document.createElement("div"); row.className = "row";
    const info = document.createElement("div"); info.className = "row-info";
    const name = document.createElement("span"); name.className = "row-title"; name.dir = "auto";
    name.textContent = p.title_fa;
    const publication = document.createElement("span");
    publication.className = p.published ? "publication live" : "publication";
    publication.textContent = p.published ? "منتشرشده" : "پیش‌نویس";
    info.append(name, publication);
    const actions = document.createElement("div"); actions.className = "row-actions";
    const editButton = document.createElement("button");
    editButton.type = "button"; editButton.className = "row-action"; editButton.textContent = "ویرایش";
    editButton.setAttribute("aria-label", "ویرایش " + p.title_fa);
    editButton.onclick = () => edit(p);
    const del = document.createElement("button");
    del.type = "button"; del.className = "row-action remove"; del.textContent = "حذف";
    del.setAttribute("aria-label", "حذف " + p.title_fa);
    del.onclick = async () => {
      if (!confirm("پروژه «" + p.title_fa + "» و فایل‌های آن حذف شوند؟")) return;
      try { await request("/api/admin/projects/"+p.id,"DELETE"); if(editing===p.id) el("editor").hidden=true; await populate(); message("پروژه حذف شد."); }
      catch(e) {reportError(e);}
    };
    actions.append(editButton, del);
    row.append(info, actions); list.append(row);
  }
}
function refreshPortrait() {
  el("preview").src = "/api/portrait?t=" + Date.now();
}
el("preview").onerror = () => {
  const preview = el("preview");
  if (!el("workspace").hidden && preview.getAttribute("src")?.startsWith("/api/portrait")) preview.src = "/assets/aria-480.jpg";
};
function selectView(id, focus = true) {
  for (const button of document.querySelectorAll("[data-view]")) {
    const active = button.dataset.view === id;
    el(button.dataset.view).hidden = !active;
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (id === "portraitPage" && !el("preview").hasAttribute("src")) refreshPortrait();
  if (focus) el(id === "portraitPage" ? "portraitTitle" : "workspaceTitle").focus();
}
for (const button of document.querySelectorAll("[data-view]")) {
  button.onclick = () => { message(""); selectView(button.dataset.view); };
}
async function preparePhoto(data, name) {
  const file = data.get(name);
  if (!file?.name) return;
  if (file.size > 5 * 1024 * 1024) throw Error("حجم تصویر باید حداکثر ۵ مگابایت باشد.");
  const magic = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = String.fromCharCode(...magic);
  const supported = signature.startsWith("\xff\xd8\xff") || signature.startsWith("\x89PNG\r\n\x1a\n") ||
    (signature.startsWith("RIFF") && signature.slice(8) === "WEBP");
  if (!supported) throw Error("یک تصویر JPG، PNG یا WebP انتخاب کنید.");
  let photo;
  try { photo = await createImageBitmap(file, {imageOrientation: "from-image"}); }
  catch { throw Error("تصویر خوانده نشد. یک فایل سالم انتخاب کنید."); }
  try {
    if (photo.width * photo.height > 16_000_000) throw Error("تصویر باید حداکثر ۱۶ مگاپیکسل باشد.");
    const scale = Math.min(1, 1600 / Math.max(photo.width, photo.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(photo.width * scale));
    canvas.height = Math.max(1, Math.round(photo.height * scale));
    const ctx = canvas.getContext("2d", {alpha: false});
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!jpeg) throw Error("ذخیرهٔ تصویر انجام نشد.");
    data.set(name, jpeg, "photo.jpg");
  } finally { photo.close(); }
}
async function enterPanel(focus) {
  await populate();
  showPassword(false);
  el("login").reset(); el("access").hidden = true;
  el("loginStatus").textContent = "";
  el("workspace").hidden = false; el("logout").hidden = false;
  message(""); selectView("projectsPage", focus);
}
handle(el("login"),async data => {
  session.abort(); session = new AbortController();
  message("");
  await request("/api/auth/login", "POST", new URLSearchParams(data));
  el("password").value = "";
  await enterPanel(true);
});
handle(el("project"),async data => {
  const signal = session.signal;
  for(const name of ["cover","archive"]) if (!data.get(name)?.name) data.delete(name);
  if (data.get("archive")?.size > 10 * 1024 * 1024) throw Error("حجم ZIP باید حداکثر ۱۰ مگابایت باشد.");
  const id = editing, key = creationKey;
  await preparePhoto(data, "cover");
  if (signal.aborted) return;
  await request("/api/admin/projects"+(id===null?"":"/"+id),id===null?"POST":"PUT",data,key);
  el("editor").hidden=true; await populate(); message("پروژه ذخیره شد.");
});
handle(el("portrait"),async data => {
  const signal = session.signal;
  await preparePhoto(data, "image");
  if (signal.aborted) return;
  await request("/api/admin/portrait","PUT",data); refreshPortrait(); el("portrait").reset(); message("عکس معرفی ذخیره شد.");
});
el("new").onclick=()=>edit(null);
el("cancel").onclick=()=>{el("editor").hidden=true; el("new").focus();};
const tabs = typeof BroadcastChannel === "function" ? new BroadcastChannel("arialayer-admin") : null;
if (tabs) tabs.onmessage = event => { if (event.data === "logout") exitPanel(false); };
el("logout").onclick = async () => {
  const button = el("logout");
  button.disabled = true;
  try {
    await request("/api/auth/logout", "POST");
    exitPanel(); tabs?.postMessage("logout");
  } catch (error) { reportError(error); }
  finally { button.disabled = false; }
};
async function restoreSession() {
  try {
    const state = await request("/api/auth/session");
    if (state.authenticated) await enterPanel(false);
    else if (!el("workspace").hidden) exitPanel(false);
  } catch (error) { reportError(error); }
}
window.addEventListener("pageshow", event => { if (event.persisted) { exitPanel(false); restoreSession(); } });
restoreSession();

