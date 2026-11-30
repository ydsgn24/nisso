# Сайт доктора Ніссо

Лендинг + поп-ап заявки + адмінка. Працює на Cloudflare Workers:

- `public/` — статика: стилі, скрипти, картинки, сторінка адмінки (`/admin`)
- `src/content.default.json` — початковий контент сайту
- `src/render.js` — шаблон сторінки: збирає HTML із контенту
- `src/worker.js` — сервер: віддає сторінку з бази, приймає заявки, API адмінки, фото з KV
- `src/notify.js` — сповіщення про заявку в Telegram і на пошту
- `migrations/` — таблиці бази D1

Контент, заявки та історія змін зберігаються в D1, завантажені фото й відео — в KV (до 25 МБ на файл).
Сторінка рендериться на сервері, тож для пошуковиків це звичайний HTML.

## Локально

```bash
npm install
cp .dev.vars.example .dev.vars   # пароль адмінки для локальної перевірки
npm run dev                      # http://localhost:8787, адмінка — /admin
```

## Перший запуск на Cloudflare

```bash
npx wrangler login
npx wrangler d1 create nisso                 # скопіюйте database_id у wrangler.jsonc
npx wrangler kv namespace create nisso-media  # скопіюйте id у wrangler.jsonc
npx wrangler secret put ADMIN_PASSWORD       # пароль адмінки (довгий)
npx wrangler secret put SESSION_SECRET       # будь-який випадковий рядок, 32+ символи
npx wrangler secret put TELEGRAM_BOT_TOKEN   # див. нижче
npx wrangler secret put TELEGRAM_CHAT_ID
npm run deploy
```

Потім у Cloudflare → Workers → nisso → Settings → Domains підключіть домен
і в адмінці (SEO та адреса сайту) вкажіть адресу сайту — від неї залежать canonical, sitemap і картинка для соцмереж.

## Telegram

1. Напишіть @BotFather → `/newbot` → отримаєте токен — це `TELEGRAM_BOT_TOKEN`.
2. Менеджер пише своєму боту будь-яке повідомлення (або бота додають у групу).
3. Відкрийте `https://api.telegram.org/bot<ТОКЕН>/getUpdates` — `chat.id` звідти — це `TELEGRAM_CHAT_ID`.
   Це адміністратор бота (кількох — через кому).
4. В адмінці «Сповіщення» → «Надіслати тестову заявку» — заодно підключає бота до сайту (вебхук).

Додати ще когось: людина пише боту будь-що, адміністратору приходить запит із кнопками
«Підтвердити / Відхилити». Після підтвердження їй приходять усі нові заявки.
`/list` (адміністратор) — хто отримує заявки, з кнопкою «Відключити»; `/stop` — відписатися.

## Пошта

У `wrangler.jsonc` → `vars` вкажіть `MAIL_TO` (куди) і `MAIL_FROM` (від кого), далі один із варіантів:

- **Cloudflare Email Routing** (безкоштовно, коли домен на Cloudflare): увімкніть Email Routing на домені,
  підтвердіть адресу `MAIL_TO`, розкоментуйте блок `send_email` у `wrangler.jsonc`. `MAIL_FROM` — адреса на вашому домені.
- **Resend**: `npx wrangler secret put RESEND_API_KEY`. Без підтвердженого домену Resend шле тільки на пошту власника акаунта.

Перевірити все можна в адмінці: «Сповіщення» → «Надіслати тестову заявку».

## Адмінка

`/admin`, вхід за паролем `ADMIN_PASSWORD`. Редагуються всі тексти, програми й тарифи, FAQ, фото, відео блогу,
футер, форма, політика конфіденційності та SEO. «Переглянути» відкриває незбережені зміни в новій вкладці,
«Зберегти» (або ⌘S) одразу публікує. Попередні 30 версій — в «Історії змін».
Заявки: нові / оброблені, посилання на Telegram і пошту, вивантаження в CSV.
