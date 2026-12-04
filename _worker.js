const MiB = 1024 * 1024;
// The largest upload contributes 20 half-MiB parts. Each base64 row stays under D1's row limit.
const PART_SIZE = MiB / 2;
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};
const fields = {title_fa: 160, body_fa: 12000, title_en: 160, body_en: 12000, stack: 300, repo: 1500};
const schema = [
  `CREATE TABLE IF NOT EXISTS portfolio_projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, creation_key TEXT NOT NULL UNIQUE,
    title_fa TEXT NOT NULL, body_fa TEXT NOT NULL, title_en TEXT NOT NULL, body_en TEXT NOT NULL,
    stack TEXT NOT NULL, repo TEXT NOT NULL, published INTEGER NOT NULL CHECK (published IN (0, 1))
  )`,
  `CREATE TABLE IF NOT EXISTS portfolio_media (
    project_id INTEGER NOT NULL REFERENCES portfolio_projects(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, part INTEGER NOT NULL, mime TEXT NOT NULL, payload TEXT NOT NULL,
    PRIMARY KEY (project_id, kind, part)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS portfolio_portrait (
    part INTEGER PRIMARY KEY, mime TEXT NOT NULL, payload TEXT NOT NULL
  )`,
];
const initialized = new WeakSet();

class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
  }
}
function missing() { return new HttpError(404, "یافت نشد."); }
function json(value, status = 200) { return Response.json(value, {status, headers}); }

async function database(env) {
  const db = env.DB;
  if (!db) throw new HttpError(503, "اتصال پایگاه دادهٔ پنل در Cloudflare تنظیم نشده است.");
  if (!initialized.has(db)) {
    const table = await db.prepare("SELECT name FROM sqlite_master WHERE name = 'portfolio_projects'").first();
    if (!table) await db.batch(schema.map(sql => db.prepare(sql)));
    initialized.add(db);
  }
  return db;
}

const cookieName = "__Host-aria_admin";
const sessionSeconds = 8 * 60 * 60;
const authInitialized = new WeakSet();
const encoder = new TextEncoder();

async function authDatabase(env) {
  const db = await database(env);
  if (!authInitialized.has(db)) {
    const table = await db.prepare("SELECT name FROM sqlite_master WHERE name='panel_sessions'").first();
    if (!table) await db.batch([
      "CREATE TABLE IF NOT EXISTS panel_sessions (digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) WITHOUT ROWID",
      "CREATE TABLE IF NOT EXISTS panel_login_limits (client TEXT PRIMARY KEY, attempts INTEGER NOT NULL, resets_at INTEGER NOT NULL) WITHOUT ROWID",
      "CREATE INDEX IF NOT EXISTS panel_limit_expiry ON panel_login_limits(resets_at)",
      "CREATE INDEX IF NOT EXISTS panel_session_expiry ON panel_sessions(expires_at)",
    ].map(sql => db.prepare(sql)));
    authInitialized.add(db);
  }
  return db;
}

function normalizeMobile(value) {
  if (typeof value !== "string" || value.length > 40) return "";
  const digits = value.trim().replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0))
    .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\s()-]/g, "");
  const local = digits.replace(/^(?:\+98|0098)/, "0");
  return /^09\d{9}$/.test(local) ? local : "";
}

async function digest(text) {
  return encode(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}

async function sessionDigest(request, env) {
  const cookie = (request.headers.get("Cookie") || "").split(/;\s*/)
    .find(part => part.startsWith(cookieName + "="));
  const token = cookie?.slice(cookieName.length + 1);
  if (!env.PANEL_LOGIN || !token || !/^[\w-]{43}$/.test(token)) return null;
  return digest("session\0" + env.PANEL_LOGIN + "\0" + token);
}

async function authenticated(request, env) {
  const key = await sessionDigest(request, env);
  if (!key) return false;
  const db = await authDatabase(env);
  return Boolean(await db.prepare("SELECT 1 FROM panel_sessions WHERE digest=? AND expires_at>unixepoch()")
    .bind(key).first());
}

function cookieResponse(token, maxAge) {
  const out = new Headers(headers);
  out.set("Set-Cookie", cookieName + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge);
  return new Response(null, {status: 204, headers: out});
}

async function login(request, env) {
  // The salt and verifier live in the encrypted production binding. Both fields enter the KDF.
  const binding = /^v1\.([A-Za-z0-9+/]{22}==)\.([A-Za-z0-9+/]{43}=)$/.exec(env.PANEL_LOGIN || "");
  if (!binding) throw new HttpError(503, "ورود به پنل هنوز در Cloudflare تنظیم نشده است.");
  const form = await readForm(request, 2048);
  const mobile = normalizeMobile(form.get("mobile")), password = form.get("password");
  const db = await authDatabase(env);
  const client = await digest("limit\0" + binding[1] + "\0" + (request.headers.get("CF-Connecting-IP") || "unknown"));
  const slot = await db.prepare(`INSERT INTO panel_login_limits(client, attempts, resets_at) VALUES (?,1,unixepoch()+900)
    ON CONFLICT(client) DO UPDATE SET
      attempts=CASE WHEN resets_at<=unixepoch() THEN 1 ELSE attempts+1 END,
      resets_at=CASE WHEN resets_at<=unixepoch() THEN excluded.resets_at ELSE resets_at END
    WHERE resets_at<=unixepoch() OR attempts<8 RETURNING attempts`).bind(client).first();
  if (!slot) throw new HttpError(429, "تعداد تلاش‌های ورود زیاد است. تا ۱۵ دقیقهٔ دیگر دوباره تلاش کنید.");
  const denied = new HttpError(401, "شماره موبایل یا رمز عبور درست نیست.");
  if (!mobile || typeof password !== "string" || !password.length || password.length > 256) throw denied;
  const key = await crypto.subtle.importKey("raw", encoder.encode(["arialayer-admin-v1", mobile, password].join("\0")),
    "PBKDF2", false, ["deriveBits"]);
  const actual = new Uint8Array(await crypto.subtle.deriveBits(
    {name: "PBKDF2", hash: "SHA-256", iterations: 100000, salt: decode(binding[1])}, key, 256));
  const expected = decode(binding[2]);
  let different = 0;
  for (let i = 0; i < expected.length; i++) different |= expected[i] ^ actual[i];
  if (different) throw denied;
  const token = encode(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const id = await digest("session\0" + env.PANEL_LOGIN + "\0" + token);
  const previous = await sessionDigest(request, env);
  await db.batch([
    db.prepare("DELETE FROM panel_login_limits WHERE client=? OR resets_at<=unixepoch()").bind(client),
    db.prepare("DELETE FROM panel_sessions WHERE digest=? OR expires_at<=unixepoch()").bind(previous),
    db.prepare("INSERT INTO panel_sessions(digest, expires_at) VALUES (?,unixepoch()+?)").bind(id, sessionSeconds),
  ]);
  return cookieResponse(token, sessionSeconds);
}

async function logout(request, env) {
  const id = await sessionDigest(request, env);
  if (id) await (await authDatabase(env)).prepare("DELETE FROM panel_sessions WHERE digest=?").bind(id).run();
  return cookieResponse("", 0);
}

async function readForm(request, limit = 16 * MiB) {
  const type = request.headers.get("Content-Type") || "";
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type) || !request.body) {
    throw new HttpError(415, "فرم یا فایل معتبر ارسال کنید.");
  }
  const tooLarge = new HttpError(413, "حجم درخواست بیش از حد مجاز است.");
  if (Number(request.headers.get("Content-Length")) > limit) throw tooLarge;
  let received = 0;
  const bounded = request.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > limit) throw tooLarge;
      controller.enqueue(chunk);
    },
  }));
  try {
    return await new Response(bounded, {headers: {"Content-Type": type}}).formData();
  } catch {
    if (received > limit) throw tooLarge;
    throw new HttpError(400, "فرم ارسالی خوانده نشد.");
  }
}

function projectFields(form) {
  const data = {};
  for (const [name, max] of Object.entries(fields)) {
    const value = form.get(name) ?? "";
    if (typeof value !== "string" || value.length > max * 2 || [...value].length > max) {
      throw new HttpError(422, "طول یا قالب یکی از فیلدها درست نیست.");
    }
    data[name] = value.trim();
  }
  if (!data.title_fa || !data.body_fa) throw new HttpError(422, "عنوان و شرح فارسی لازم است.");
  if (data.repo) {
    let url;
    try { url = new URL(data.repo); } catch { /* Report a form validation error below. */ }
    if (url?.protocol !== "https:" || !url.hostname || !/^https:\/\//i.test(data.repo) || /[\s\\]/.test(data.repo)) {
      throw new HttpError(422, "نشانی مخزن باید یک لینک کامل HTTPS باشد.");
    }
  }
  const published = String(form.get("published") ?? "false").toLowerCase();
  if (!["true", "1", "on", "yes", "false", "0", "off", "no", ""].includes(published)) {
    throw new HttpError(422, "مقدار انتشار درست نیست.");
  }
  data.published = Number(["true", "1", "on", "yes"].includes(published));
  return data;
}

function imageType(bytes) {
  const size = bytes.length;
  const view = new DataView(bytes.buffer, bytes.byteOffset, size);
  const tag = pos => view.getUint32(pos);
  const valid = (w, h) => w > 0 && h > 0 && w * h <= 16_000_000;
  if (size >= 45 && tag(0) === 0x89504e47 && tag(4) === 0x0d0a1a0a &&
      tag(8) === 13 && tag(12) === 0x49484452 && tag(size - 8) === 0x49454e44 &&
      valid(tag(16), tag(20))) {
    for (let p = 8; p + 12 <= size;) {
      const length = tag(p);
      if (p + 12 + length > size) break;
      if (tag(p + 4) === 0x49444154 && length) return "image/png";
      p += 12 + length;
    }
  }
  if (size >= 30 && tag(0) === 0x52494646 && tag(8) === 0x57454250 && view.getUint32(4, true) + 8 === size) {
    const u24 = p => bytes[p] + (bytes[p + 1] << 8) + (bytes[p + 2] << 16);
    for (let p = 12; p + 8 <= size;) {
      const length = view.getUint32(p + 4, true);
      const body = p + 8;
      if (body + length > size) break;
      const type = tag(p);
      if (type === 0x56503858 && length >= 10 && !valid(u24(body + 4) + 1, u24(body + 7) + 1)) break;
      if (type === 0x56503820 && length >= 10 && u24(body + 3) === 0x2a019d &&
          valid(view.getUint16(body + 6, true) & 16383, view.getUint16(body + 8, true) & 16383)) return "image/webp";
      if (type === 0x5650384c && length >= 5 && bytes[body] === 0x2f) {
        const dims = view.getUint32(body + 1, true);
        if (valid((dims & 16383) + 1, ((dims >>> 14) & 16383) + 1)) return "image/webp";
      }
      if (type === 0x414e4d46 && length >= 24 && valid(u24(body + 6) + 1, u24(body + 9) + 1)) return "image/webp";
      p = body + length + (length & 1);
    }
  }
  if (size >= 12 && view.getUint16(0) === 0xffd8 && view.getUint16(size - 2) === 0xffd9) {
    let dimensions = false;
    for (let p = 2; p + 4 < size && bytes[p] === 0xff;) {
      while (p < size && bytes[p] === 0xff) p++;
      const marker = bytes[p++];
      if (p + 2 > size) break;
      const length = view.getUint16(p);
      if (length < 2 || p + length > size) break;
      if (marker === 0xda) return dimensions ? "image/jpeg" : null;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
        dimensions = valid(view.getUint16(p + 3), view.getUint16(p + 5));
      }
      p += length;
    }
  }
  return null;
}

function isZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u32 = pos => view.getUint32(pos, true);
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) {
    if (u32(p) !== 0x06054b50 || p + 22 + view.getUint16(p + 20, true) !== bytes.length) continue;
    const count = view.getUint16(p + 10, true);
    const start = u32(p + 16), size = u32(p + 12);
    if (!count) return size === 0 && start === 0;
    if (count === 0xffff && p >= 20 && u32(p - 20) === 0x07064b50) return true;
    return size >= 46 && start + size <= p && u32(start) === 0x02014b50;
  }
  return false;
}

async function readFile(file, kind) {
  if (file == null || (typeof file !== "string" && !file.name && !file.size)) return null;
  if (typeof file === "string" || !file.size) throw new HttpError(422, "فایل معتبر انتخاب کنید.");
  if (file.size > (kind === "archive" ? 10 : 5) * MiB) throw new HttpError(413, "حجم فایل بیش از حد مجاز است.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (kind === "archive") {
    if (!isZip(bytes)) throw new HttpError(422, "فایل پروژه باید ZIP باشد.");
    return {mime: "application/zip", bytes};
  }
  const mime = imageType(bytes);
  if (!mime) throw new HttpError(422, "یک تصویر سالم JPG، PNG یا WebP تا ۱۶ مگاپیکسل انتخاب کنید.");
  return {mime, bytes};
}

function encode(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  let binary = "";
  for (let p = 0; p < bytes.length; p += 16384) binary += String.fromCharCode(...bytes.subarray(p, p + 16384));
  return btoa(binary);
}
function decode(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  const binary = atob(text), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function* parts(file) {
  for (let p = 0; p < file.bytes.length; p += PART_SIZE) {
    yield [p / PART_SIZE, file.mime, encode(file.bytes.subarray(p, p + PART_SIZE))];
  }
}

async function listProjects(db, admin) {
  const sql = `SELECT p.id, title_fa, body_fa, title_en, body_en, stack, repo, published,
    EXISTS(SELECT 1 FROM portfolio_media WHERE project_id=p.id AND kind='cover' AND part=0) AS cover,
    EXISTS(SELECT 1 FROM portfolio_media WHERE project_id=p.id AND kind='archive' AND part=0) AS archive
    FROM portfolio_projects p ${admin ? "" : "WHERE published=1"} ORDER BY p.id DESC`;
  const {results} = await db.prepare(sql).all();
  return json(results.map(row => ({...row, published: !!row.published, cover: !!row.cover, archive: !!row.archive})));
}

async function saveProject(db, request, id) {
  const create = id === null;
  const key = request.headers.get("Idempotency-Key") ?? crypto.randomUUID();
  if (create && !/^[\w-]{16,80}$/.test(key)) throw new HttpError(422, "شناسهٔ درخواست معتبر نیست.");
  const findCreated = () => db.prepare("SELECT id FROM portfolio_projects WHERE creation_key=?").bind(key).first();
  if (create) {
    const existing = await findCreated();
    if (existing) return json(existing);
  }
  const form = await readForm(request), data = projectFields(form);
  const columns = Object.keys(data), values = Object.values(data);
  const record = create
    ? db.prepare(`INSERT INTO portfolio_projects (creation_key, ${columns.join(",")}) VALUES (?,${columns.map(() => "?").join(",")}) RETURNING id`).bind(key, ...values)
    : db.prepare(`UPDATE portfolio_projects SET ${columns.map(name => name + "=?").join(",")} WHERE id=? RETURNING id`).bind(...values, id);
  const statements = [record];
  for (const kind of ["cover", "archive"]) {
    const file = await readFile(form.get(kind), kind);
    if (!file) continue;
    if (!create) statements.push(db.prepare("DELETE FROM portfolio_media WHERE project_id=? AND kind=?").bind(id, kind));
    const write = db.prepare(`INSERT INTO portfolio_media (project_id, kind, part, mime, payload)
      SELECT id, ?, ?, ?, ? FROM portfolio_projects WHERE ${create ? "creation_key" : "id"}=?`);
    for (const part of parts(file)) statements.push(write.bind(kind, ...part, create ? key : id));
  }
  let result;
  try { [result] = await db.batch(statements); }
  catch (error) {
    if (create && /UNIQUE constraint failed: portfolio_projects\.creation_key/.test(String(error))) {
      const existing = await findCreated();
      if (existing) return json(existing);
    }
    throw error;
  }
  if (!result.results.length) throw missing();
  return json({id: result.results[0].id});
}

async function savePortrait(db, request) {
  const form = await readForm(request);
  const file = await readFile(form.get("image"), "portrait");
  if (!file) throw new HttpError(422, "تصویر را انتخاب کنید.");
  const insert = db.prepare("INSERT INTO portfolio_portrait (part, mime, payload) VALUES (?, ?, ?)");
  await db.batch([db.prepare("DELETE FROM portfolio_portrait"), ...Array.from(parts(file), part => insert.bind(...part))]);
  return json({saved: true});
}

async function media(db, id, kind, headOnly) {
  const source = kind === "portrait" ? "FROM portfolio_portrait WHERE 1=1" :
    "FROM portfolio_media m JOIN portfolio_projects p ON p.id=m.project_id WHERE p.id=? AND p.published=1 AND m.kind=?";
  let stmt = db.prepare(`SELECT ${headOnly ? "mime" : "mime, payload"} ${source} ${headOnly ? "AND part=0" : "ORDER BY part"}`);
  if (kind !== "portrait") stmt = stmt.bind(id, kind);
  const {results} = await stmt.all();
  if (!results.length) {
    if (kind === "portrait") return new Response(null, {status: 204, headers});
    throw missing();
  }
  const out = new Headers(headers);
  out.set("Content-Type", results[0].mime);
  if (kind === "archive") out.set("Content-Disposition", `attachment; filename="project-${id}.zip"`);
  const body = headOnly ? null : new Blob(results.map(row => decode(row.payload)));
  return new Response(body, {headers: out});
}

async function api(request, env, path) {
  const method = request.method, read = method === "GET" || method === "HEAD";
  const admin = path.startsWith("/api/admin/");
  if (!read && (admin || path.startsWith("/api/auth/"))) {
    const origin = request.headers.get("Origin");
    const sameOrigin = origin === new URL(request.url).origin ||
      (!origin && request.headers.get("Sec-Fetch-Site") === "same-origin");
    if (!sameOrigin) throw new HttpError(403, "این درخواست باید از خود پنل ارسال شود.");
  }
  if (path === "/api/auth/login" && method === "POST") return login(request, env);
  if (path === "/api/auth/logout" && method === "POST") return logout(request, env);
  if (path === "/api/auth/session" && read) return json({authenticated: await authenticated(request, env)});
  if (admin && !await authenticated(request, env)) throw new HttpError(401, "برای دسترسی به پنل وارد شوید.");
  if (path === "/api/projects" || path === "/api/admin/projects") {
    if (read) return listProjects(await database(env), admin);
    if (admin && method === "POST") return saveProject(await database(env), request, null);
  } else if (path === "/api/portrait" && read) {
    return media(await database(env), null, "portrait", method === "HEAD");
  } else if (path === "/api/admin/portrait" && method === "PUT") {
    return savePortrait(await database(env), request);
  } else {
    const project = /^\/api\/admin\/projects\/([1-9]\d*)$/.exec(path);
    if (project && Number.isSafeInteger(Number(project[1]))) {
      const id = Number(project[1]), db = await database(env);
      if (method === "PUT") return saveProject(db, request, id);
      if (method === "DELETE") {
        const row = await db.prepare("DELETE FROM portfolio_projects WHERE id=? RETURNING id").bind(id).first();
        if (!row) throw missing();
        return new Response(null, {status: 204, headers});
      }
    } else {
      const file = /^\/api\/projects\/([1-9]\d*)\/(cover|archive)$/.exec(path);
      if (!file || !Number.isSafeInteger(Number(file[1]))) throw missing();
      if (read) return media(await database(env), Number(file[1]), file[2], method === "HEAD");
    }
  }
  throw new HttpError(405, "روش درخواست برای این مسیر مجاز نیست.");
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, "");
    if (!path.startsWith("/api/")) return env.ASSETS.fetch(request);
    let response;
    try {
      response = await api(request, env, path);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error("Portfolio API", error.name, String(error.message).slice(0, 170));
      response = json({detail: error instanceof HttpError ? error.message : "ذخیره یا خواندن اطلاعات انجام نشد."},
                      error instanceof HttpError ? error.status : 500);
    }
    return request.method === "HEAD" ? new Response(null, {status: response.status, headers: response.headers}) : response;
  },
};
