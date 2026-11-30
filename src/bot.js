// Telegram bot: anyone can ask for order requests by writing to the bot,
// the admins (TELEGRAM_CHAT_ID) approve or decline them with buttons.
//
// Commands: /start — ask for access (or see your status), /stop — unsubscribe,
//           /list — admins only: who gets the requests, with a "remove" button.

const esc = (v) => String(v ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

export const adminIds = (env) => String(env.TELEGRAM_CHAT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);

// chat ids that receive order requests: admins + approved subscribers
export async function recipients(env) {
  const ids = adminIds(env);
  try {
    const { results } = await env.DB.prepare("SELECT chat_id FROM tg_subscribers WHERE status = 'active'").all();
    for (const r of results) if (!ids.includes(r.chat_id)) ids.push(r.chat_id);
  } catch (e) {
    console.error("tg subscribers", e);
  }
  return ids;
}

// someone blocked the bot or left the group: stop sending to them
export async function dropSubscriber(env, chatId) {
  await env.DB.prepare("DELETE FROM tg_subscribers WHERE chat_id = ?").bind(String(chatId)).run().catch(() => {});
}

async function api(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!data.ok) console.error(`telegram ${method}:`, data.description || r.status);
  return data;
}

const send = (env, chat_id, text, extra = {}) => api(env, "sendMessage", { chat_id, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

// the secret Telegram puts in every webhook call, so nobody else can call it
async function webhookSecret(env) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.TELEGRAM_BOT_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("nisso-webhook"));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

// points the bot at this site; safe to call again
export async function setupWebhook(env, origin) {
  if (!env.TELEGRAM_BOT_TOKEN) return "off";
  const r = await api(env, "setWebhook", {
    url: `${origin}/api/telegram`,
    secret_token: await webhookSecret(env),
    allowed_updates: ["message", "callback_query", "my_chat_member"],
  });
  await api(env, "setMyCommands", {
    commands: [
      { command: "start", description: "Отримувати заявки з сайту" },
      { command: "stop", description: "Більше не отримувати заявки" },
    ],
  });
  return r.ok ? "ok" : r.description || "error";
}

function who(chat, from) {
  if (chat.type !== "private") return { name: chat.title || "Група", username: chat.username || "" };
  const u = from || chat;
  return { name: [u.first_name, u.last_name].filter(Boolean).join(" ") || "Без імені", username: u.username || "" };
}

const label = (s) => `${esc(s.name)}${s.username ? ` @${esc(s.username)}` : ""}`;

async function getSub(env, chatId) {
  return env.DB.prepare("SELECT * FROM tg_subscribers WHERE chat_id = ?").bind(chatId).first();
}

async function onMessage(env, msg) {
  const chatId = String(msg.chat.id);
  const text = String(msg.text || "").trim();
  const cmd = text.startsWith("/") ? text.split(/[\s@]/)[0].toLowerCase() : "";
  const isAdmin = adminIds(env).includes(chatId);

  if (isAdmin) {
    if (cmd === "/list") return listSubscribers(env, chatId);
    return send(env, chatId, "Ви адміністратор — сюди приходять усі заявки з сайту.\n\n/list — хто ще отримує заявки");
  }

  // in groups react only to commands, not to every message
  if (msg.chat.type !== "private" && !cmd) return;

  const sub = await getSub(env, chatId);

  if (cmd === "/stop") {
    if (sub?.status === "active" || sub?.status === "pending") {
      await dropSubscriber(env, chatId);
      await send(env, chatId, "Ви більше не отримуєте заявки. Щоб повернутися — надішліть /start.");
      if (sub.status === "active") for (const id of adminIds(env)) await send(env, id, `${label(sub)} відписався від заявок.`);
      return;
    }
    return send(env, chatId, "Ви й так не отримуєте заявки.");
  }

  if (sub?.status === "active") return send(env, chatId, "Ви вже отримуєте заявки з сайту.\n/stop — відписатися");
  if (sub?.status === "pending") return send(env, chatId, "Запит уже надіслано. Щойно адміністратор його підтвердить, сюди почнуть приходити заявки.");
  if (sub?.status === "declined") return send(env, chatId, "Адміністратор не надав доступ до заявок.");

  // new person: ask the admins
  const { name, username } = who(msg.chat, msg.from);
  await env.DB.prepare("INSERT INTO tg_subscribers (chat_id, name, username, status, created_at) VALUES (?, ?, ?, 'pending', ?)")
    .bind(chatId, name.slice(0, 120), username.slice(0, 64), new Date().toISOString())
    .run();
  await send(env, chatId, "Вітаю! Запит на отримання заявок надіслано адміністратору. Щойно його підтвердять, сюди почнуть приходити заявки з сайту.");
  const s = { name, username };
  for (const id of adminIds(env)) {
    await send(env, id, `<b>Запит на заявки</b>\n\n${label(s)}${msg.chat.type !== "private" ? " (група)" : ""}\n\nПісля підтвердження сюди почнуть приходити всі нові заявки з сайту.`, {
      reply_markup: { inline_keyboard: [[{ text: "✅ Підтвердити", callback_data: `ok:${chatId}` }, { text: "Відхилити", callback_data: `no:${chatId}` }]] },
    });
  }
}

async function listSubscribers(env, chatId) {
  const { results } = await env.DB.prepare("SELECT * FROM tg_subscribers WHERE status = 'active' ORDER BY created_at").all();
  if (!results.length) return send(env, chatId, "Крім вас, заявки ніхто не отримує.\n\nЩоб додати людину, попросіть її написати боту — вам прийде запит на підтвердження.");
  return send(env, chatId, `<b>Отримують заявки:</b>\n\n${results.map((s, i) => `${i + 1}. ${label(s)}`).join("\n")}`, {
    reply_markup: { inline_keyboard: results.map((s) => [{ text: `Відключити: ${s.name}`.slice(0, 60), callback_data: `del:${s.chat_id}` }]) },
  });
}

async function onCallback(env, q) {
  const from = String(q.message?.chat?.id || q.from.id);
  const answer = (text) => api(env, "answerCallbackQuery", { callback_query_id: q.id, text });
  if (!adminIds(env).includes(from)) return answer("Лише для адміністратора");

  const [action, target] = String(q.data || "").split(":");
  const sub = target ? await getSub(env, target) : null;
  const edit = (text) => api(env, "editMessageText", { chat_id: from, message_id: q.message.message_id, text, parse_mode: "HTML" });

  if (!sub || (action !== "del" && sub.status !== "pending")) {
    await answer(sub ? "Уже вирішено" : "Запит не знайдено");
    if (action !== "del") return edit(sub ? `${sub.status === "active" ? "✅ Підтверджено" : "Відхилено"}: ${label(sub)}` : "<i>Запит уже не актуальний</i>");
    return;
  }

  if (action === "ok") {
    await env.DB.prepare("UPDATE tg_subscribers SET status = 'active' WHERE chat_id = ?").bind(target).run();
    await send(env, target, "Доступ підтверджено ✅ Тепер сюди приходитимуть усі нові заявки з сайту.\n/stop — відписатися");
    await edit(`✅ <b>Підтверджено:</b> ${label(sub)}\nТепер отримує заявки.`);
    return answer("Підтверджено");
  }
  if (action === "no") {
    await env.DB.prepare("UPDATE tg_subscribers SET status = 'declined' WHERE chat_id = ?").bind(target).run();
    await send(env, target, "Адміністратор не надав доступ до заявок.");
    await edit(`Відхилено: ${label(sub)}`);
    return answer("Відхилено");
  }
  if (action === "del") {
    await dropSubscriber(env, target);
    await send(env, target, "Вас відключено від заявок з сайту.");
    await answer("Відключено");
    return listSubscribers(env, from);
  }
  return answer("");
}

export async function handleTelegram(req, env) {
  if (!env.TELEGRAM_BOT_TOKEN || req.method !== "POST") return new Response("Not found", { status: 404 });
  if (req.headers.get("x-telegram-bot-api-secret-token") !== (await webhookSecret(env))) return new Response("Forbidden", { status: 403 });
  const update = await req.json().catch(() => ({}));
  try {
    if (update.message?.chat) await onMessage(env, update.message);
    else if (update.callback_query) await onCallback(env, update.callback_query);
    else if (update.my_chat_member && ["kicked", "left"].includes(update.my_chat_member.new_chat_member?.status))
      await dropSubscriber(env, update.my_chat_member.chat.id);
  } catch (e) {
    console.error("telegram webhook", e);
  }
  // always 200, otherwise Telegram keeps re-sending the same update
  return new Response("ok");
}
