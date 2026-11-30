-- people who asked the Telegram bot for order requests; the admin approves them in the bot
-- (admins themselves are TELEGRAM_CHAT_ID and are not stored here)
CREATE TABLE IF NOT EXISTS tg_subscribers (
  chat_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | active | declined
  created_at TEXT NOT NULL
);
