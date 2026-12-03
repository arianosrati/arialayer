const el = id => document.getElementById(id);
let token = "", editing = null, creationKey = null;
const message = text => { el("status").textContent = text; };
function exitPanel() {
  token = ""; editing = null;
  el("list").replaceChildren();
  el("project").reset(); el("portrait").reset(); el("login").reset();
  for (const id of ["workspace","editor","logout"]) el(id).hidden = true;
  el("login").hidden = false;
}
async function request(path, method = "GET", data, creationKey) {
  const headers = {Authorization: "Bearer " + token};
  if (creationKey) headers["Idempotency-Key"] = creationKey;
  const r = await fetch(path, {method, body: data, headers, cache: "no-store"});
  if (r.status === 401) exitPanel();
  if (!r.ok) {
    const info = await r.json().catch(() => ({}));
    throw Error(typeof info.detail === "string" ? info.detail : "درخواست انجام نشد. ورودی‌ها و اتصال را بررسی کنید.");
  }
  return r.status === 204 ? null : r.json();
}
function handle(form, action) {
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    try { await action(new FormData(form)); } catch (e) { message(e.message); }
    finally {button.disabled = false;}
  };
}
function edit(p) {
  const form = el("project"); form.reset(); editing = p?.id ?? null;
  creationKey = p ? null : crypto.randomUUID();
  for (const name of ["title_fa","title_en","body_fa","body_en","stack","repo"])
    form.elements[name].value = p?.[name] || "";
  form.elements.published.checked = Boolean(p?.published);
  el("editorTitle").textContent = p ? "ویرایش پروژه" : "پروژه جدید";
  el("attachments").textContent = [p?.cover && "تصویر ذخیره شده است.",p?.archive && "فایل ZIP ذخیره شده است."].filter(Boolean).join(" ");
  el("editor").hidden = false; form.elements.title_fa.focus();
}
async function populate() {
  const items = await request("/api/admin/projects");
  const list = el("list"); list.replaceChildren();
  if (!items.length) list.textContent = "هنوز پروژه‌ای ثبت نکرده‌اید.";
  for (const p of items) {
    const row = document.createElement("div"); row.className = "row";
    const name = document.createElement("span");
    name.textContent = p.title_fa + " · " + (p.published ? "منتشرشده" : "پیش‌نویس");
    const editButton = document.createElement("button"); editButton.textContent = "ویرایش"; editButton.onclick = () => edit(p);
    const del = document.createElement("button"); del.className="secondary"; del.textContent="حذف";
    del.onclick = async () => {
      if (!confirm("پروژه «" + p.title_fa + "» و فایل‌های آن حذف شوند؟")) return;
      try { await request("/api/admin/projects/"+p.id,"DELETE"); if(editing===p.id) el("editor").hidden=true; await populate(); message("پروژه حذف شد."); }
      catch(e) {message(e.message);}
    };
    row.append(name,editButton,del); list.append(row);
  }
}
function refreshPortrait() {
  const image = el("preview"); image.onload = () => image.hidden=false;
  image.onerror = () => {image.hidden=true;};
  image.src="/api/portrait?t="+Date.now();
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
handle(el("login"),async data => {
  token = data.get("token"); await populate(); el("login").reset(); el("login").hidden=true;
  el("workspace").hidden=false; el("logout").hidden=false; message(""); refreshPortrait();
});
handle(el("project"),async data => {
  for(const name of ["cover","archive"]) if (!data.get(name)?.name) data.delete(name);
  if (data.get("archive")?.size > 10 * 1024 * 1024) throw Error("حجم ZIP باید حداکثر ۱۰ مگابایت باشد.");
  const id = editing, key = creationKey;
  await preparePhoto(data, "cover");
  await request("/api/admin/projects"+(id===null?"":"/"+id),id===null?"POST":"PUT",data,key);
  el("editor").hidden=true; await populate(); message("پروژه ذخیره شد.");
});
handle(el("portrait"),async data => {
  await preparePhoto(data, "image");
  await request("/api/admin/portrait","PUT",data); refreshPortrait(); el("portrait").reset(); message("عکس معرفی ذخیره شد.");
});
el("new").onclick=()=>edit(null);
el("cancel").onclick=()=>el("editor").hidden=true;
el("logout").onclick=()=>{exitPanel();message("");};

