// Cloudflare Worker: renders the site from the content in D1, takes order requests
// (saved to D1, sent to Telegram and by email) and serves the admin API.
// Static files (styles, scripts, images, the admin page) are served from /public.

import defaults from "./content.default.json";
import { renderPage, renderPrivacy, renderSitemap, renderRobots } from "./render.js";
import { notifyLead } from "./notify.js";
import { handleTelegram, setupWebhook } from "./bot.js";

const SESSION_COOKIE = "nisso_admin";
const SESSION_TTL = 60 * 60 * 24 * 14; // 14 days
const MAX_CONTENT = 512 * 1024;
const HISTORY_KEEP = 30;

const UPLOAD_TYPES = {
  "image/webp": { ext: "webp", max: 10 },
  "image/jpeg": { ext: "jpg", max: 10 },
  "image/png": { ext: "png", max: 10 },
  "image/avif": { ext: "avif", max: 10 },
  "video/mp4": { ext: "mp4", max: 20 },
}; // max in MB (KV holds up to 25 MB per file); no SVG: it can carry scripts

// ---------- helpers ----------

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

const html = (body, headers = {}) =>
  new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      ...headers,
    },
  });

const enc = new TextEncoder();
const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

// compares two strings in constant time (via their hashes)
async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0 && a.length === b.length;
}

async function sha(text) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(text))).slice(0, 22);
}

const clientIp = (req) => req.headers.get("cf-connecting-ip") || "local";

const getCookie = (req, name) => {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
};

// fills in fields that are missing from the stored content (e.g. added in a later version)
function withDefaults(def, val) {
  if (Array.isArray(def)) return Array.isArray(val) ? val : def;
  if (def && typeof def === "object") {
    const out = {};
    const v = val && typeof val === "object" && !Array.isArray(val) ? val : {};
    for (const k of Object.keys(def)) out[k] = withDefaults(def[k], v[k]);
    for (const k of Object.keys(v)) if (!(k in def)) out[k] = v[k];
    return out;
  }
  return val === undefined || val === null ? def : val;
}

async function loadContent(env) {
  try {
    const row = await env.DB.prepare("SELECT data, updated_at FROM content WHERE id = 1").first();
    if (row) return { content: withDefaults(defaults, JSON.parse(row.data)), updated: row.updated_at };
  } catch (e) {
    console.error("content: falling back to defaults", e);
  }
  return { content: defaults, updated: null };
}

// simple sliding-window limit stored in D1
async function tooMany(env, key, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare("DELETE FROM attempts WHERE ts < ?").bind(now - 86400).run();
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND ts > ?").bind(key, now - windowSec).first();
    if ((row?.n || 0) >= limit) return true;
    await env.DB.prepare("INSERT INTO attempts (key, ts) VALUES (?, ?)").bind(key, now).run();
  } catch (e) {
    console.error("rate limit", e);
  }
  return false;
}

// ---------- session ----------

async function makeSession(env) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  return `${exp}.${await hmac(env.SESSION_SECRET, `admin.${exp}`)}`;
}

async function isAdmin(req, env) {
  if (!env.SESSION_SECRET || !env.ADMIN_PASSWORD) return false;
  const v = getCookie(req, SESSION_COOKIE);
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await hmac(env.SESSION_SECRET, `admin.${exp}`));
}

const sessionCookie = (value, maxAge) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// ---------- lead form ----------

const clean = (v, max = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

function validateLead(b) {
  const lead = {
    name: clean(b.name, 120),
    telegram: clean(b.telegram, 120),
    email: clean(b.email, 200),
    program: clean(b.program, 300),
    price: clean(b.price, 60),
    stream: clean(b.stream, 120),
  };
  if (lead.name.length < 2) return { error: "Вкажіть ім’я" };
  const tg = lead.telegram.replace(/^(https?:\/\/)?(t\.me|telegram\.me)\//i, "");
  if (!/^@?[A-Za-z0-9_]{4,32}$/.test(tg) && !/^\+?[\d\s()-]{9,20}$/.test(lead.telegram)) return { error: "Перевірте Telegram" };
  if (/^@?[A-Za-z0-9_]{4,32}$/.test(tg)) lead.telegram = "@" + tg.replace(/^@/, "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lead.email)) return { error: "Перевірте email" };
  return { lead };
}

async function handleLead(req, env, ctx) {
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "Некоректні дані" }, 400);
  }
  // bots fill the hidden field: pretend all is well
  if (body.company) return json({ ok: true });

  const { lead, error } = validateLead(body);
  if (error) return json({ ok: false, error }, 422);

  const ipHash = await sha(clientIp(req) + (env.SESSION_SECRET || ""));
  if (await tooMany(env, `lead:${ipHash}`, 5, 600)) return json({ ok: false, error: "Забагато заявок, спробуйте пізніше" }, 429);

  const created = new Date().toISOString();
  let id = null;
  try {
    const r = await env.DB.prepare(
      "INSERT INTO leads (created_at, name, telegram, email, program, price, stream, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(created, lead.name, lead.telegram, lead.email, lead.program, lead.price, lead.stream, ipHash, clean(req.headers.get("user-agent"), 300))
      .run();
    id = r.meta?.last_row_id ?? null;
  } catch (e) {
    console.error("lead: save failed", e);
  }

  // notifications: if the lead could not be saved, they are the only copy — wait for them
  const send = notifyLead(env, { ...lead, id, created }).then(async (status) => {
    if (id) await env.DB.prepare("UPDATE leads SET notified = ? WHERE id = ?").bind(JSON.stringify(status), id).run().catch(() => {});
    return status;
  });
  if (id) {
    ctx.waitUntil(send);
    return json({ ok: true });
  }
  const status = await send;
  return status.telegram === "ok" || status.email === "ok"
    ? json({ ok: true })
    : json({ ok: false, error: "Не вдалося надіслати заявку" }, 502);
}

// ---------- admin API ----------

async function adminApi(req, env, url) {
  const path = url.pathname.replace(/^\/api\/admin/, "");
  const method = req.method;

  if (path === "/login" && method === "POST") {
    if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ ok: false, error: "Адмінку не налаштовано: немає ADMIN_PASSWORD / SESSION_SECRET" }, 500);
    const ip = await sha(clientIp(req));
    if (await tooMany(env, `login:${ip}`, 8, 900)) return json({ ok: false, error: "Забагато спроб. Зачекайте 15 хвилин." }, 429);
    const { password = "" } = await req.json().catch(() => ({}));
    if (!(await safeEqual(String(password), env.ADMIN_PASSWORD))) {
      await new Promise((r) => setTimeout(r, 600));
      return json({ ok: false, error: "Невірний пароль" }, 401);
    }
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(await makeSession(env), SESSION_TTL) });
  }
  if (path === "/logout" && method === "POST") return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });

  if (!(await isAdmin(req, env))) return json({ ok: false, error: "Потрібно увійти" }, 401);

  // state-changing calls must come from the admin page itself
  if (method !== "GET") {
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) return json({ ok: false, error: "Заборонено" }, 403);
  }

  if (path === "/me") {
    return json({
      ok: true,
      telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
      email: !!(env.MAIL_TO && (env.RESEND_API_KEY || env.EMAIL)),
      media: !!env.MEDIA,
    });
  }

  if (path === "/content" && method === "GET") {
    const { content, updated } = await loadContent(env);
    return json({ ok: true, content, updated, defaults });
  }

  if (path === "/content" && method === "PUT") {
    const text = await req.text();
    if (text.length > MAX_CONTENT) return json({ ok: false, error: "Забагато даних" }, 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ ok: false, error: "Некоректні дані" }, 400);
    }
    const content = withDefaults(defaults, body.content);
    // make sure it renders before it goes live
    try {
      renderPage(content);
    } catch (e) {
      return json({ ok: false, error: "Помилка у даних: " + e.message }, 422);
    }
    const prev = await env.DB.prepare("SELECT data, updated_at FROM content WHERE id = 1").first();
    if (body.updated !== undefined && prev && body.updated !== prev.updated_at)
      return json({ ok: false, error: "Контент змінили в іншій вкладці. Оновіть сторінку." }, 409);
    const now = new Date().toISOString();
    const data = JSON.stringify(content);
    const batch = [
      env.DB.prepare("INSERT INTO content (id, data, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(data, now),
    ];
    if (prev) batch.push(env.DB.prepare("INSERT INTO content_history (data, saved_at) VALUES (?, ?)").bind(prev.data, prev.updated_at));
    batch.push(env.DB.prepare("DELETE FROM content_history WHERE id NOT IN (SELECT id FROM content_history ORDER BY id DESC LIMIT ?)").bind(HISTORY_KEEP));
    await env.DB.batch(batch);
    return json({ ok: true, updated: now });
  }

  // unsaved content, opened from the admin in a new tab
  if (path === "/preview" && method === "POST") {
    const form = await req.formData();
    let content;
    try {
      content = withDefaults(defaults, JSON.parse(String(form.get("content") || "{}")));
    } catch {
      return new Response("Некоректні дані", { status: 400 });
    }
    const page = renderPage(content).replace("<head>", '<head>\n  <base href="/" />\n  <meta name="robots" content="noindex" />');
    return html(page, { "cache-control": "no-store", "x-frame-options": "DENY" });
  }

  if (path === "/history" && method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, saved_at FROM content_history ORDER BY id DESC LIMIT ?").bind(HISTORY_KEEP).all();
    return json({ ok: true, items: results });
  }

  if (path === "/history/restore" && method === "POST") {
    const { id } = await req.json().catch(() => ({}));
    const row = await env.DB.prepare("SELECT data FROM content_history WHERE id = ?").bind(Number(id)).first();
    if (!row) return json({ ok: false, error: "Версію не знайдено" }, 404);
    return json({ ok: true, content: withDefaults(defaults, JSON.parse(row.data)) });
  }

  if (path === "/leads" && method === "GET") {
    const status = url.searchParams.get("status");
    const q = status ? "SELECT * FROM leads WHERE status = ? ORDER BY id DESC LIMIT 500" : "SELECT * FROM leads ORDER BY id DESC LIMIT 500";
    const stmt = env.DB.prepare(q);
    const { results } = await (status ? stmt.bind(status) : stmt).all();
    const counts = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM leads GROUP BY status").all();
    return json({ ok: true, items: results.map(({ ip_hash, ...x }) => x), counts: Object.fromEntries(counts.results.map((r) => [r.status, r.n])) });
  }

  if (path === "/leads" && method === "PATCH") {
    const { id, status } = await req.json().catch(() => ({}));
    if (!["new", "done"].includes(status)) return json({ ok: false, error: "Некоректний статус" }, 400);
    await env.DB.prepare("UPDATE leads SET status = ? WHERE id = ?").bind(status, Number(id)).run();
    return json({ ok: true });
  }

  if (path === "/leads" && method === "DELETE") {
    const id = Number(url.searchParams.get("id"));
    await env.DB.prepare("DELETE FROM leads WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }

  if (path === "/leads.csv" && method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, created_at, name, telegram, email, program, price, stream, status FROM leads ORDER BY id DESC").all();
    const cell = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // keeps spreadsheet apps from running it as a formula
      return `"${s.replace(/"/g, '""')}"`;
    };
    const head = ["№", "Дата", "Ім’я", "Telegram", "Email", "Програма", "Ціна", "Потік", "Статус"];
    const rows = [head, ...results.map((r) => [r.id, r.created_at, r.name, r.telegram.startsWith("@") ? `https://t.me/${r.telegram.slice(1)}` : r.telegram, r.email, r.program, r.price, r.stream, r.status === "done" ? "оброблено" : "нова"])];
    return new Response("﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="nisso-leads.csv"', "cache-control": "no-store" },
    });
  }

  if (path === "/upload" && method === "POST") {
    if (!env.MEDIA) return json({ ok: false, error: "Сховище файлів не підключене" }, 500);
    const type = (req.headers.get("content-type") || "").split(";")[0].trim();
    const rule = UPLOAD_TYPES[type];
    if (!rule) return json({ ok: false, error: "Формат не підтримується (webp, jpg, png, avif, mp4)" }, 415);
    const size = Number(req.headers.get("content-length") || 0);
    if (size > rule.max * 1024 * 1024) return json({ ok: false, error: `Файл завеликий (до ${rule.max} МБ)` }, 413);
    const key = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 12)}.${rule.ext}`;
    const body = await req.arrayBuffer();
    if (!body.byteLength) return json({ ok: false, error: "Порожній файл" }, 400);
    if (body.byteLength > rule.max * 1024 * 1024) return json({ ok: false, error: `Файл завеликий (до ${rule.max} МБ)` }, 413);
    await env.MEDIA.put(key, body, { metadata: { type } });
    return json({ ok: true, url: `/media/${key}` });
  }

  if (path === "/test-notify" && method === "POST") {
    // also (re)connects the bot to this site, e.g. after a new token
    if (!isTempHost(url)) await setupWebhook(env, url.origin);
    const status = await notifyLead(env, {
      id: 0, created: new Date().toISOString(), name: "Тестова заявка", telegram: "@test", email: "test@example.com", program: "Перевірка сповіщень", price: "",
    });
    return json({ ok: true, status });
  }

  return json({ ok: false, error: "Не знайдено" }, 404);
}

// ---------- uploaded media from KV (with range requests, so videos can seek) ----------

async function media(req, env, url) {
  if (!env.MEDIA) return new Response("Not found", { status: 404 });
  const key = decodeURIComponent(url.pathname.slice("/media/".length));
  if (!key || key.includes("..")) return new Response("Not found", { status: 404 });
  const { value, metadata } = await env.MEDIA.getWithMetadata(key, { type: "arrayBuffer", cacheTtl: 86400 });
  if (!value) return new Response("Not found", { status: 404 });
  const size = value.byteLength;
  const headers = new Headers({
    "content-type": metadata?.type || "application/octet-stream",
    "cache-control": "public, max-age=31536000, immutable", // every upload gets a new name
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    etag: `"${key}"`,
  });
  if (req.headers.get("if-none-match") === `"${key}"`) return new Response(null, { status: 304, headers });
  const m = (req.headers.get("range") || "").match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    let end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(end - start + 1));
    return new Response(req.method === "HEAD" ? null : value.slice(start, end + 1), { status: 206, headers });
  }
  headers.set("content-length", String(size));
  return new Response(req.method === "HEAD" ? null : value, { headers });
}

// ---------- versioned static files ----------

// every deploy gets its own id: links to styles, scripts and assets carry it, so the
// browser can keep those files for a year and still picks up new ones after a deploy
const version = (env) => String(env.CF_VERSION_METADATA?.id || "dev").slice(0, 8);
const stamp = (page, env) =>
  page.replace(/((?:src|href|srcset|poster|data-[\w-]+)=")(assets\/(?!fonts\/)[^"?#\s]+|styles\.css|main\.js)(?=")/g, `$1$2?v=${version(env)}`);

// ---------- router ----------

// the temporary *.workers.dev address must not get indexed (it would duplicate the real domain)
const isTempHost = (url) => url.hostname.endsWith(".workers.dev");
const noindex = (res) => {
  const r = new Response(res.body, res);
  r.headers.set("x-robots-tag", "noindex, nofollow");
  return r;
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // one address for search engines: https, and www goes to the bare domain
    // (`wrangler dev` reports the real domain over http, so LOCAL_DEV in .dev.vars turns this off)
    if (url.hostname.startsWith("www.") || (url.protocol === "http:" && !env.LOCAL_DEV)) {
      url.hostname = url.hostname.replace(/^www\./, "");
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    const res = await route(req, env, ctx, url);
    return isTempHost(url) ? noindex(res) : res;
  },
};

async function route(req, env, ctx, url) {
  {
    const p = url.pathname;

    try {
      if (p.startsWith("/api/admin/")) return await adminApi(req, env, url);
      if (p === "/api/telegram") return await handleTelegram(req, env);
      if (p === "/api/lead") return req.method === "POST" ? await handleLead(req, env, ctx) : json({ ok: false }, 405);
      if (p.startsWith("/media/")) return await media(req, env, url);

      if (req.method === "GET" || req.method === "HEAD") {
        if (p === "/" || p === "/index.html") {
          const { content, updated } = await loadContent(env);
          // a new deploy changes the page too, not only a content save
          const etag = `W/"${await sha((updated || "default") + version(env))}"`;
          if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
          return html(stamp(renderPage(content), env), { etag });
        }
        if (p === "/privacy" || p === "/privacy/") return html(stamp(renderPrivacy((await loadContent(env)).content), env));
        if (p === "/sitemap.xml") {
          const { content, updated } = await loadContent(env);
          return new Response(renderSitemap(content, updated), { headers: { "content-type": "application/xml; charset=utf-8" } });
        }
        if (p === "/robots.txt") return new Response(isTempHost(url) ? "User-agent: *\nDisallow: /\n" : renderRobots((await loadContent(env)).content), { headers: { "content-type": "text/plain; charset=utf-8" } });
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(e);
      return p.startsWith("/api/") ? json({ ok: false, error: "Помилка сервера" }, 500) : new Response("Server error", { status: 500 });
    }
  }
}
