// Renders the landing page (and the privacy page) from the content document.
// The same function runs in the Worker on every request and in scripts/preview.mjs.
//
// Text fields are plain text: they are always escaped. Two bits of markup are allowed:
//   a line break in a field  -> <br />
//   **bold**                 -> <strong>bold</strong>

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

// text with line breaks and **bold**
export const rich = (v) =>
  esc(v)
    .replace(/\*\*(.+?)\*\*/gs, "<strong>$1</strong>")
    .replace(/\r?\n/g, "<br />");

// text without the markup (for meta tags and structured data)
const plain = (v) => String(v ?? "").replace(/\*\*/g, "").replace(/\s*\r?\n\s*/g, " ").trim();

// only http(s), mailto, tel, in-page and site-relative links are written out
export const safeUrl = (v) => {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (/^(https?:|mailto:|tel:)/i.test(s) || /^[#/]/.test(s) || /^[\w.-]+(\/[\w./%-]*)?$/.test(s)) return s;
  return "";
};

// ---------- course streams (dates) ----------

const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const parseDay = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "").trim());
  return m ? { y: +m[1], m: +m[2], d: +m[3], iso: m[0] } : null;
};
// "2 лютого — 30 березня 2027", "28 грудня 2026 — 15 січня 2027", "старт 18 січня 2027"
export function streamLabel(st) {
  const a = parseDay(st.start), b = parseDay(st.end);
  if (!a) return "";
  if (!b) return `старт ${a.d} ${MONTHS[a.m - 1]} ${a.y}`;
  return a.y === b.y
    ? `${a.d} ${MONTHS[a.m - 1]} — ${b.d} ${MONTHS[b.m - 1]} ${b.y}`
    : `${a.d} ${MONTHS[a.m - 1]} ${a.y} — ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
}
// today in Kyiv, as YYYY-MM-DD
const kyivToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });
// streams that are not over yet, earliest first (a stream stays until its last day)
export function upcomingStreams(p, today = kyivToday()) {
  return (p.streams || [])
    .filter((st) => parseDay(st.start))
    .filter((st) => (parseDay(st.end)?.iso || parseDay(st.start).iso) >= today)
    .sort((x, y) => x.start.localeCompare(y.start));
}

const absUrl = (base, path) => {
  try { return new URL(path, base).href; } catch { return path; }
};

// ---------- buttons ----------

const SHAPES = {
  lg: { w: 282, href: "#btn-shape" },
  md: { w: 206, href: "#btn-shape-md" },
  buy: { w: 176, href: "#btn-shape-buy" },
  sm: { w: 157, href: "#btn-shape-sm" },
};

function btn({ tag = "a", cls, shape, label, dark, attrs = "", pad = "" }) {
  const s = SHAPES[shape];
  const arrow = dark ? "assets/arrow-white.svg" : "assets/arrow.svg";
  const open = tag === "a" ? `<a class="${cls}" href="#"${attrs}>` : `<button class="${cls}" type="button"${attrs}>`;
  return `${pad}${open}
${pad}  <svg class="btn__bg" width="${s.w}" height="60" viewBox="0 0 ${s.w} 60" aria-hidden="true">
${pad}    <use class="btn__shape" href="${s.href}" />
${pad}  </svg>
${pad}  <span class="btn__label">${esc(label)}</span>
${pad}  <img class="btn__arrow" src="${arrow}" width="24" height="24" alt="" />
${pad}</${tag}>`;
}

// what the order popup shows as the chosen program
const orderAttr = (program, tariff, price, streams = []) =>
  ` data-order="${esc([program, tariff].filter(Boolean).join(" — "))}"${price ? ` data-order-price="${esc(price)}"` : ""}` +
  (streams.length ? ` data-order-streams="${esc(streams.map(streamLabel).join("|"))}"` : "");

// ---------- programs ----------

function program(p, folderKey, i, dark) {
  const pad = "            ";
  const btnDark = !dark; // light folders use black buttons, the dark folder white ones
  const hasTariffs = p.tariffs && p.tariffs.length > 0;
  const hasTopics = p.topics && p.topics.length > 0;
  const id = `tariffs-${folderKey}-${i + 1}`;

  const info = `${pad}  <div class="prog__info">
${pad}    <h4 class="prog__title">${rich(p.title)}</h4>
${pad}    <p class="prog__desc">${rich(p.desc)}</p>
${pad}  </div>`;

  const topics = hasTopics
    ? `
${pad}  <div class="prog__topics">
${pad}    <p class="prog__topics-title">${esc(p.topicsTitle || "Основні теми")}</p>
${pad}    <ul class="prog__list">
${p.topics.map((t) => `${pad}      <li>${rich(t)}</li>`).join("\n")}
${pad}    </ul>${p.accent ? `
${pad}    <p class="prog__desc prog__desc--accent">${rich(p.accent)}</p>` : ""}
${pad}  </div>`
    : "";

  const streams = upcomingStreams(p);
  const streamsBlock = streams.length
    ? `${pad}    <div class="prog__streams">${p.streamsNote ? `
${pad}      <p class="prog__streams-note">${esc(p.streamsNote)}</p>` : ""}
${pad}      <ul class="prog__streams-list">
${streams.map((st, k) => `${pad}        <li${k === 0 ? ' class="is-next"' : ""}><time datetime="${esc(st.start)}">${esc(streamLabel(st))}</time></li>`).join("\n")}
${pad}      </ul>
${pad}    </div>
`
    : "";
  const format = streamsBlock + (p.format ? `${pad}    <p class="prog__format">${rich(p.format)}</p>` : "");

  let buy;
  if (hasTariffs) {
    buy = `${pad}  <div class="prog__buy">
${format}
${btn({ tag: "button", cls: "btn btn--md btn--dark prog__toggle", shape: "md", label: "Обрати тариф", dark: true, attrs: ` aria-expanded="false" aria-controls="${id}" data-tariffs-toggle`, pad: pad + "    " })}
${pad}  </div>`;
  } else if (p.action === "contact") {
    buy = `${pad}  <div class="prog__buy">
${format}
${pad}    <div class="prog__deal">
${btn({ cls: `btn${btnDark ? " btn--dark" : ""} prog__contact`, shape: "lg", label: "Написати менеджеру", dark: btnDark, attrs: orderAttr(p.title, "", "", streams), pad: pad + "      " })}
${pad}    </div>
${pad}  </div>`;
  } else if (p.action === "buy") {
    buy = `${pad}  <div class="prog__buy">
${format}
${pad}    <div class="prog__deal">${p.price ? `
${pad}      <p class="prog__price">${esc(p.price)}</p>` : ""}
${btn({ cls: `btn btn--sm${btnDark ? " btn--dark" : ""}`, shape: "sm", label: "Придбати", dark: btnDark, attrs: orderAttr(p.title, "", p.price, streams), pad: pad + "      " })}
${pad}    </div>
${pad}  </div>`;
  } else {
    buy = `${pad}  <div class="prog__buy">
${format}
${pad}  </div>`;
  }

  const article = `${pad}<article class="prog${hasTopics || hasTariffs ? " prog--topics" : ""}" data-reveal>
${info}${topics}
${buy}
${pad}</article>`;

  if (!hasTariffs) return article;

  const tariffs = p.tariffs
    .map(
      (t) => `${pad}    <div class="tariff">
${pad}      <div class="prog__info">
${pad}        <h5 class="prog__title">${rich(t.title)}</h5>
${pad}        <p class="prog__desc">${rich(t.desc)}</p>
${pad}      </div>
${pad}      <div class="tariff__buy">
${pad}        <p class="prog__price">${esc(t.price)}</p>
${btn({ cls: "btn btn--buy btn--dark", shape: "buy", label: "Придбати", dark: true, attrs: orderAttr(p.title, t.title, t.price, streams), pad: pad + "        " })}
${pad}      </div>
${pad}    </div>`
    )
    .join("\n");

  return `${article}
${pad}<div class="tariffs" id="${id}" data-tariffs>
${pad}  <div class="tariffs__inner">
${pad}    <div class="tariffs__list">
${tariffs}
${pad}    <div class="tariffs__foot">
${btn({ tag: "button", cls: "btn btn--sm tariffs__close", shape: "sm", label: "Згорнути", attrs: ` aria-controls="${id}" data-tariffs-close`, pad: pad + "      " })}
${pad}    </div>
${pad}    </div>
${pad}  </div>
${pad}</div>`;
}

const FOLDERS = [
  { key: "kids", tab: "tab-kids", h: "65", comment: "Дитяча стоматологія" },
  { key: "adult", tab: "tab-adult", h: "65", comment: "Доросла стоматологія" },
  { key: "biz", tab: "tab-biz", h: "66.5065", comment: "Стоматологічний бізнес", dark: true },
];

function folder(f, data) {
  return `        <!-- ${f.comment} -->
        <div class="folder folder--${f.key}">
          <div class="folder__tab">
            <picture><source media="(max-width: 767px)" srcset="assets/${f.tab}-m.svg" /><img src="assets/${f.tab}.svg" width="310" height="${f.h}" alt="" /></picture>
            <h3 class="folder__name">${esc(data.name)}</h3>
          </div>
          <div class="folder__panel">
            <div class="folder__inner">
${(data.items || []).map((p, i) => program(p, f.key, i, f.dark)).join("\n")}
            </div>
          </div>
        </div>`;
}

// ---------- structured data ----------

function jsonLd(c, base) {
  const id = absUrl(base, "#nisso");
  const courses = FOLDERS.flatMap((f) => c.programs.folders[f.key]?.items || []);
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Person",
      "@id": id,
      name: plain(c.hero.title).replace(/^./, (m) => m.toUpperCase()),
      alternateName: "Ніссо",
      jobTitle: "Дитяча лікарка-стоматологиня",
      url: base,
      image: absUrl(base, c.seo.ogImage),
      address: { "@type": "PostalAddress", addressLocality: "Одеса", addressCountry: "UA" },
      sameAs: (c.footer.contacts || []).map((x) => x.link).filter((l) => /^https?:/.test(l)),
      // the clinics she founded, linked to their own site
      worksFor: (c.footer.clinics || [])
        .filter((x) => /^https?:/.test(x.link || "") && !/google\.[a-z.]+\/maps/.test(x.link))
        .map((x) => ({ "@type": "Dentist", name: "nisso.dental.clinic", url: x.link, address: { "@type": "PostalAddress", addressLocality: "Одеса", addressCountry: "UA" } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Навчальні програми для стоматологів",
      itemListElement: courses.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "Course", name: plain(p.title), description: plain(p.desc), inLanguage: "uk", provider: { "@id": id },
          ...(upcomingStreams(p).length && {
            hasCourseInstance: upcomingStreams(p).map((st) => ({
              "@type": "CourseInstance", courseMode: "online", startDate: st.start, ...(st.end && { endDate: st.end }),
            })),
          }),
        },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: (c.faq.items || []).map((x) => ({
        "@type": "Question",
        name: plain(x.q),
        acceptedAnswer: { "@type": "Answer", text: plain(x.a) },
      })),
    },
  ];
  // "</" can't close the script tag from inside the JSON
  return JSON.stringify(data, null, 2).replace(/<\//g, "<\\/");
}

// ---------- shared bits ----------

function head(c, { title, description, path = "", extra = "" }) {
  const base = c.seo.siteUrl;
  const url = absUrl(base, path);
  const og = absUrl(base, c.seo.ogImage);
  return `<!doctype html>
<html lang="uk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${esc(url)}" />
  <meta name="theme-color" content="#0b0b0b" />
  <link rel="icon" href="assets/favicon.svg" type="image/svg+xml" />
  <link rel="apple-touch-icon" href="assets/apple-touch-icon.png" />

  <meta property="og:type" content="website" />
  <meta property="og:locale" content="uk_UA" />
  <meta property="og:site_name" content="Nisso" />
  <meta property="og:url" content="${esc(url)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${esc(og)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${esc(c.seo.ogImageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(og)}" />
${extra}`;
}

const SVG_DEFS = `  <!-- Shared button shapes -->
  <svg class="svg-defs" width="0" height="0" aria-hidden="true">
    <defs>
      <path id="btn-shape" d="M198 0C208.404 0 217.571 5.29672 222.952 13.3406C223.88 14.7281 226.12 14.7281 227.048 13.3406C232.429 5.29672 241.596 0 252 0C268.569 0 282 13.4315 282 30C282 46.5685 268.569 60 252 60C241.595 60 232.429 54.7029 227.048 46.6588C226.12 45.2712 223.88 45.2712 222.952 46.6588C217.571 54.7029 208.405 60 198 60H30C13.4315 60 0 46.5685 0 30C0 13.4315 13.4315 5.79834e-07 30 0H198Z" />
      <path id="btn-shape-md" d="M120 0C130.92 0 140.477 5.83515 145.723 14.5573C146.667 16.1253 149.333 16.1253 150.277 14.5573C155.523 5.83515 165.08 0 176 0C192.569 0 206 13.4315 206 30C206 46.5685 192.569 60 176 60C165.08 60 155.523 54.1646 150.277 45.4423C149.333 43.8742 146.667 43.8742 145.723 45.4423C140.477 54.1646 130.92 60 120 60H30C13.4315 60 0 46.5685 0 30C0 13.4315 13.4315 2.41598e-07 30 0H120Z" />
      <path id="btn-shape-buy" d="M90 0C100.92 0 110.477 5.83515 115.723 14.5573C116.667 16.1253 119.333 16.1253 120.277 14.5573C125.523 5.83515 135.08 0 146 0C162.569 0 176 13.4315 176 30C176 46.5685 162.569 60 146 60C135.08 60 125.523 54.1646 120.277 45.4423C119.333 43.8742 116.667 43.8742 115.723 45.4423C110.477 54.1646 100.92 60 90 60H30C13.4315 60 0 46.5685 0 30C0 13.4315 13.4315 0 30 0H90Z" />
      <path id="btn-shape-sm" d="M71 0C81.9202 0 91.4765 5.83515 96.7235 14.5573C97.6668 16.1253 100.333 16.1253 101.277 14.5573C106.523 5.83515 116.08 0 127 0C143.569 0 157 13.4315 157 30C157 46.5685 143.569 60 127 60C116.08 60 106.523 54.1646 101.277 45.4423C100.333 43.8742 97.6667 43.8742 96.7234 45.4423C91.4766 54.1646 81.9204 60 71 60H30C13.4315 60 0 46.5685 0 30C0 13.4315 13.4315 4.83195e-08 30 0H71Z" />
    </defs>
  </svg>`;

// the order popup: form, then "thank you"
function orderModal(c) {
  const f = c.form;
  const field = (name, label, type, auto) => `          <label class="field">
            <input class="field__input" name="${name}" type="${type}" autocomplete="${auto}" placeholder=" " required maxlength="200" />
            <span class="field__label">${esc(label)}</span>
            <span class="field__error" data-field-error></span>
          </label>`;
  return `  <!-- Заявка -->
  <div class="modal" data-modal hidden>
    <div class="modal__backdrop" data-modal-close></div>
    <div class="modal__dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
      <button class="modal__close" type="button" data-modal-close aria-label="Закрити"><span></span><span></span></button>

      <div class="modal__view" data-modal-view="form">
        <h2 class="modal__title" id="modal-title">${rich(f.title)}</h2>
        <p class="modal__order" data-order-label hidden></p>
        <p class="modal__text">${rich(f.text)}</p>
        <form class="lead" data-lead-form novalidate>
          <input type="hidden" name="program" />
          <input type="hidden" name="price" />
          <fieldset class="lead__streams" data-lead-streams hidden>
            <legend class="lead__streams-title">Потік</legend>
            <div class="lead__streams-list" data-lead-streams-list></div>
          </fieldset>
${field("name", f.nameLabel, "text", "name")}
${field("telegram", f.telegramLabel, "text", "off")}
${field("email", f.emailLabel, "email", "email")}
          <label class="lead__hp" aria-hidden="true">Company <input name="company" tabindex="-1" autocomplete="off" /></label>
          <p class="lead__error" data-lead-error role="alert"></p>
          <button class="btn btn--dark lead__submit" type="submit">
            <svg class="btn__bg" width="282" height="60" viewBox="0 0 282 60" aria-hidden="true">
              <use class="btn__shape" href="#btn-shape" />
            </svg>
            <span class="btn__label">${esc(f.button)}</span>
            <span class="lead__icon" aria-hidden="true">
              <img class="lead__arrow" src="assets/arrow-white.svg" width="24" height="24" alt="" />
              <svg class="lead__spinner" viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="9" /></svg>
              <svg class="lead__check" viewBox="0 0 24 24" width="24" height="24"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>
            </span>
          </button>
          <p class="lead__consent"><a href="/privacy" target="_blank" rel="noopener">${esc(f.consent)}</a></p>
        </form>
      </div>

      <div class="modal__view modal__thanks" data-modal-view="thanks" hidden>
        <!-- round logo (_sources/Версія для аватарки.svg) in olive: the ring draws itself, then the letters appear -->
        <svg class="modal__mark" viewBox="0 0 970 970" role="img" aria-label="nisso">
          <circle class="modal__mark-ring" cx="485" cy="485" r="473.2" fill="none" stroke="#838561" stroke-width="23.6" pathLength="1" transform="rotate(-90 485 485)" />
          <g class="modal__mark-letters" fill="#838561"><path d="M826.996 414.297C826.195 404.3 823.224 395.599 818.508 388.432C814.406 382.137 809.054 377.115 803.018 373.059C792.502 365.986 779.982 361.765 767.014 358.535C747.516 353.678 726.555 350.99 709.108 346.204C700.384 343.823 692.603 340.946 686.402 337.315C680.154 333.661 675.604 329.417 672.491 324.017C669.12 318.123 667.729 312.488 667.729 307.041C667.729 299.968 670.134 293.131 674.566 287C678.975 280.917 685.435 275.612 693.145 272.076C704.911 266.629 718.138 264.059 731.648 264.083H731.766C755.98 264.083 781.114 272.5 799.623 286.482C801.155 287.637 802.994 288.226 804.786 288.203C807.167 288.203 809.549 287.212 811.246 285.303L816.292 279.597C817.73 277.97 818.461 275.895 818.461 273.891C818.461 271.533 817.471 269.128 815.561 267.431C793.068 247.79 762.37 238.902 732.78 238.854C722.806 238.854 712.88 239.892 703.425 241.943C687.322 245.456 672.279 252.53 660.915 263.423C655.279 268.869 650.54 275.282 647.24 282.615C643.986 289.877 642.147 297.988 642.147 306.735V306.923C642.147 311.05 642.548 315.317 643.349 319.679C644.835 327.648 647.782 334.698 651.931 340.71C659.17 351.25 669.615 358.323 681.074 363.439C698.309 371.126 718.303 374.757 736.906 378.341C746.172 380.109 755.108 381.877 763.053 383.952C770.999 386.027 777.931 388.432 783.142 391.308C789.696 394.916 794.223 399.466 797.218 404.488C800.188 409.51 801.627 415.004 801.627 420.686C801.627 432.64 795.096 445.231 782.269 453.082C769.608 460.816 752.939 464.612 735.279 464.588C719.859 464.588 703.708 461.688 689.114 456.454C674.495 451.196 661.41 443.627 652.191 434.526L651.884 434.22L651.436 433.772L650.47 433.23H650.446L650.422 433.206C649.904 432.923 649.149 432.522 648.159 432.192C647.169 431.862 645.99 431.65 644.717 431.626H644.622C643.161 431.626 641.392 431.956 639.647 432.947H639.671L638.893 433.371L637.926 433.913L636.818 435.564C635.828 437.026 633.847 439.926 632.857 441.387C632.857 441.387 632.668 441.6 632.103 442.378C631.843 442.755 631.513 443.321 631.301 443.981C631.065 444.641 630.947 445.419 630.947 446.127C630.947 446.905 631.065 447.612 631.254 448.272C631.442 448.98 631.655 449.404 631.867 449.875C632.079 450.323 632.315 450.748 632.598 451.196C632.739 451.408 632.951 451.738 633.234 452.139C633.376 452.328 633.517 452.54 633.682 452.752C633.847 452.964 634.012 453.176 634.272 453.483C647.074 467.323 663.178 476.4 680.484 482.012C697.814 487.623 716.346 489.769 734.383 489.769C738.014 489.769 741.668 489.651 745.323 489.415C764.539 488.189 784.415 482.649 800.141 471.52C808.016 465.932 814.807 458.882 819.664 450.3C824.497 441.67 827.256 431.532 827.256 420.285C827.256 418.305 827.161 416.324 826.996 414.297Z"/><path d="M521.1 240.293H500.021L500.162 476.66C500.162 477.98 500.304 479.3 500.563 480.597C500.893 482.248 501.695 483.874 503.086 485.218C504.336 486.374 505.727 487.199 507.283 487.718C507.283 487.718 507.33 487.718 507.354 487.741C507.354 487.741 507.354 487.741 507.377 487.741C509.24 488.331 510.914 488.331 511.645 488.331H513.79C514.686 488.331 516.101 488.307 517.751 487.93L518.011 487.883L519.166 487.482L519.685 487.317L520.746 486.657L521.005 486.492L521.241 486.303C524.141 483.945 525.839 480.409 525.839 476.66V240.293H521.123H521.1Z"/><path d="M378.643 453.506C378.643 428.961 379.775 403.851 379.775 378.812C379.775 368.602 379.587 358.417 379.044 348.302C378.078 330.595 374.706 314.845 368.929 301.146C360.3 280.563 346.177 264.719 327.904 254.392C309.608 244.018 287.468 239.113 262.57 239.113C258.868 239.113 255.12 239.231 251.3 239.443C220.696 241.188 190.045 250.69 163.897 266.676V239.962H138.905V489.509H163.897V297.94C190.186 277.38 226.708 265.237 261.344 265.261C272.402 265.261 283.271 266.487 293.575 268.986C303.619 271.438 312.06 275.14 319.18 279.856C326.301 284.595 332.148 290.348 336.934 297.091C346.413 310.412 351.765 327.884 353.25 348.113V478.168C353.25 480.385 353.91 482.53 355.16 484.369C357.211 487.387 360.606 489.179 364.261 489.179H364.379L368.081 489.132C372.773 489.085 376.922 486.043 378.408 481.587L378.856 480.219L379.091 479.489V477.791C378.761 469.751 378.62 461.64 378.62 453.459L378.643 453.506Z"/><path d="M713.326 586.213C689.771 563.446 657.059 549.815 620.571 549.815C617.361 549.815 614.104 549.936 610.871 550.154C575.799 552.426 545.282 567.289 523.592 590.128C501.925 612.943 489.039 643.806 489.063 677.641V677.786V677.762C489.063 690.474 490.833 703.598 494.632 716.842C503.271 747.125 521.326 770.157 543.795 785.286C566.287 800.464 593.146 807.932 619.91 807.956C646.816 807.932 673.793 800.416 696.403 785.093C718.99 769.819 737.116 746.569 745.707 715.996C749.483 702.631 751.301 689.459 751.301 676.747C751.301 640.905 736.927 608.955 713.373 586.237L713.326 586.213ZM620.359 781.782C598.197 781.782 574.005 774.87 555.525 761.505C536.974 748.067 522.931 728.37 517.196 701.64C515.52 693.786 514.741 686.052 514.741 678.487C514.741 651.83 524.63 627.54 541.317 609.245C558.05 590.95 581.51 578.745 608.959 576.545C612.381 576.255 615.78 576.135 619.155 576.135C649.247 576.135 675.87 586.938 694.893 604.798C713.892 622.658 725.433 647.455 725.481 676.505C725.481 686.1 724.206 696.178 721.468 706.667C714.813 731.971 700.746 750.46 682.714 762.979C664.706 775.474 642.591 781.782 620.359 781.782Z"/><path d="M412.805 731.245C412.003 721.248 409.033 712.548 404.317 705.381C400.214 699.085 394.862 694.063 388.826 690.008C378.311 682.935 365.791 678.714 352.823 675.484C333.324 670.627 312.364 667.939 294.916 663.153C286.192 660.771 278.412 657.895 272.211 654.264C265.963 650.609 261.412 646.365 258.3 640.966C254.928 635.072 253.537 629.437 253.537 623.99C253.537 616.917 255.942 610.079 260.375 603.949C264.784 597.866 271.244 592.561 278.954 589.024C290.719 583.578 303.946 581.008 317.457 581.031H317.551C341.765 581.031 366.899 589.449 385.408 603.43C386.94 604.586 388.779 605.152 390.571 605.152C392.952 605.152 395.334 604.161 397.031 602.251L402.077 596.546C403.515 594.919 404.246 592.844 404.246 590.84C404.246 588.482 403.256 586.077 401.346 584.38C378.9 564.786 348.202 555.874 318.612 555.827C308.638 555.827 298.712 556.864 289.257 558.916C273.154 562.429 258.111 569.502 246.747 580.395C241.112 585.841 236.373 592.254 233.072 599.587C229.818 606.849 227.979 614.96 227.979 623.707V623.896C227.979 628.022 228.38 632.29 229.181 636.651C230.667 644.621 233.614 651.67 237.764 657.683C245.002 668.222 255.447 675.295 266.906 680.412C284.141 688.098 304.135 691.729 322.738 695.313C332.004 697.081 340.94 698.85 348.886 700.924C356.831 702.999 363.763 705.404 368.974 708.281C375.528 711.888 380.055 716.439 383.05 721.461C386.021 726.483 387.459 731.976 387.459 737.659C387.459 749.612 380.928 762.203 368.102 770.054C355.44 777.788 338.771 781.584 321.111 781.56C305.691 781.56 289.54 778.66 274.946 773.426C260.328 768.168 247.242 760.6 237.999 751.499L237.693 751.192L237.245 750.744L236.278 750.202H236.255L236.231 750.178C235.712 749.895 234.958 749.495 233.968 749.165C232.977 748.834 231.798 748.622 230.525 748.599H230.431C228.969 748.599 227.201 748.929 225.456 749.919H225.48L224.702 750.343L223.735 750.886L222.627 752.536C221.637 753.998 219.656 756.898 218.666 758.36C218.666 758.36 218.477 758.572 217.911 759.35C217.652 759.727 217.322 760.293 217.11 760.953C216.874 761.614 216.756 762.392 216.756 763.099C216.756 763.877 216.874 764.584 217.062 765.245C217.251 765.952 217.463 766.376 217.675 766.848C217.888 767.296 218.123 767.72 218.406 768.168C218.548 768.38 218.76 768.71 219.043 769.111C219.184 769.3 219.326 769.512 219.491 769.724C219.656 769.937 219.821 770.149 220.08 770.455C232.883 784.295 248.987 793.373 266.293 798.984C283.622 804.596 302.154 806.741 320.191 806.741C323.822 806.741 327.477 806.624 331.132 806.388C350.347 805.162 370.224 799.621 385.95 788.492C393.825 782.904 400.615 775.855 405.472 767.272C410.306 758.619 413.064 748.481 413.064 737.234C413.064 735.254 412.97 733.273 412.805 731.245Z"/></g>
        </svg>
        <h2 class="modal__title">${rich(f.thanksTitle)}</h2>
        <p class="modal__text">${rich(f.thanksText)}</p>
${btn({ tag: "button", cls: "btn btn--dark modal__done", shape: "lg", label: f.thanksButton, dark: true, attrs: " data-modal-close", pad: "        " })}
      </div>
    </div>
  </div>`;
}

const FOOTER_MARK = `    <svg class="footer__mark" viewBox="-42 -42 84 84" role="img" aria-label="nisso" data-mark>
      <defs>
        <linearGradient id="mark-fill" gradientUnits="userSpaceOnUse" x1="-42" y1="-42" x2="42" y2="42">
          <stop offset="0" stop-color="#a9b98a" />
          <stop offset="0.5" stop-color="#cfdcb0" />
          <stop offset="1" stop-color="#b7c399" />
        </linearGradient>
        <symbol id="mark-row1" overflow="visible"><g transform="translate(-27.82 -23.85)"><path d="M19.3747 17.2922C19.3747 15.3191 19.4661 13.3004 19.4661 11.2874C19.4661 10.4667 19.4509 9.64783 19.4071 8.83466C19.329 7.41122 19.0565 6.14502 18.5897 5.04376C17.8923 3.38902 16.7509 2.11527 15.2741 1.28506C13.7955 0.451054 12.0063 0.0567974 9.99413 0.0567974C9.695 0.0567974 9.39198 0.0662747 9.08334 0.0833342C6.61006 0.223598 4.13294 0.987471 2.01978 2.27259V0.125034H0V20.1866H2.01978V4.78598C4.14437 3.13313 7.09591 2.15697 9.89507 2.15887C10.7887 2.15887 11.6671 2.25743 12.4998 2.45835C13.3115 2.65547 13.9937 2.95307 14.5691 3.33216C15.1446 3.71315 15.6171 4.17564 16.0039 4.71774C16.7699 5.7887 17.2025 7.19322 17.3225 8.8195V19.2749C17.3225 19.4531 17.3759 19.6255 17.4769 19.7734C17.6426 20.016 17.917 20.1601 18.2123 20.1601H18.2219L18.521 20.1563C18.9003 20.1525 19.2356 19.908 19.3556 19.5497L19.3918 19.4398L19.4109 19.381V19.2446C19.3842 18.5982 19.3728 17.9462 19.3728 17.2885L19.3747 17.2922Z"/><path d="M30.8875 0.151763H29.1841L29.1955 19.1538C29.1955 19.2599 29.2069 19.3661 29.2279 19.4703C29.2546 19.603 29.3193 19.7338 29.4318 19.8418C29.5327 19.9347 29.6452 20.001 29.771 20.0428C29.771 20.0428 29.7747 20.0428 29.7766 20.0446C29.7766 20.0446 29.7766 20.0446 29.7786 20.0446C29.9291 20.0921 30.0644 20.0921 30.1234 20.0921H30.2969C30.3693 20.0921 30.4836 20.0901 30.6169 20.0598L30.6379 20.056L30.7313 20.0238L30.7732 20.0105L30.859 19.9574L30.8799 19.9442L30.8989 19.929C31.1333 19.7395 31.2705 19.4552 31.2705 19.1538V0.151763H30.8894H30.8875Z"/><path d="M55.609 14.1402C55.5444 13.3366 55.3042 12.6371 54.9232 12.0609C54.5916 11.5548 54.1591 11.1511 53.6709 10.8251C52.8211 10.2564 51.8095 9.91716 50.7615 9.6575C49.1856 9.267 47.4917 9.05094 46.0817 8.66618C45.3766 8.47474 44.7478 8.24347 44.2467 7.95155C43.7418 7.65776 43.374 7.3166 43.1225 6.88254C42.85 6.40865 42.7376 5.95562 42.7376 5.5178C42.7376 4.94916 42.9319 4.39947 43.2901 3.90665C43.6465 3.41762 44.1685 2.99114 44.7917 2.70682C45.7425 2.26897 46.8115 2.06237 47.9032 2.06426H47.9128C49.8697 2.06426 51.9009 2.74094 53.3966 3.86495C53.5206 3.95783 53.6693 4.00521 53.8138 4.00332C54.0067 4.00332 54.199 3.92371 54.3362 3.77018L54.744 3.31147C54.8601 3.18069 54.919 3.01389 54.919 2.85277C54.919 2.66323 54.8391 2.46989 54.6846 2.33342C52.8668 0.754498 50.3861 0.0399057 47.9947 0.0361148C47.1887 0.0361148 46.3865 0.119515 45.6224 0.284421C44.321 0.566845 43.1053 1.13548 42.1869 2.01119C41.7315 2.44904 41.3485 2.96461 41.0817 3.55409C40.8188 4.1379 40.6701 4.78994 40.6701 5.49313V5.50834C40.6701 5.84004 40.7025 6.18308 40.7673 6.53375C40.8874 7.17441 41.1255 7.74119 41.4609 8.22449C42.0459 9.07179 42.89 9.64041 43.8161 10.0517C45.2089 10.6696 46.8248 10.9616 48.3282 11.2496C49.077 11.3918 49.7992 11.534 50.4413 11.7008C51.0835 11.8676 51.6437 12.0609 52.0648 12.2922C52.5946 12.5822 52.9604 12.948 53.2021 13.3518C53.4423 13.7555 53.5584 14.1971 53.5584 14.6539C53.5584 15.6149 53.0308 16.6271 51.9943 17.2583C50.971 17.88 49.6239 18.1852 48.1967 18.1833C46.9505 18.1833 45.6453 17.9501 44.4658 17.5294C43.2844 17.1066 42.2269 16.4982 41.4818 15.7666L41.4571 15.7419L41.4209 15.7059L41.3428 15.6623H41.3408L41.339 15.6604C41.297 15.6377 41.2361 15.6055 41.156 15.5789C41.076 15.5523 40.9808 15.5353 40.8779 15.5334H40.8702C40.7521 15.5334 40.6092 15.56 40.4682 15.6395H40.47L40.4072 15.6737L40.3291 15.7173L40.2395 15.85C40.1595 15.9675 39.9994 16.2006 39.9194 16.3182C39.9194 16.3182 39.9042 16.3352 39.8584 16.3978C39.8375 16.4281 39.8108 16.4736 39.7936 16.5266C39.7746 16.5797 39.7651 16.6423 39.7651 16.6991C39.7651 16.7617 39.7746 16.8185 39.7898 16.8716C39.805 16.9285 39.8222 16.9626 39.8394 17.0005C39.8565 17.0365 39.8756 17.0706 39.8984 17.1066C39.9098 17.1237 39.927 17.1502 39.9499 17.1824C39.9613 17.1977 39.9727 17.2147 39.9861 17.2317C39.9994 17.2488 40.0127 17.2659 40.0337 17.2905C41.0684 18.4032 42.3698 19.1329 43.7684 19.584C45.1689 20.0351 46.6666 20.2077 48.1243 20.2077C48.4177 20.2077 48.7131 20.1981 49.0084 20.1792C50.5614 20.0806 52.1677 19.6352 53.4386 18.7406C54.075 18.2913 54.6237 17.7246 55.0162 17.0346C55.4072 16.3409 55.63 15.5258 55.63 14.6217C55.63 14.4625 55.6222 14.3032 55.609 14.1402Z"/></g></symbol>
        <symbol id="mark-row2" overflow="visible"><g transform="translate(-83.38 3.65)"><path d="M77.6264 14.5858C77.5618 13.7821 77.3216 13.0827 76.9406 12.5065C76.609 12.0004 76.1765 11.5966 75.6888 11.2706C74.839 10.702 73.8269 10.3627 72.779 10.103C71.2034 9.71259 69.5092 9.49648 68.0992 9.11172C67.3944 8.92028 66.7654 8.68901 66.2646 8.39709C65.7595 8.1033 65.3917 7.76214 65.1399 7.32808C64.8677 6.85419 64.7552 6.40121 64.7552 5.96334C64.7552 5.39468 64.9497 4.84502 65.3076 4.3522C65.6639 3.86317 66.1863 3.43669 66.8095 3.15237C67.7602 2.71452 68.8291 2.50791 69.9212 2.50981H69.9285C71.8856 2.50981 73.9167 3.18649 75.4124 4.3105C75.5364 4.40338 75.6851 4.44887 75.8297 4.44887C76.022 4.44887 76.2149 4.36925 76.352 4.21572L76.7598 3.75702C76.876 3.62623 76.9348 3.45943 76.9348 3.29832C76.9348 3.10877 76.8549 2.91544 76.7004 2.77896C74.8863 1.20383 72.4059 0.487349 70.0142 0.483558C69.208 0.483558 68.4061 0.56696 67.642 0.731862C66.3408 1.01429 65.1247 1.58292 64.2066 2.45863C63.751 2.89648 63.3679 3.41205 63.1014 4.00153C62.8381 4.58534 62.6899 5.23738 62.6899 5.9406V5.95576C62.6899 6.28746 62.722 6.63055 62.7866 6.98123C62.907 7.62188 63.145 8.18861 63.4803 8.67197C64.0652 9.51922 64.9098 10.0879 65.8357 10.4992C67.2284 11.1171 68.8444 11.409 70.3479 11.6971C71.0968 11.8393 71.8188 11.9815 72.461 12.1482C73.1032 12.315 73.6634 12.5084 74.0844 12.7396C74.6141 13.0296 74.9799 13.3954 75.2221 13.7992C75.4618 14.2029 75.5784 14.6445 75.5784 15.1013C75.5784 16.0623 75.0503 17.0745 74.014 17.7057C72.9908 18.3275 71.6433 18.6326 70.2165 18.6307C68.97 18.6307 67.6651 18.3976 66.4853 17.9768C65.3039 17.5541 64.2465 16.9457 63.4998 16.214L63.4745 16.1894L63.4388 16.1534L63.3605 16.1098H63.3584L63.3568 16.1079C63.3148 16.0851 63.2538 16.0529 63.1739 16.0263C63.0935 15.9998 62.9984 15.9828 62.8954 15.9808H62.8881C62.7698 15.9808 62.6269 16.0074 62.486 16.087H62.4876L62.4251 16.1211L62.3468 16.1647L62.2574 16.2974C62.177 16.4149 62.0173 16.6481 61.9369 16.7656C61.9369 16.7656 61.9216 16.7826 61.8759 16.8452C61.8549 16.8755 61.8286 16.921 61.8113 16.9741C61.7923 17.0272 61.7829 17.0897 61.7829 17.1466C61.7829 17.2091 61.7923 17.266 61.8076 17.3191C61.8228 17.3759 61.8396 17.41 61.857 17.4479C61.8743 17.484 61.8932 17.5181 61.9158 17.5541C61.9274 17.5712 61.9447 17.5977 61.9673 17.6299C61.9789 17.6451 61.9905 17.6621 62.0036 17.6792C62.0173 17.6963 62.0304 17.7133 62.0514 17.738C63.0862 18.8506 64.3874 19.5804 65.7863 20.0315C67.1863 20.4826 68.6841 20.6551 70.1419 20.6551C70.4351 20.6551 70.731 20.6456 71.0263 20.6266C72.5793 20.5281 74.1853 20.0826 75.4565 19.188C76.0929 18.7388 76.6416 18.172 77.0342 17.4821C77.4246 16.7864 77.6474 15.9714 77.6474 15.0673C77.6474 14.908 77.6401 14.7488 77.6264 14.5858Z"/><path d="M101.906 2.85456C100.004 1.06903 97.3631 -6.92498e-06 94.4175 -6.92498e-06C94.1584 -6.92498e-06 93.8951 0.0094704 93.6345 0.0265295C90.8029 0.204703 88.3387 1.37042 86.5877 3.16162C84.8387 4.95094 83.7982 7.37145 83.8003 10.0251V10.0365V10.0346C83.8003 11.0316 83.9432 12.0608 84.2496 13.0995C84.9475 15.4746 86.4048 17.2809 88.2189 18.4675C90.0346 19.6578 92.2035 20.2435 94.3639 20.2454C96.5364 20.2435 98.7142 19.6541 100.54 18.4523C102.363 17.2544 103.827 15.431 104.52 13.0332C104.825 11.985 104.972 10.952 104.972 9.95497C104.972 7.14399 103.811 4.63819 101.91 2.85645L101.906 2.85456ZM94.4002 18.1927C92.6113 18.1927 90.6579 17.6505 89.1659 16.6023C87.6682 15.5485 86.5346 14.0037 86.0716 11.9073C85.936 11.2913 85.8735 10.6847 85.8735 10.0914C85.8735 8.00076 86.6718 6.09579 88.0187 4.66094C89.3698 3.22607 91.2638 2.26886 93.48 2.09637C93.7564 2.07363 94.0307 2.06415 94.3029 2.06415C96.7324 2.06415 98.8818 2.91142 100.418 4.31217C101.951 5.71291 102.883 7.65767 102.887 9.936C102.887 10.6885 102.784 11.4789 102.563 12.3015C102.026 14.2861 100.89 15.7361 99.4347 16.718C97.9806 17.6979 96.1954 18.1927 94.4002 18.1927Z"/></g></symbol>
        <!-- the pen: centre lines of the letters, drawn stroke by stroke, reveal the fill -->
        <mask id="mark-pen" maskUnits="userSpaceOnUse" x="-42" y="-42" width="84" height="84">
          <g fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
            <g transform="translate(-27.82 -23.85)">
              <path pathLength="1" data-mark-stroke d="M1,0.3 L1,20.2" />
              <path pathLength="1" data-mark-stroke d="M1,4.8 C4,2.1 7,1.1 10.2,1.1 C14,1.1 16.7,2.9 17.6,5.6 C18.2,7.1 18.37,8.6 18.37,10 L18.37,20.2" />
              <path pathLength="1" data-mark-stroke d="M30.22,0.3 L30.22,20" />
              <path pathLength="1" data-mark-stroke d="M54.25,3.1 C52.4,1.7 50.2,1.05 47.95,1.05 C44.4,1.05 41.7,3.0 41.7,5.5 C41.7,8.6 45.3,9.6 48.5,10.3 C52.0,11.0 54.6,12.0 54.6,14.65 C54.6,17.3 51.8,19.2 48.2,19.2 C45.3,19.2 42.6,18.2 41.0,16.3" />
            </g>
            <g transform="translate(-83.38 3.65)">
              <path pathLength="1" data-mark-stroke d="M76.27,3.55 C74.42,2.15 72.22,1.5 69.97,1.5 C66.42,1.5 63.72,3.45 63.72,5.95 C63.72,9.05 67.32,10.05 70.52,10.75 C74.02,11.45 76.62,12.45 76.62,15.1 C76.62,17.75 73.82,19.65 70.22,19.65 C67.32,19.65 64.62,18.65 63.02,16.75" />
              <path pathLength="1" data-mark-stroke d="M94.4,1.03 A9.55,9.09 0 0,0 94.4,19.21 A9.55,9.09 0 0,0 94.4,1.03" />
            </g>
          </g>
        </mask>
      </defs>
      <!-- debossed base -->
      <g class="footer__mark-base">
        <circle r="40.6" fill="none" stroke="currentColor" stroke-width="0.7" />
        <use href="#mark-row1" fill="currentColor" />
        <use href="#mark-row2" fill="currentColor" />
      </g>
      <!-- green run: circle first, then the letters -->
      <circle class="footer__mark-ring" r="40.6" fill="none" stroke="url(#mark-fill)" stroke-width="0.7" pathLength="1" transform="rotate(-90)" data-mark-ring />
      <g mask="url(#mark-pen)">
        <use href="#mark-row1" fill="url(#mark-fill)" />
        <use href="#mark-row2" fill="url(#mark-fill)" />
      </g>
    </svg>`;

const linkItem = (x, pad) => {
  const href = safeUrl(x.link);
  const ext = /^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : "";
  return href ? `${pad}<li><a href="${esc(href)}"${ext}>${esc(x.text)}</a></li>` : `${pad}<li>${esc(x.text)}</li>`;
};

function footer(c) {
  const f = c.footer;
  return `  <footer class="footer">
${FOOTER_MARK}

    <div class="footer__col footer__col--name">
      <p class="footer__title">${esc(f.name)}</p>
      <p>${rich(f.role)}</p>
    </div>
    <div class="footer__col footer__col--clinics">
      <p class="footer__title">${esc(f.clinicsTitle)}</p>
      <ul>
${(f.clinics || []).map((x) => linkItem(x, "        ")).join("\n")}
      </ul>
    </div>
    <div class="footer__col footer__col--contacts">
      <p class="footer__title">${esc(f.contactsTitle)}</p>
      <ul>
${(f.contacts || []).map((x) => linkItem(x, "        ")).join("\n")}
      </ul>
    </div>
    <div class="footer__bar">
      <p>${esc(f.copyright)}</p>
${(f.nav || []).length ? `      <nav class="footer__nav" aria-label="Розділи сайту">
        <ul>
${f.nav.map((x) => linkItem(x, "          ")).join("\n")}
        </ul>
      </nav>` : ""}
      <a href="/privacy">${esc(c.privacy.title)}</a>
    </div>
  </footer>`;
}

// ---------- the landing page ----------

export function renderPage(c) {
  const base = c.seo.siteUrl;
  const h = c.hero;
  const img = (src) => esc(safeUrl(src));
  const portraits = c.about.portraits || [];
  const clinics = c.clinics.items || [];

  const clinicCard = (x, right) => `          <article class="clinic clinic--dim${right ? " clinic--right" : ""}">
            <div class="clinic__media"><img src="${img(x.image)}" alt="${esc(x.imageAlt)}" loading="lazy" decoding="async" /></div>
            <div class="clinic__card${x.showTeam ? "" : " clinic__card--compact"}">
              <h3 class="clinic__title">${rich(x.title)}</h3>
              <p class="clinic__desc">${rich(x.desc)}</p>
              <div class="clinic__team"${x.showTeam ? "" : " hidden"}>
                <span class="clinic__avatars" aria-hidden="true">
                  <img src="assets/team-1.webp" width="48" height="48" alt="" />
                  <img src="assets/team-2.webp" width="48" height="48" alt="" />
                  <img src="assets/team-2.webp" width="48" height="48" alt="" />
                  <img src="assets/team-2.webp" width="48" height="48" alt="" />
                </span>
                <p>${rich(x.team)}</p>
              </div>
            </div>
          </article>`;

  const ld = `
  <script type="application/ld+json">
${jsonLd(c, base)}
  </script>

  <link rel="preload" href="${img(h.image)}" as="image" media="(min-width: 768px)" />
  <link rel="preload" href="${img(h.imageMobile)}" as="image" media="(max-width: 767px)" />
  <link rel="preload" href="assets/fonts/averta.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="styles.css" />
  <noscript><style>.loader{display:none}body.is-loading{overflow:auto}[data-intro],[data-reveal],.hero__title .ch{opacity:1!important;transform:none!important;filter:none!important}.hero__fallback{display:block}.hero__title{visibility:visible!important}</style></noscript>
</head>`;

  return `${head(c, { title: c.seo.title, description: c.seo.description, extra: ld })}
<body class="is-loading">

${SVG_DEFS}

  <!-- Лоадер: цифри в лівому нижньому куті -->
  <div class="loader" aria-hidden="true">
    <span class="loader__num"><span data-counter>0</span>%</span>
  </div>

  <main>
    <!-- 1. Hero -->
    <section class="hero" data-hero data-hero-src="${img(h.image)}" data-hero-src-mobile="${img(h.imageMobile)}">
      <picture><source media="(max-width: 767px)" srcset="${img(h.imageMobile)}" /><img class="hero__fallback hero__fallback--blur" src="${img(h.image)}" alt="" aria-hidden="true" /></picture>
      <picture><source media="(max-width: 767px)" srcset="${img(h.imageMobile)}" /><img class="hero__fallback hero__fallback--sharp" src="${img(h.image)}" alt="${esc(h.imageAlt)}" /></picture>
      <canvas class="hero__canvas" data-hero-canvas aria-hidden="true"></canvas>
      <div class="hero__shade" aria-hidden="true"></div>

      <a class="hero__logo" href="#" data-intro aria-label="Nisso — на головну">
        <img src="assets/logo.svg" width="105" height="27.8636" alt="" />
      </a>

      <div class="hero__frame" data-frame aria-hidden="true">
        <span class="hero__cross">
          <img src="assets/corner-1.svg" width="19.5758" height="19.5758" alt="" class="hero__cross-a" />
          <img src="assets/corner-2.svg" width="19.5758" height="19.5758" alt="" class="hero__cross-b" />
        </span>
      </div>

      <p class="hero__label hero__label--left" data-intro>${rich(h.labelLeft)}</p>
      <p class="hero__label hero__label--right" data-intro>${rich(h.labelRight)}</p>

      <h1 class="hero__title" data-split-letters>${esc(h.title)}</h1>

      <p class="hero__text" data-fill-text data-intro>
        ${esc(h.text)}
      </p>

      <a class="btn hero__btn" href="#programs" data-intro>
        <svg class="btn__bg" width="282" height="60" viewBox="0 0 282 60" aria-hidden="true">
          <use class="btn__shape" href="#btn-shape" />
        </svg>
        <span class="btn__label">${esc(h.button)}</span>
        <img class="btn__arrow" src="assets/arrow.svg" width="24" height="24" alt="" />
      </a>
    </section>

    <!-- 2. Про мене -->
    <section class="about" id="about" data-about>
      <div class="about__emboss" data-emboss>
        <img class="about__emboss-img about__emboss-img--base" src="assets/emboss.webp" alt="" />
        <img class="about__emboss-img about__emboss-img--lit" src="assets/emboss.webp" alt="" data-emboss-lit />
        <div class="about__portrait" data-reveal data-portraits>
${portraits.map((p, i) => `          <img${i === 0 ? ' class="is-active"' : ""} src="${img(p.image)}" loading="lazy" decoding="async" alt="${i === 0 ? esc(c.about.portraitAlt) : ""}" />`).join("\n")}
        </div>
      </div>

      <h2 class="eyebrow about__eyebrow" data-reveal>
        <img src="assets/dot-dark.svg" width="8" height="8" alt="" />
        <span>${esc(c.about.eyebrow)}</span>
      </h2>

      <p class="about__lead" data-reveal data-fill-dark data-lead="${Number(c.about.leadWords) || 1}">
        ${esc(c.about.lead)}
      </p>
      <p class="about__note" data-reveal>
        ${rich(c.about.note)}
      </p>
    </section>

    <!-- 3. Мої клініки -->
    <section class="clinics" id="clinics" data-clinics>
      <div class="clinics__stage">
        <h2 class="eyebrow eyebrow--light clinics__eyebrow">
          <img src="assets/dot-light.svg" width="8" height="8" alt="" />
          <span>${esc(c.clinics.eyebrow)}</span>
        </h2>
        <div class="clinics__track" data-clinics-track>
          <article class="clinic">
            <div class="clinic__media"><img src="${img(c.clinics.introImage)}" alt="${esc(c.clinics.introImageAlt)}" loading="lazy" decoding="async" /></div>
            <img class="clinic__shade" src="assets/clinic-shade.svg" width="1634" height="905" alt="" aria-hidden="true" />
            <p class="clinic__text" data-fill-clinic>
              ${esc(c.clinics.introText)}
            </p>
          </article>
${clinics[0] ? clinicCard(clinics[0], false) : ""}
          <p class="clinics__years" data-clinics-years>${esc(c.clinics.years)}</p>
${clinics.slice(1).map((x) => clinicCard(x, true)).join("\n")}
        </div>
      </div>
    </section>

    <!-- 4. Як зі мною співпрацювати -->
    <section class="programs" id="programs">
      <div class="programs__head">
        <h2 class="eyebrow" data-reveal>
          <img src="assets/dot-dark.svg" width="8" height="8" alt="" />
          <span>${esc(c.programs.eyebrow)}</span>
        </h2>
        <p class="programs__lead" data-reveal data-fill-dark data-lead="${Number(c.programs.leadWords) || 1}" data-fill-end="0.12">
          ${esc(c.programs.lead)}
        </p>
        <p class="programs__note" data-reveal>
          ${rich(c.programs.note)}
        </p>
      </div>

      <div class="programs__stack">
        <!-- the folders that stop and wait; the dark one slides over them and they all leave with it -->
        <div class="programs__pinned">
${folder(FOLDERS[0], c.programs.folders.kids)}

${folder(FOLDERS[1], c.programs.folders.adult)}

        </div>

${folder(FOLDERS[2], c.programs.folders.biz)}
      </div>

      <div class="programs__more">
        <figure class="mentor" data-mentor>
          <img class="mentor__photo" src="${img(c.help.photo)}" alt="${esc(c.help.photoAlt)}" loading="lazy" decoding="async" />
          <img class="mentor__clip" src="assets/clip.webp" alt="" loading="lazy" decoding="async" />
          <span class="mentor__motto" role="img" aria-label="Я навчаю лише того, що щодня роблю сама.">
            <img class="mentor__line mentor__line--1" src="assets/motto-1.svg" width="287" height="80" alt="" />
            <img class="mentor__line mentor__line--2" src="assets/motto-2.svg" width="287" height="80" alt="" />
          </span>
        </figure>

        <div class="help" data-reveal>
          <h3 class="help__title">${rich(c.help.title)}</h3>
          <p class="help__text">${rich(c.help.text)}</p>
${btn({ cls: "btn help__btn", shape: "lg", label: c.help.button, attrs: ' data-order=""', pad: "          " })}
        </div>
      </div>
    </section>

    <!-- 5. Популярні питання -->
    <section class="faq" id="faq">
      <h2 class="eyebrow eyebrow--light" data-reveal>
        <img src="assets/dot-light.svg" width="8" height="8" alt="" />
        <span>${esc(c.faq.eyebrow)}</span>
      </h2>
      <div class="faq__list" data-faq>
${(c.faq.items || [])
  .map(
    (x, i) => `        <details class="faq__item${i === 0 ? " is-open" : ""}"${i === 0 ? " open" : ""} data-reveal>
          <summary class="faq__q">
            <span>${esc(x.q)}</span>
            <img src="assets/arrow-white.svg" width="24" height="24" alt="" />
          </summary>
          <div class="faq__a"><div><p>${rich(x.a)}</p></div></div>
        </details>`
  )
  .join("\n")}
      </div>
    </section>

    <!-- 6. Блог -->
    <section class="blog" id="blog" data-blog>
      <h2 class="eyebrow eyebrow--light" data-reveal>
        <img src="assets/dot-light.svg" width="8" height="8" alt="" />
        <span>${esc(c.blog.eyebrow)}</span>
      </h2>
      <div class="blog__viewport">
        <div class="blog__row" data-blog-row>
${(c.blog.items || [])
  .map(
    (x) => `          <a class="blog__item" href="${esc(safeUrl(x.link) || "#")}" target="_blank" rel="noopener" aria-label="Відео з блогу">
            <video data-src="${img(x.video)}" data-poster="${img(x.poster)}" muted loop playsinline preload="none" aria-hidden="true"></video>
          </a>`
  )
  .join("\n")}
        </div>
      </div>
    </section>
  </main>

${footer(c)}

${orderModal(c)}

  <script src="main.js" defer></script>
</body>
</html>
`;
}

// ---------- privacy policy ----------

export function renderPrivacy(c) {
  const p = c.privacy;
  const paras = String(p.body || "")
    .split(/\n\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => `      <p>${rich(x)}</p>`)
    .join("\n");
  const extra = `  <meta name="robots" content="noindex, follow" />
  <link rel="preload" href="assets/fonts/averta.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="styles.css" />
</head>`;
  return `${head(c, { title: `${p.title} — Nisso`, description: plain(p.title), path: "privacy", extra })}
<body class="doc">
  <main class="doc__main">
    <a class="doc__back" href="/">← На головну</a>
    <h1 class="doc__title">${esc(p.title)}</h1>
    <div class="doc__body">
${paras}
    </div>
  </main>
</body>
</html>
`;
}

export function renderSitemap(c, updated) {
  const base = c.seo.siteUrl;
  const day = (updated ? new Date(updated) : new Date()).toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${esc(absUrl(base, ""))}</loc>
    <lastmod>${day}</lastmod>
    <changefreq>monthly</changefreq>
  </url>
</urlset>
`;
}

export function renderRobots(c) {
  return `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${absUrl(c.seo.siteUrl, "sitemap.xml")}
`;
}
