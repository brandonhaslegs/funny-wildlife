"use strict";

const FILTERS = [
  { key: "all", slug: "", label: "Everything" },
  { key: "overall", slug: "overall", label: "Overall winner" },
  { key: "awards", slug: "categories", label: "Category winners" },
  { key: "hc", slug: "highly-commended", label: "Highly commended" },
];

const $ = (sel) => document.querySelector(sel);
const yearButton = $("#year-button");
const yearLabel = $("#year-label");
const yearsOverlay = $("#years");
const yearGrid = $("#year-grid");
const gallery = $("#gallery");
const viewer = $("#viewer");

let years = [];          // newest first
const byYear = new Map();
let view = null;         // { year, filter } currently rendered
let slides = [];         // { year, entry, i } in on-screen order
let current = -1;        // index into slides while the viewer is open
let openedFromList = false;

// marks the page as scrolled, so the year pill can dim (style.css)
const markScrolled = () => document.documentElement.toggleAttribute("data-scrolled", window.scrollY > 0);
addEventListener("scroll", markScrolled, { passive: true });
markScrolled();

/* ---------- helpers ---------- */

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "style") node.style.cssText = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(c));
  }
  return node;
}

function groupOf(entry) {
  const kinds = entry.awards.map((a) => a.kind);
  if (kinds.includes("overall")) return "overall";
  if (kinds.every((k) => k === "hc")) return "hc";
  return "awards";
}

function awardText(entry) {
  return entry.awards.map((a) => a.label).join(" · ");
}

function titleOf(entry, i = 0) {
  return entry.photos[i].title || entry.title || "";
}

function altOf(entry, i = 0) {
  const t = entry.photos[i].title || entry.title;
  return t ? `“${t}” by ${entry.photographer}` : `Photo by ${entry.photographer}`;
}

function photoHash(year, entry, i = 0) {
  return `#${year}/p/${entry.id}` + (i > 0 ? `/${i + 1}` : "");
}

function listHash(year, filter) {
  const slug = FILTERS.find((f) => f.key === filter).slug;
  return `#${year}` + (slug ? `/${slug}` : "");
}

function img(entry, i, opts = {}) {
  const p = entry.photos[i];
  const node = el("img", {
    src: p.src,
    width: p.w,
    height: p.h,
    alt: altOf(entry, i),
    loading: opts.eager ? "eager" : "lazy",
    decoding: "async",
    fetchpriority: opts.eager ? "high" : null,
  });
  node.addEventListener("error", () => node.classList.add("broken"), { once: true });
  // hidden (over a softly pulsing placeholder) until fully loaded and decoded, then it fades in
  if (!node.complete) {
    node.classList.add("pending");
    node.addEventListener("load", () => {
      (node.decode ? node.decode() : Promise.resolve()).catch(() => {}).then(() => node.classList.remove("pending"));
    }, { once: true });
    node.addEventListener("error", () => node.classList.remove("pending"), { once: true });
  }
  return node;
}

/* ---------- rendering ---------- */

function renderNav() {
  const cur = view.year;
  if (!yearGrid.children.length) buildYearGrid();
  for (const a of yearGrid.children) {
    if (a.dataset.year === String(cur)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("#years-all").toggleAttribute("aria-current", cur === "all");
  yearLabel.textContent = cur === "all" ? "All years" : String(cur);
  closeYears();
}

// caption: title and photographer on the left, award (or year) on the right
function oneLine(entry, extra, title = entry.title) {
  const name = entry.url
    ? el("a", { href: entry.url, target: "_blank", rel: "noopener" }, entry.photographer)
    : entry.photographer;
  // early years often have no titles: then the photographer's name stands alone
  const left = title
    ? [el("span", { class: "title" }, title), el("span", { class: "by" }, name)]
    : [el("span", { class: "title" }, name)];
  return el("figcaption", {},
    el("span", { class: "left" }, left),
    extra ? el("span", { class: "right" }, extra) : null);
}

function card(year, entry, { label = true, showYear = false } = {}) {
  slides.push(...entry.photos.map((_, i) => ({ year, entry, i })));
  const n = entry.photos.length;
  const p = entry.photos[0];
  const extra = showYear ? String(year) : label ? awardText(entry) : null;
  return el(
    "figure",
    { class: "card", style: `--r:${(p.w / p.h).toFixed(4)}`, "data-key": `${year}/${entry.id}` },
    el("a", { href: photoHash(year, entry), class: "card-link" }, img(entry, 0),
      n > 1 ? el("span", { class: "count" }, `${n} photos`) : null),
    oneLine(entry, extra)
  );
}

// a plain line arrow, drawn so it looks the same in every font
function arrowIcon(dir) {
  const span = el("span", { class: "icon-wrap", "aria-hidden": "true" });
  const d = dir === "left" ? "M19 12H5M11 6l-6 6 6 6" : "M5 12h14M13 6l6 6-6 6";
  span.innerHTML = `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return span;
}

function grid(cards) {
  return el("div", { class: "grid" }, cards);
}

function section(title, ...children) {
  return el("section", { class: "group" }, el("h2", { class: "group-title" }, title), ...children);
}

function hero(year, entry) {
  slides.push(...entry.photos.map((_, i) => ({ year, entry, i })));
  const n = entry.photos.length;
  return el(
    "figure",
    { class: "hero", style: `--r:${(entry.photos[0].w / entry.photos[0].h).toFixed(4)}`, "data-key": `${year}/${entry.id}` },
    el("a", { href: photoHash(year, entry), class: "card-link" }, img(entry, 0, { eager: true }),
      n > 1 ? el("span", { class: "count" }, `${n} photos`) : null),
    oneLine(entry, awardText(entry))
  );
}

function renderYear(y, filter) {
  const out = [el("h1", { class: "visually-hidden" }, `${y.year} winners`)];
  const want = (g) => filter === "all" || filter === g;
  const overall = y.entries.filter((e) => groupOf(e) === "overall");
  const awards = y.entries.filter((e) => groupOf(e) === "awards");
  const hc = y.entries.filter((e) => groupOf(e) === "hc");

  if (want("overall")) overall.forEach((e) => out.push(hero(y.year, e)));
  if (want("awards") && awards.length) {
    const runnersUp = awards.every((e) => e.awards.every((a) => a.kind === "runnerup"));
    out.push(section(runnersUp ? "Runners-Up" : "Category Winners", grid(awards.map((e) => card(y.year, e)))));
  }
  if (want("hc") && hc.length) {
    out.push(section("Highly Commended", grid(hc.map((e) => card(y.year, e, { label: false })))));
  }


  const idx = years.indexOf(y);
  const newer = years[idx - 1], older = years[idx + 1];
  out.push(el("nav", { class: "pager", "aria-label": "Other years" },
    older ? el("a", { href: listHash(older.year, "all"), class: "older" }, arrowIcon("left"), String(older.year)) : null,
    newer ? el("a", { href: listHash(newer.year, "all"), class: "newer" }, String(newer.year), arrowIcon("right")) : null));
  return out;
}

function renderAll(filter) {
  const first = years[years.length - 1].year, last = years[0].year;
  const head = el("h1", { class: "visually-hidden" }, `All winners, ${first}–${last}`);

  if (filter === "overall") {
    const cards = years.flatMap((y) => y.entries.filter((e) => groupOf(e) === "overall").map((e) => card(y.year, e, { showYear: true })));
    return [head, el("section", { class: "group" }, grid(cards))];
  }
  const out = [head];
  for (const y of years) {
    const entries = y.entries.filter((e) => filter === "all" || groupOf(e) === filter);
    if (!entries.length) continue;
    out.push(el("section", { class: "group" },
      el("h2", { class: "group-title year-title" }, el("a", { href: listHash(y.year, filter) }, String(y.year))),
      grid(entries.map((e) => card(y.year, e, { label: !(filter === "hc") })))));
  }
  return out;
}

function renderList(year, filter) {
  view = { year, filter };
  slides = [];
  renderNav();
  gallery.replaceChildren(...(year === "all" ? renderAll(filter) : renderYear(byYear.get(year), filter)));
  const f = FILTERS.find((x) => x.key === filter);
  const what = year === "all" ? "All years" : `${year} winners`;
  document.title = `${what}${filter !== "all" ? ` · ${f.label}` : ""} · Funny Wildlife`;
}

/* ---------- viewer ---------- */

function showSlide(idx) {
  current = idx;
  const { year, entry, i } = slides[idx];
  const vImg = $("#v-img");
  const missing = $("#v-missing");
  missing.hidden = true;
  vImg.hidden = false;
  vImg.removeAttribute("src");
  vImg.alt = altOf(entry, i);
  vImg.width = entry.photos[i].w;
  vImg.height = entry.photos[i].h;
  vImg.src = entry.photos[i].src;
  vImg.classList.toggle("pending", !vImg.complete);
  viewer.classList.toggle("loading", !vImg.complete);

  const y = byYear.get(year);
  // the same caption as on the page: title and photographer left, award right
  const where = entry.photos.length > 1 ? ` · ${i + 1} of ${entry.photos.length}` : "";
  $("#v-caption").replaceChildren(oneLine(entry, awardText(entry) + where, titleOf(entry, i)));
  if (viewer.open) layoutViewer();
  $("#v-missing-link").href = y.story || y.source;
  $("#v-count").textContent = `${idx + 1} of ${slides.length}`;
  $("#v-prev").disabled = $("#v-next").disabled = slides.length < 2;
  // a button that just got disabled drops focus; keep it inside the viewer
  if (viewer.open && (!viewer.contains(document.activeElement) || document.activeElement.disabled)) viewer.focus();

  // warm the neighbours
  for (const n of [idx - 1, idx + 1]) {
    if (slides[n]) new Image().src = slides[n].entry.photos[slides[n].i].src;
  }
}

function openViewer(idx) {
  if (closing) return;
  const opening = !viewer.open;
  showSlide(idx);
  if (opening) {
    viewer.showModal();
    viewer.focus();
    layoutViewer();
    if (openedFromList) animateOpen();
  }
}

// wraps around: past the last photo comes the first again, and the other way
function step(d) {
  if (slides.length < 2) return;
  const n = (current + d + slides.length) % slides.length;
  const s = slides[n];
  history.replaceState(null, "", photoHash(s.year, s.entry, s.i));
  showSlide(n);
}

function closeViewer() {
  if (!viewer.open) return;
  if (openedFromList) {
    history.back(); // hashchange closes the dialog
  } else {
    history.replaceState(null, "", listHash(view.year, view.filter));
    dismiss();
  }
}

async function dismiss() {
  if (!viewer.open || closing) return;
  closing = true;
  let cardImg = null;
  try {
    cardImg = await animateClose();
  } finally {
    viewer.close();
    for (const a of [viewer, vPhoto, vBar, vControls].flatMap((n) => n.getAnimations())) a.cancel();
    if (cardImg) cardImg.style.visibility = "";
    vPhoto.style.transformOrigin = "";
    vPhoto.removeAttribute("src");
    openedFromList = false;
    closing = false;
    // don't leave the photo focused (no focus ring after closing)
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
}

/* ---------- open / close animation: the photo grows out of its spot on the page and back ---------- */

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const vBar = $(".v-bar");
const vMain = $(".v-main");
const vControls = $(".v-controls");
let closing = false;

// the photo on the page for this slide, if it's on screen (a portfolio only shows its first photo)
function cardImage(slide) {
  if (!slide || slide.i !== 0) return null;
  const img = gallery.querySelector(`[data-key="${CSS.escape(`${slide.year}/${slide.entry.id}`)}"] .card-link img`);
  if (!img) return null;
  const r = img.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < innerHeight ? img : null;
}

// the transform that puts the viewer's photo exactly over `from` (the photo on the page)
function flyFrom(from) {
  const to = photoRect();
  const box = vPhoto.getBoundingClientRect();
  vPhoto.style.transformOrigin = `${to.left - box.left}px ${to.top - box.top}px`;
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`;
}

function animateOpen() {
  const img = reduceMotion.matches ? null : cardImage(slides[current]);
  if (!img) return;
  const start = flyFrom(img.getBoundingClientRect());
  img.style.visibility = "hidden";
  const fly = vPhoto.animate([{ transform: start }, { transform: "none" }], { duration: 380, easing: EASE });
  viewer.animate([{ backgroundColor: "rgb(12 12 11 / 0)" }, { backgroundColor: "rgb(12 12 11)" }], { duration: 380, easing: "ease-out" });
  for (const n of [vBar, vControls]) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 200, fill: "backwards" });
  fly.finished.catch(() => {}).finally(() => {
    img.style.visibility = "";
    vPhoto.style.transformOrigin = "";
  });
}



// returns the page photo it flew back to (hidden until the viewer is closed), or null
async function animateClose() {
  const s = slides[current];
  const fig = s && gallery.querySelector(`[data-key="${CSS.escape(`${s.year}/${s.entry.id}`)}"]`);
  if (fig) fig.scrollIntoView({ block: "nearest" });
  if (reduceMotion.matches) return null;
  const img = cardImage(s);
  if (!img) {
    await viewer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished.catch(() => {});
    return null;
  }
  const end = flyFrom(img.getBoundingClientRect());
  img.style.visibility = "hidden";
  const fly = vPhoto.animate([{ transform: "none" }, { transform: end }], { duration: 300, easing: EASE, fill: "forwards" });
  viewer.animate([{ backgroundColor: "rgb(12 12 11)" }, { backgroundColor: "rgb(12 12 11 / 0)" }], { duration: 300, easing: "ease-in", fill: "forwards" });
  for (const n of [vBar, vControls]) n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" });
  await fly.finished.catch(() => {});
  return img;
}

$("#v-prev").addEventListener("click", () => step(-1));
$("#v-next").addEventListener("click", () => step(1));
$("#v-close").addEventListener("click", closeViewer);
viewer.addEventListener("cancel", (e) => { e.preventDefault(); closeViewer(); });
// arrow keys work whatever has focus, as long as the viewer is open
document.addEventListener("keydown", (e) => {
  if (!viewer.open || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
});
// show the viewer photo only once it's fully loaded and decoded (and still the photo we asked for)
$("#v-img").addEventListener("load", () => {
  const vImg = $("#v-img"), src = vImg.src;
  (vImg.decode ? vImg.decode() : Promise.resolve()).catch(() => {}).then(() => {
    if (vImg.src !== src) return;
    vImg.classList.remove("pending");
    viewer.classList.remove("loading");
  });
});
$("#v-img").addEventListener("error", () => {
  $("#v-img").classList.remove("pending");
  viewer.classList.remove("loading");
  if (!$("#v-img").getAttribute("src")) return;
  $("#v-img").hidden = true;
  $("#v-missing").hidden = false;
});

// swipe between photos on touch screens
let touchX = null, touchY = null;
$("#v-stage").addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) { touchX = null; return; }
  touchX = e.touches[0].clientX; touchY = e.touches[0].clientY;
}, { passive: true });
$("#v-stage").addEventListener("touchend", (e) => {
  if (touchX == null) return;
  const dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY;
  touchX = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
});

/* ---------- where the photo sits in the viewer ---------- */

const vFrame = $(".v-frame");
const vPhoto = $("#v-img");

// where the photo actually sits inside its frame (the frame is bigger; the photo is letterboxed)
function photoRect() {
  const r = vFrame.getBoundingClientRect();
  const p = slides[current].entry.photos[slides[current].i];
  const k = Math.min(r.width / p.w, r.height / p.h);
  const width = p.w * k, height = p.h * k;
  return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, width, height };
}

// clicks in the viewer: the buttons do their thing; a click anywhere else, photo included, closes it
viewer.addEventListener("click", (e) => {
  if (e.target.closest("button, a")) return;
  closeViewer();
});
// the viewer caption is at least as wide as the photo above it, like captions on the page
function fitCaption() {
  if (!slides[current]) return;
  $("#v-caption").style.setProperty("--w", `${Math.round(photoRect().width)}px`);
}

// the photo area is exactly as tall as the photo, so photo and caption sit together as one block,
// centred on the screen, with no empty band between them
function layoutViewer() {
  if (!viewer.open || !slides[current]) return;
  const p = slides[current].entry.photos[slides[current].i];
  // the space above the pinned buttons
  const W = viewer.clientWidth, H = vMain.clientHeight;
  const inset = parseFloat(getComputedStyle(vFrame).top) || 12;
  for (let pass = 0; pass < 2; pass++) {           // twice: the caption's width can change its height
    const k = Math.min((W - 2 * inset) / p.w, (H - vBar.offsetHeight - inset) / p.h);
    viewer.style.setProperty("--stage-h", `${Math.floor(p.h * k + inset)}px`);
    viewer.style.setProperty("--pw", `${p.w * k}px`);
    viewer.style.setProperty("--ph", `${p.h * k}px`);
    fitCaption();
  }
}

window.addEventListener("resize", () => { if (viewer.open) layoutViewer(); });

/* ---------- year picker: full screen, one tile per year ---------- */

// a year's photos, overall winner first (the first photo of each entry)
function yearPhotos(y) {
  const order = { overall: 0, awards: 1, hc: 2 };
  return y.entries.slice().sort((a, b) => order[groupOf(a)] - order[groupOf(b)]).map((e) => e.photos[0]);
}

// a tile takes its winner photo's own shape, so nothing is cropped
function yearTile(href, label, key, photos) {
  const srcs = photos.map((p) => p.src);
  const a = el("a", { href, class: "year-tile", "data-year": key, style: `--r:${(photos[0].w / photos[0].h).toFixed(4)}` });
  a.append(
    el("img", { class: "base", src: srcs[0], alt: "", loading: "lazy", decoding: "async" }),
    el("img", { class: "cycle", alt: "", "aria-hidden": "true" }),
    el("img", { class: "cycle", alt: "", "aria-hidden": "true" }),
    el("span", { class: "year-label" }, label));
  a.photos = srcs;
  return a;
}

function buildYearGrid() {
  yearGrid.replaceChildren(...years.map((y) => yearTile(listHash(y.year, "all"), String(y.year), String(y.year), yearPhotos(y))));
}

// hovering a tile fades through the year's photos, one at a time; leaving fades back to the winner
function startCycle(tile) {
  if (reduceMotion.matches || tile.cycleTimer || tile.photos.length < 2) return;
  const layers = [...tile.querySelectorAll("img.cycle")];
  let k = 0, which = 0;
  const next = () => {
    k = (k + 1) % tile.photos.length;
    const layer = layers[which], other = layers[1 - which];
    which = 1 - which;
    layer.src = tile.photos[k];
    (layer.decode ? layer.decode() : Promise.resolve()).then(() => {
      if (!tile.cycleTimer) return;
      // the incoming photo goes on top of the outgoing one (always below the year number)
      layer.style.zIndex = "2";
      other.style.zIndex = "1";
      layer.classList.add("on");
      setTimeout(() => { if (tile.cycleTimer) other.classList.remove("on"); }, 650);
    }).catch(() => {});
  };
  tile.cycleTimer = setInterval(next, 1400);
  tile.cycleFirst = setTimeout(next, 250);
}

function stopCycle(tile) {
  clearInterval(tile.cycleTimer);
  clearTimeout(tile.cycleFirst);
  tile.cycleTimer = null;
  tile.querySelectorAll("img.cycle").forEach((l) => l.classList.remove("on"));
}

function openYears() {
  if (!yearGrid.children.length) buildYearGrid();
  yearsOverlay.showModal();
  // the screen itself takes focus, so Close doesn't open with a focus ring around it
  yearsOverlay.focus();
  yearButton.setAttribute("aria-expanded", "true");
}

function closeYears() {
  if (yearsOverlay.open) yearsOverlay.close();
}

yearsOverlay.addEventListener("close", () => {
  yearButton.setAttribute("aria-expanded", "false");
  yearGrid.querySelectorAll(".year-tile").forEach(stopCycle);
});
yearButton.addEventListener("click", openYears);
$("#years-close").addEventListener("click", closeYears);
// picking a year closes the screen; picking the one you're already on takes you back to its top
function pickYear(key) {
  closeYears();
  if (view && String(view.year) === key) window.scrollTo(0, 0);
}
yearGrid.addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (a) pickYear(a.dataset.year);
});
$("#years-all").addEventListener("click", () => pickYear("all"));
yearGrid.addEventListener("pointerover", (e) => {
  const t = e.target.closest(".year-tile");
  if (t && e.pointerType !== "touch") startCycle(t);
});
yearGrid.addEventListener("pointerout", (e) => {
  const t = e.target.closest(".year-tile");
  if (t && !t.contains(e.relatedTarget)) stopCycle(t);
});
yearGrid.addEventListener("focusin", (e) => { const t = e.target.closest(".year-tile"); if (t) startCycle(t); });
yearGrid.addEventListener("focusout", (e) => { const t = e.target.closest(".year-tile"); if (t) stopCycle(t); });

gallery.addEventListener("click", (e) => {
  const a = e.target.closest("a.card-link");
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) openedFromList = true;
});

/* ---------- routing ---------- */

function parseHash() {
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, "")).split("/").filter(Boolean);
  const latest = years[0].year;
  let year = parts[0] === "all" ? "all" : byYear.has(Number(parts[0])) ? Number(parts[0]) : latest;
  if (parts[1] === "p" && year !== "all") {
    return { year, photo: { id: parts[2], i: Math.max(0, (Number(parts[3]) || 1) - 1) } };
  }
  const f = FILTERS.find((x) => x.slug && x.slug === parts[1]);
  return { year, filter: f ? f.key : year === "all" ? "overall" : "all" };
}

function findSlide(year, id, i) {
  return slides.findIndex((s) => s.year === year && s.entry.id === id && s.i === i);
}

function route() {
  const r = parseHash();
  if (r.photo) {
    let idx = findSlide(r.year, r.photo.id, r.photo.i);
    if (idx === -1) {
      renderList(r.year, "all");
      idx = findSlide(r.year, r.photo.id, r.photo.i);
    }
    if (idx === -1) { history.replaceState(null, "", listHash(r.year, "all")); route(); return; }
    openViewer(idx);
    return;
  }
  dismiss();
  if (!view || view.year !== r.year || view.filter !== r.filter) {
    const changedYear = view && view.year !== r.year;
    renderList(r.year, r.filter);
    if (changedYear) window.scrollTo(0, 0);
  }
}

fetch("data/winners.json")
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((data) => {
    years = data.years.slice().sort((a, b) => b.year - a.year);
    years.forEach((y) => byYear.set(y.year, y));
    window.addEventListener("hashchange", route);
    route();
  })
  .catch(() => {
    gallery.replaceChildren(el("p", { class: "note" }, "The winners list didn't load. Try reloading the page."));
  });
