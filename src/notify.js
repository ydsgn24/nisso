// Sends a new order request to Telegram and by email.
// Returns what happened with each channel: "ok", "off" (not set up) or an error text.
//
// Telegram: TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (one id or several, comma-separated)
// Email:    MAIL_TO (+ MAIL_FROM), sent through
//             - Resend, when RESEND_API_KEY is set, or
//             - Cloudflare Email Routing, when the `EMAIL` send_email binding is set up

import { adminIds, recipients, dropSubscriber } from "./bot.js";

const escTg =(v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

const kyivTime = (iso) =>
  new Date(iso).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function lines(lead) {
  const tg = lead.telegram.startsWith("@") ? `https://t.me/${lead.telegram.slice(1)}` : "";
  return {
    tg,
    text: [
      `Нова заявка${lead.id ? ` №${lead.id}` : ""}`,
      "",
      lead.program ? `Програма: ${lead.program}${lead.price ? ` · ${lead.price}` : ""}` : "Програма: не обрана (кнопка «Написати менеджеру»)",
      ...(lead.stream ? [`Потік: ${lead.stream}`] : []),
      `Ім’я: ${lead.name}`,
      `Telegram: ${lead.telegram}`,
      `Email: ${lead.email}`,
      "",
      kyivTime(lead.created),
    ].join("\n"),
  };
}

async function toTelegram(env, lead) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return "off";
  const { tg } = lines(lead);
  const text = [
    `<b>Нова заявка${lead.id ? ` №${lead.id}` : ""}</b>`,
    "",
    lead.program ? `<b>${escTg(lead.program)}</b>${lead.price ? ` · ${escTg(lead.price)}` : ""}` : "<i>Без програми — «Написати менеджеру»</i>",
    ...(lead.stream ? [`Потік: ${escTg(lead.stream)}`] : []),
    "",
    `Ім’я: ${escTg(lead.name)}`,
    `Telegram: ${tg ? `<a href="${tg}">${escTg(lead.telegram)}</a>` : escTg(lead.telegram)}`,
    `Email: ${escTg(lead.email)}`,
    "",
    `<i>${kyivTime(lead.created)}</i>`,
  ].join("\n");

  const admins = adminIds(env);
  const ids = await recipients(env);
  const results = await Promise.all(
    ids.map(async (chat_id) => {
      const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id, text, parse_mode: "HTML", disable_web_page_preview: true }),
      });
      if (r.ok) return "ok";
      const e = await r.json().catch(() => ({}));
      // a subscriber blocked the bot or the group is gone: stop sending there
      if (r.status === 403 && !admins.includes(chat_id)) await dropSubscriber(env, chat_id);
      return `telegram ${r.status}: ${e.description || "error"}`;
    })
  );
  // the request counts as delivered when at least one person got it
  return results.includes("ok") ? "ok" : results[0] || "off";
}

// base64 of UTF-8 text, wrapped at 76 chars as MIME wants
const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const wrap = (s) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();

async function toEmail(env, lead) {
  if (!env.MAIL_TO) return "off";
  const { text } = lines(lead);
  const subject = `Заявка: ${lead.program || "без програми"} — ${lead.name}`;
  const from = env.MAIL_FROM || "onboarding@resend.dev";

  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: `Nisso <${from}>`,
        to: String(env.MAIL_TO).split(",").map((s) => s.trim()),
        reply_to: lead.email,
        subject,
        text,
      }),
    });
    if (r.ok) return "ok";
    const e = await r.json().catch(() => ({}));
    return `resend ${r.status}: ${e.message || "error"}`;
  }

  if (env.EMAIL) {
    const { EmailMessage } = await import("cloudflare:email");
    const domain = from.split("@")[1] || "localhost";
    const raw = [
      `From: Nisso <${from}>`,
      `To: <${env.MAIL_TO}>`,
      `Reply-To: <${lead.email.replace(/[<>\r\n]/g, "")}>`,
      `Subject: =?UTF-8?B?${b64(subject)}?=`,
      `Message-ID: <${crypto.randomUUID()}@${domain}>`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      wrap(b64(text)),
    ].join("\r\n");
    await env.EMAIL.send(new EmailMessage(from, env.MAIL_TO, raw));
    return "ok";
  }
  return "off";
}

export async function notifyLead(env, lead) {
  const run = (fn) => fn(env, lead).catch((e) => String(e?.message || e));
  const [telegram, email] = await Promise.all([run(toTelegram), run(toEmail)]);
  if (telegram !== "ok" && telegram !== "off") console.error("telegram:", telegram);
  if (email !== "ok" && email !== "off") console.error("email:", email);
  return { telegram, email };
}
