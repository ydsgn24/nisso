// Admin for the Nisso site: edits the content document, shows order requests.
// The form is built from SCHEMA below; every field writes straight into `state.content`.
(() => {
  "use strict";

  // ---------- schema ----------

  const T = (key, label, o = {}) => ({ type: "text", key, label, ...o });
  const A = (key, label, o = {}) => ({ type: "area", key, label, ...o });
  const IMG = (key, label, o = {}) => ({ type: "image", key, label, ...o });
  const VID = (key, label, o = {}) => ({ type: "video", key, label, ...o });
  const URL_ = (key, label, o = {}) => ({ type: "url", key, label, ...o });
  const NUM = (key, label, o = {}) => ({ type: "number", key, label, ...o });
  const DATE = (key, label, o = {}) => ({ type: "date", key, label, ...o });
  const BOOL = (key, label, o = {}) => ({ type: "bool", key, label, ...o });
  const SEL = (key, label, options, o = {}) => ({ type: "select", key, label, options, ...o });
  const STR = (key, label, o = {}) => ({ type: "strings", key, label, ...o });
  const LIST = (key, label, fields, o = {}) => ({ type: "list", key, label, fields, ...o });
  const ROW = (...fields) => ({ type: "row", fields });

  const RICH = "Новий рядок — перенос. **Так** — жирний текст.";

  const TARIFF = [ROW(T("title", "Назва тарифу"), T("price", "Ціна", { placeholder: "500€" })), A("desc", "Опис")];

  const PROGRAM = [
    T("title", "Назва програми"),
    A("desc", "Короткий опис", { help: RICH }),
    A("format", "Формат (праворуч)", { rows: 2, help: "Наприклад: «5 ранкових зустрічей», новий рядок — перенос" }),
    T("streamsNote", "Підпис над датами потоків", { placeholder: "Всього 2 потоки на рік" }),
    LIST("streams", "Потоки", [ROW(DATE("start", "Початок"), DATE("end", "Кінець (необовʼязково)"))], {
      add: "Додати потік",
      title: (x) => [x.start, x.end].filter(Boolean).map((d) => d.split("-").reverse().join(".")).join(" — ") || "Новий потік",
      blank: { start: "", end: "" },
      help: "Потоки, що вже закінчились, зникають із сайту самі. У заявці людина обирає потік із цього списку.",
    }),
    T("topicsTitle", "Заголовок списку тем"),
    STR("topics", "Основні теми", { add: "Додати тему" }),
    A("accent", "Чорний абзац після тем (необовʼязково)", { rows: 3 }),
    LIST("tariffs", "Тарифи", TARIFF, {
      add: "Додати тариф",
      title: (x) => [x.title, x.price].filter(Boolean).join(" · "),
      blank: { title: "", desc: "", price: "" },
      help: "Якщо є тарифи — біля програми кнопка «Обрати тариф». Якщо тарифів немає — працюють поля нижче.",
    }),
    ROW(
      SEL("action", "Кнопка (коли немає тарифів)", [
        ["buy", "Придбати"],
        ["contact", "Написати менеджеру"],
        ["none", "Без кнопки"],
      ]),
      T("price", "Ціна біля кнопки «Придбати»", { placeholder: "200€" })
    ),
  ];
  const PROGRAM_BLANK = { title: "Нова програма", desc: "", topicsTitle: "Основні теми", topics: [], accent: "", format: "", streamsNote: "", streams: [], price: "", action: "buy", tariffs: [] };

  const folder = (key, title) => ({
    id: `folder-${key}`,
    group: "Програми",
    title,
    root: ["programs", "folders", key],
    fields: [
      T("name", "Назва вкладки"),
      LIST("items", "Програми", PROGRAM, { add: "Додати програму", title: (x) => x.title, blank: PROGRAM_BLANK }),
    ],
  });

  const SCHEMA = [
    {
      id: "hero", group: "Сторінка", title: "Головний екран", root: ["hero"],
      fields: [
        T("title", "Великий заголовок"),
        ROW(A("labelLeft", "Підпис ліворуч", { rows: 2 }), A("labelRight", "Підпис праворуч", { rows: 2 })),
        A("text", "Текст під заголовком", { rows: 4 }),
        T("button", "Текст кнопки"),
        ROW(
          IMG("image", "Фото (компʼютер)", { help: "Вертикальне, ~1100×1450, webp" }),
          IMG("imageMobile", "Фото (телефон)", { help: "Вузьке, ~800×2000, webp" })
        ),
        T("imageAlt", "Опис фото для пошуковиків"),
      ],
    },
    {
      id: "about", group: "Сторінка", title: "Про мене", root: ["about"],
      fields: [
        T("eyebrow", "Мітка розділу"),
        A("lead", "Головний текст", { rows: 5 }),
        NUM("leadWords", "Скільки перших слів одразу чорні", { min: 0, max: 20 }),
        A("note", "Другий абзац", { rows: 3 }),
        LIST("portraits", "Портрети (змінюються щосекунди)", [IMG("image", "Фото")], {
          add: "Додати фото", title: (x, i) => `Фото ${i + 1}`, blank: { image: "" },
        }),
        T("portraitAlt", "Опис першого фото"),
      ],
    },
    {
      id: "clinics", group: "Сторінка", title: "Мої клініки", root: ["clinics"],
      fields: [
        T("eyebrow", "Мітка розділу"),
        IMG("introImage", "Перше фото"),
        T("introImageAlt", "Опис першого фото"),
        A("introText", "Текст на першому фото", { rows: 4 }),
        T("years", "Роки між клініками"),
        LIST("items", "Клініки", [
          IMG("image", "Фото"),
          T("imageAlt", "Опис фото"),
          A("title", "Назва", { rows: 2 }),
          A("desc", "Опис", { rows: 5, help: RICH }),
          BOOL("showTeam", "Показувати блок «спеціалісти»"),
          A("team", "Текст блоку «спеціалісти»", { rows: 2 }),
        ], { add: "Додати клініку", title: (x) => String(x.title || "").replace(/\n/g, " "), blank: { image: "", imageAlt: "", title: "", desc: "", showTeam: false, team: "" } }),
      ],
    },
    {
      id: "programs", group: "Програми", title: "Вступ до програм", root: ["programs"],
      fields: [T("eyebrow", "Мітка розділу"), A("lead", "Головний текст", { rows: 4 }), NUM("leadWords", "Скільки перших слів одразу чорні", { min: 0, max: 20 }), A("note", "Другий абзац", { rows: 2 })],
    },
    folder("kids", "Дитяча стоматологія"),
    folder("adult", "Доросла стоматологія"),
    folder("biz", "Стоматологічний бізнес"),
    {
      id: "help", group: "Сторінка", title: "«Не можете визначитись»", root: ["help"],
      fields: [A("title", "Заголовок", { rows: 2 }), A("text", "Текст", { rows: 3 }), T("button", "Текст кнопки"), IMG("photo", "Фото"), T("photoAlt", "Опис фото")],
    },
    {
      id: "faq", group: "Сторінка", title: "Питання та відповіді", root: ["faq"],
      fields: [
        T("eyebrow", "Мітка розділу"),
        LIST("items", "Питання", [T("q", "Питання"), A("a", "Відповідь", { rows: 4, help: RICH })], { add: "Додати питання", title: (x) => x.q, blank: { q: "", a: "" } }),
      ],
    },
    {
      id: "blog", group: "Сторінка", title: "Блог (відео)", root: ["blog"],
      fields: [
        T("eyebrow", "Мітка розділу"),
        LIST("items", "Відео", [
          ROW(VID("video", "Відео mp4", { help: "Вертикальне, до 1 МБ, без звуку" }), IMG("poster", "Обкладинка", { help: "Кадр з відео, jpg/webp" })),
          URL_("link", "Посилання (Instagram)"),
        ], { add: "Додати відео", title: (x, i) => `Відео ${i + 1}`, blank: { video: "", poster: "", link: "https://www.instagram.com/nisso.dentist/" } }),
      ],
    },
    {
      id: "footer", group: "Сторінка", title: "Футер", root: ["footer"],
      fields: [
        ROW(T("name", "Імʼя"), T("role", "Підпис")),
        T("clinicsTitle", "Заголовок колонки клінік"),
        LIST("clinics", "Клініки", [ROW(T("text", "Текст"), URL_("link", "Посилання (необовʼязково)"))], { add: "Додати рядок", title: (x) => x.text, blank: { text: "", link: "" } }),
        T("contactsTitle", "Заголовок колонки контактів"),
        LIST("contacts", "Контакти", [ROW(T("text", "Текст"), URL_("link", "Посилання"))], { add: "Додати контакт", title: (x) => x.text, blank: { text: "", link: "" } }),
        LIST("nav", "Меню розділів (внизу)", [ROW(T("text", "Текст"), T("link", "Куди веде", { help: "#about, #clinics, #programs, #faq, #blog або посилання" }))], { add: "Додати пункт", title: (x) => x.text, blank: { text: "", link: "#" } }),
        T("copyright", "Копірайт"),
      ],
    },
    {
      id: "form", group: "Заявки", title: "Форма заявки", root: ["form"],
      fields: [
        T("title", "Заголовок"),
        A("text", "Текст під заголовком", { rows: 3 }),
        ROW(T("nameLabel", "Поле «Імʼя»"), T("telegramLabel", "Поле «Telegram»")),
        ROW(T("emailLabel", "Поле «Email»"), T("button", "Кнопка")),
        T("consent", "Текст згоди (посилання на політику)"),
        T("thanksTitle", "Подяка: заголовок"),
        A("thanksText", "Подяка: текст", { rows: 2 }),
        T("thanksButton", "Подяка: кнопка"),
      ],
    },
    {
      id: "privacy", group: "Сайт", title: "Політика конфіденційності", root: ["privacy"],
      fields: [T("title", "Заголовок"), A("body", "Текст", { rows: 18, help: "Порожній рядок — новий абзац. **Так** — жирний текст." })],
    },
    {
      id: "seo", group: "Сайт", title: "SEO та адреса сайту", root: ["seo"],
      fields: [
        URL_("siteUrl", "Адреса сайту", { help: "Повна адреса з / в кінці, наприклад https://nisso.com.ua/ — для canonical, sitemap і соцмереж" }),
        T("title", "Заголовок сторінки (title)", { help: "До ~60 символів" }),
        A("description", "Опис для Google (description)", { rows: 3, help: "До ~160 символів" }),
        IMG("ogImage", "Картинка для соцмереж", { help: "1200×630, jpg" }),
        T("ogImageAlt", "Опис картинки"),
      ],
    },
  ];

  const PAGES = [
    { id: "leads", group: "Заявки", title: "Заявки", page: true },
    ...SCHEMA,
    { id: "history", group: "Сайт", title: "Історія змін", page: true },
    { id: "settings", group: "Сайт", title: "Сповіщення", page: true },
  ];

  // ---------- state ----------

  const state = { content: null, defaults: null, updated: null, dirty: false, page: "leads", leadsFilter: "new", newLeads: 0 };
  const $ = (s, r = document) => r.querySelector(s);
  const app = $("[data-app]");
  const view = $("[data-view]");
  const statusEl = $("[data-status]");
  const saveBtn = $("[data-save]");

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }

  let toastTimer;
  function toast(msg, error) {
    const t = $("[data-toast]");
    t.textContent = msg;
    t.classList.toggle("is-error", !!error);
    t.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("is-on"), error ? 5000 : 2600);
  }

  async function api(path, opts = {}) {
    const res = await fetch(`/api/admin${path}`, {
      credentials: "same-origin",
      ...opts,
      headers: { ...(opts.body && typeof opts.body === "string" ? { "content-type": "application/json" } : {}), ...(opts.headers || {}) },
    });
    if (res.status === 401 && path !== "/login") { showLogin(); throw Object.assign(new Error("Потрібно увійти"), { status: 401 }); }
    const data = await res.json().catch(() => ({ ok: false, error: `Помилка ${res.status}` }));
    if (!res.ok || data.ok === false) throw Object.assign(new Error(data.error || `Помилка ${res.status}`), { status: res.status });
    return data;
  }

  function setDirty(v) {
    state.dirty = v;
    saveBtn.disabled = !v;
    statusEl.classList.toggle("is-dirty", v);
    statusEl.textContent = v ? "Є незбережені зміни" : state.updated ? `Збережено ${fmtDate(state.updated)}` : "Показано початковий контент";
  }

  const fmtDate = (iso) =>
    new Date(iso).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  const at = (obj, path) => path.reduce((o, k) => (o[k] ??= {}), obj);

  // ---------- fields ----------

  function field(f, obj) {
    if (f.type === "row") return h("div", { class: "fields fields--2" }, f.fields.map((x) => field(x, obj)));
    const help = f.help ? h("span", { class: "fld__help" }, f.help) : null;
    const set = (v) => { obj[f.key] = v; setDirty(true); };

    switch (f.type) {
      case "text":
      case "url":
        return h("label", { class: "fld" }, h("span", { class: "fld__label" }, f.label),
          h("input", { class: "fld__input", type: f.type === "url" ? "url" : "text", value: obj[f.key] ?? "", placeholder: f.placeholder, oninput: (e) => set(e.target.value) }), help);
      case "date":
        return h("label", { class: "fld" }, h("span", { class: "fld__label" }, f.label),
          h("input", { class: "fld__input", type: "date", value: obj[f.key] ?? "", oninput: (e) => set(e.target.value) }), help);
      case "number":
        return h("label", { class: "fld" }, h("span", { class: "fld__label" }, f.label),
          h("input", { class: "fld__input", type: "number", min: f.min, max: f.max, value: obj[f.key] ?? 0, oninput: (e) => set(Number(e.target.value) || 0) }), help);
      case "area": {
        const ta = h("textarea", { class: "fld__input", rows: f.rows || 3, oninput: (e) => set(e.target.value) });
        ta.value = obj[f.key] ?? "";
        return h("label", { class: "fld" }, h("span", { class: "fld__label" }, f.label), ta, help);
      }
      case "bool":
        return h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!obj[f.key], onchange: (e) => set(e.target.checked) }), f.label);
      case "select":
        return h("label", { class: "fld" }, h("span", { class: "fld__label" }, f.label),
          h("select", { class: "fld__input", onchange: (e) => set(e.target.value) },
            f.options.map(([v, t]) => h("option", { value: v, selected: obj[f.key] === v }, t))), help);
      case "image":
      case "video":
        return mediaField(f, obj, set, help);
      case "strings":
        return stringsField(f, obj);
      case "list":
        return listField(f, obj);
    }
    return h("p", {}, `? ${f.type}`);
  }

  const mediaUrl = (v) => (!v ? "" : /^(https?:|\/)/.test(v) ? v : `/${v}`);

  function mediaField(f, obj, set, help) {
    const isVideo = f.type === "video";
    const thumb = h("div", { class: "media__thumb" });
    const input = h("input", { class: "fld__input", type: "text", value: obj[f.key] ?? "", oninput: (e) => { set(e.target.value); paint(); } });
    const file = h("input", { type: "file", accept: isVideo ? "video/mp4" : "image/webp,image/jpeg,image/png,image/avif", hidden: true, onchange: upload });
    const wrap = h("div", { class: "media" }, thumb,
      h("div", { class: "media__side" }, h("span", { class: "fld__label" }, f.label), input,
        h("div", { class: "media__row" }, h("button", { class: "pill pill--sm", type: "button", onclick: () => file.click() }, "Завантажити файл"), file), help));

    function paint() {
      const url = mediaUrl(input.value);
      thumb.innerHTML = "";
      thumb.style.backgroundImage = "";
      if (!url) return;
      if (isVideo) thumb.append(h("video", { src: url, muted: true, playsInline: true, preload: "metadata" }));
      else thumb.style.backgroundImage = `url("${url.replace(/"/g, "%22")}")`;
    }
    async function upload() {
      const f0 = file.files[0];
      if (!f0) return;
      wrap.classList.add("is-busy");
      try {
        const res = await fetch("/api/admin/upload", { method: "POST", body: f0, headers: { "content-type": f0.type }, credentials: "same-origin" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `Помилка ${res.status}`);
        input.value = data.url;
        set(data.url);
        paint();
        toast("Файл завантажено — не забудьте зберегти");
      } catch (e) {
        toast(e.message, true);
      } finally {
        wrap.classList.remove("is-busy");
        file.value = "";
      }
    }
    paint();
    return wrap;
  }

  function moveBtns(arr, i, redraw) {
    return [
      h("button", { class: "icon-btn", type: "button", title: "Вище", disabled: i === 0, onclick: (e) => { e.stopPropagation(); [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; setDirty(true); redraw(i - 1); } }, "↑"),
      h("button", { class: "icon-btn", type: "button", title: "Нижче", disabled: i === arr.length - 1, onclick: (e) => { e.stopPropagation(); [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; setDirty(true); redraw(i + 1); } }, "↓"),
    ];
  }

  function stringsField(f, obj) {
    const arr = (obj[f.key] = Array.isArray(obj[f.key]) ? obj[f.key] : []);
    const box = h("div", { class: "sub" });
    const draw = () => {
      box.innerHTML = "";
      box.append(
        h("span", { class: "fld__label" }, f.label),
        h("div", { class: "list list--plain" },
          arr.map((v, i) => {
            const ta = h("textarea", { class: "fld__input", rows: 1, oninput: (e) => { arr[i] = e.target.value; setDirty(true); fit(e.target); } });
            ta.value = v;
            requestAnimationFrame(() => fit(ta));
            return h("div", { class: "item" }, h("div", { class: "item__head" },
              h("span", { class: "item__num" }, i + 1), h("div", { class: "item__name" }, ta), ...moveBtns(arr, i, draw),
              h("button", { class: "icon-btn icon-btn--danger", type: "button", title: "Видалити", onclick: () => { arr.splice(i, 1); setDirty(true); draw(); } }, "✕")));
          })),
        h("button", { class: "pill pill--sm add", type: "button", onclick: () => { arr.push(""); setDirty(true); draw(); box.querySelectorAll("textarea")[arr.length - 1]?.focus(); } }, `+ ${f.add || "Додати"}`)
      );
    };
    const fit = (ta) => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };
    draw();
    return box;
  }

  function listField(f, obj) {
    const arr = (obj[f.key] = Array.isArray(obj[f.key]) ? obj[f.key] : []);
    const box = h("div", { class: "sub" });
    const open = new Set();
    const draw = (focus) => {
      if (typeof focus === "number") open.add(focus);
      box.innerHTML = "";
      box.append(...[
        h("span", { class: "fld__label" }, f.label),
        f.help ? h("p", { class: "fld__help", style: "margin:-4px 0 10px" }, f.help) : null,
        h("div", { class: "list" },
          arr.map((item, i) => {
            const name = h("span", { class: "item__name" }, f.title?.(item, i) || `Елемент ${i + 1}`);
            const el = h("div", { class: `item${open.has(i) ? " is-open" : ""}` },
              h("div", { class: "item__head", onclick: () => { el.classList.toggle("is-open"); el.classList.contains("is-open") ? open.add(i) : open.delete(i); } },
                h("span", { class: "item__num" }, i + 1), name, ...moveBtns(arr, i, (to) => { open.clear(); draw(to); }),
                h("button", { class: "icon-btn icon-btn--danger", type: "button", title: "Видалити", onclick: (e) => {
                  e.stopPropagation();
                  if (!confirm(`Видалити «${f.title?.(item, i) || `елемент ${i + 1}`}»?`)) return;
                  arr.splice(i, 1); open.clear(); setDirty(true); draw();
                } }, "✕"),
                h("span", { class: "icon-btn item__chev", "aria-hidden": "true" }, "⌄")),
              h("div", { class: "item__body", oninput: () => (name.textContent = f.title?.(item, i) || `Елемент ${i + 1}`) },
                h("div", { class: "fields" }, f.fields.map((x) => field(x, item)))));
            return el;
          })),
        h("button", { class: "pill pill--sm add", type: "button", onclick: () => { arr.push(structuredClone(f.blank || {})); setDirty(true); draw(arr.length - 1); } }, `+ ${f.add || "Додати"}`),
      ].filter(Boolean));
    };
    draw();
    return box;
  }

  // ---------- pages ----------

  function renderNav() {
    const nav = $("[data-nav]");
    nav.innerHTML = "";
    let group = "";
    const order = ["Заявки", "Сторінка", "Програми", "Сайт"];
    const sorted = [...PAGES].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
    for (const p of sorted) {
      if (p.group !== group) { group = p.group; nav.append(h("p", { class: "side__group" }, group)); }
      nav.append(h("button", { class: `side__item${state.page === p.id ? " is-active" : ""}`, type: "button", onclick: () => go(p.id) },
        p.title, p.id === "leads" && state.newLeads ? h("span", { class: "badge" }, state.newLeads) : null));
    }
  }

  function go(id) {
    state.page = id;
    app.classList.remove("is-menu");
    try { localStorage.setItem("nisso-admin-page", id); } catch {}
    renderNav();
    const p = PAGES.find((x) => x.id === id) || PAGES[0];
    $("[data-title]").textContent = p.title;
    $("[data-actions]").hidden = !!p.page && id !== "history";
    view.innerHTML = "";
    window.scrollTo(0, 0);
    if (id === "leads") return leadsPage();
    if (id === "history") return historyPage();
    if (id === "settings") return settingsPage();
    const obj = at(state.content, p.root);
    view.append(
      h("div", { class: "card" }, h("div", { class: "fields" }, p.fields.map((f) => field(f, obj))))
    );
  }

  async function leadsPage() {
    const tabs = h("div", { class: "tabs" },
      [["new", "Нові"], ["done", "Оброблені"], ["", "Усі"]].map(([v, t]) =>
        h("button", { class: `tab${state.leadsFilter === v ? " is-active" : ""}`, type: "button", onclick: () => { state.leadsFilter = v; go("leads"); } }, t)),
      h("a", { class: "pill pill--sm", href: "/api/admin/leads.csv", style: "margin-left:auto" }, "Завантажити CSV"));
    const list = h("div", { class: "leads" }, h("p", { class: "empty" }, "Завантаження…"));
    view.append(tabs, list);
    try {
      const data = await api(`/leads${state.leadsFilter ? `?status=${state.leadsFilter}` : ""}`);
      state.newLeads = data.counts.new || 0;
      renderNav();
      list.innerHTML = "";
      if (!data.items.length) list.append(h("p", { class: "empty" }, state.leadsFilter === "new" ? "Нових заявок немає" : "Заявок поки немає"));
      for (const l of data.items) {
        const tg = /^@/.test(l.telegram) ? `https://t.me/${l.telegram.slice(1)}` : "";
        let notified = {};
        try { notified = JSON.parse(l.notified || "{}"); } catch {}
        const fails = Object.entries(notified).filter(([, v]) => v !== "ok" && v !== "off").map(([k]) => k);
        list.append(h("div", { class: `lead${l.status === "done" ? " is-done" : ""}` },
          h("p", { class: "lead__program" }, l.program || "Без програми («Написати менеджеру»)", l.price ? ` · ${l.price}` : ""),
          l.stream ? h("p", { class: "lead__meta" }, `Потік: ${l.stream}`) : null,
          h("div", { class: "lead__contacts" },
            h("span", {}, l.name),
            tg ? h("a", { href: tg, target: "_blank", rel: "noopener" }, l.telegram) : h("span", {}, l.telegram),
            h("a", { href: `mailto:${l.email}` }, l.email)),
          h("p", { class: "lead__meta" }, `№${l.id} · ${fmtDate(l.created_at)}`, fails.length ? h("span", { class: "lead__warn" }, ` · не надіслано: ${fails.join(", ")}`) : null),
          h("div", { class: "lead__actions" },
            h("button", { class: "pill pill--sm", type: "button", onclick: async () => {
              await api("/leads", { method: "PATCH", body: JSON.stringify({ id: l.id, status: l.status === "done" ? "new" : "done" }) }).catch((e) => toast(e.message, true));
              go("leads");
            } }, l.status === "done" ? "Повернути" : "Оброблено"),
            h("button", { class: "icon-btn icon-btn--danger", type: "button", title: "Видалити", onclick: async () => {
              if (!confirm(`Видалити заявку №${l.id}?`)) return;
              await api(`/leads?id=${l.id}`, { method: "DELETE" }).catch((e) => toast(e.message, true));
              go("leads");
            } }, "✕"))));
      }
    } catch (e) {
      list.innerHTML = "";
      list.append(h("p", { class: "empty" }, e.message));
    }
  }

  async function historyPage() {
    view.append(h("p", { class: "hint" }, "Перед кожним збереженням попередня версія потрапляє сюди (зберігаються останні 30). «Відкрити» завантажує версію в редактор — перегляньте її і натисніть «Зберегти», щоб повернути на сайт."));
    const card = h("div", { class: "card" }, h("p", { class: "empty" }, "Завантаження…"));
    view.append(card);
    try {
      const { items } = await api("/history");
      card.innerHTML = "";
      if (!items.length) card.append(h("p", { class: "empty" }, "Попередніх версій ще немає"));
      for (const it of items)
        card.append(h("div", { class: "row" }, h("span", {}, fmtDate(it.saved_at)),
          h("button", { class: "pill pill--sm", type: "button", onclick: async () => {
            if (state.dirty && !confirm("Незбережені зміни буде втрачено. Продовжити?")) return;
            const { content } = await api("/history/restore", { method: "POST", body: JSON.stringify({ id: it.id }) });
            state.content = content;
            setDirty(true);
            toast("Версію відкрито. Натисніть «Зберегти», щоб повернути її на сайт");
          } }, "Відкрити")));
      card.append(h("div", { class: "row" }, h("span", {}, "Початковий контент сайту"),
        h("button", { class: "pill pill--sm", type: "button", onclick: () => {
          if (!confirm("Завантажити початковий контент у редактор?")) return;
          state.content = structuredClone(state.defaults);
          setDirty(true);
          toast("Початковий контент відкрито. Натисніть «Зберегти», щоб застосувати");
        } }, "Відкрити")));
    } catch (e) {
      card.innerHTML = "";
      card.append(h("p", { class: "empty" }, e.message));
    }
  }

  async function settingsPage() {
    const card = h("div", { class: "card" }, h("p", { class: "empty" }, "Завантаження…"));
    view.append(card);
    try {
      const me = await api("/me");
      const mark = (on) => h("span", { class: on ? "ok" : "off" }, on ? "підключено" : "не налаштовано");
      card.innerHTML = "";
      card.append(
        h("div", { class: "row" }, h("span", {}, "Telegram"), mark(me.telegram)),
        h("div", { class: "row" }, h("span", {}, "Email"), mark(me.email)),
        h("div", { class: "row" }, h("span", {}, "Сховище фото й відео"), mark(me.media)),
        h("div", { class: "row" }, h("span", { class: "fld__help" }, "Ключі (токен бота, адреса пошти) задаються в налаштуваннях Cloudflare, а не тут — так їх не видно нікому, хто відкриє сайт."),
          h("button", { class: "pill pill--sm", type: "button", onclick: async (e) => {
            e.target.disabled = true;
            try {
              const { status } = await api("/test-notify", { method: "POST" });
              const say = (v) => (v === "ok" ? "надіслано" : v === "off" ? "не налаштовано" : v);
              toast(`Telegram: ${say(status.telegram)} · Email: ${say(status.email)}`, status.telegram !== "ok" && status.email !== "ok");
            } catch (err) { toast(err.message, true); }
            e.target.disabled = false;
          } }, "Надіслати тестову заявку"))
      );
    } catch (e) {
      card.innerHTML = "";
      card.append(h("p", { class: "empty" }, e.message));
    }
  }

  // ---------- save / preview ----------

  async function save() {
    if (!state.dirty) return;
    saveBtn.disabled = true;
    try {
      const { updated } = await api("/content", { method: "PUT", body: JSON.stringify({ content: state.content, updated: state.updated }) });
      state.updated = updated;
      setDirty(false);
      toast("Збережено — зміни вже на сайті");
    } catch (e) {
      saveBtn.disabled = false;
      toast(e.message, true);
    }
  }
  saveBtn.addEventListener("click", save);
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
  });
  window.addEventListener("beforeunload", (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

  $("[data-preview]").addEventListener("click", () => {
    const form = $("[data-preview-form]");
    form.elements.content.value = JSON.stringify(state.content);
    form.submit();
  });

  $("[data-menu]").addEventListener("click", () => app.classList.toggle("is-menu"));
  $("[data-logout]").addEventListener("click", async () => {
    if (state.dirty && !confirm("Незбережені зміни буде втрачено. Вийти?")) return;
    await api("/logout", { method: "POST" }).catch(() => {});
    state.dirty = false;
    location.reload();
  });

  // ---------- login / start ----------

  function showLogin() {
    app.hidden = true;
    $("[data-login]").hidden = false;
    $("[data-login-form] input").focus();
  }

  $("[data-login-form]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("[data-login-error]");
    err.textContent = "";
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    try {
      await api("/login", { method: "POST", body: JSON.stringify({ password: e.target.password.value }) });
      e.target.reset();
      await start();
    } catch (x) {
      err.textContent = x.message;
    } finally {
      btn.disabled = false;
    }
  });

  async function start() {
    try {
      const data = await api("/content");
      state.content = data.content;
      state.defaults = data.defaults;
      state.updated = data.updated;
    } catch (e) {
      if (e.status !== 401) toast(e.message, true);
      return;
    }
    $("[data-login]").hidden = true;
    app.hidden = false;
    setDirty(false);
    let page = "leads";
    try { page = localStorage.getItem("nisso-admin-page") || page; } catch {}
    go(PAGES.some((p) => p.id === page) ? page : "leads");
    // the badge with new requests
    api("/leads?status=new").then((d) => { state.newLeads = d.counts.new || 0; renderNav(); }).catch(() => {});
  }

  start();
})();
