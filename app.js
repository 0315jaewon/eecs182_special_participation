/* EECS182 EC Directory — Special Participation D
 * Loads: special_participation_d_raw.json
 * UI upgrades added here:
 * - Show author name (parsed from Ed header inside raw_text)
 * - Show post number (#NNN) as a visible chip
 * - Remove "Special Participation D" prefix from displayed titles (case-insensitive)
 * - Clean raw_text for summary/modal to remove redundant Ed UI header (title/#/author/time/STAR WATCH/VIEWS)
 */

const DATA_FILE = "./special_participation_d_raw.json";

const LS_THEME   = "eecs182_ec_theme";
const LS_VIEW    = "eecs182_ec_view";
const LS_SIDEBAR = "eecs182_ec_sidebar";

// Tag inference (cheap + effective; you can replace later)
const TAG_RULES = [
  { tag: "Muon", re: /\bmuon\b/i },
  { tag: "MuP", re: /\bmup\b/i },
  { tag: "SOAP", re: /\bsoap\b/i },
  { tag: "Scaling", re: /\bscal(e|ing)\b|\bscaling laws?\b/i },
  { tag: "Optimization", re: /\boptim(izer|ization)\b|\bsgd\b|\badam\b|\blion\b/i },
  { tag: "Experiments", re: /\bexperiment\b|\bresults?\b|\bablations?\b|\bbenchmark\b/i },
  { tag: "Implementation", re: /\bimplementation\b|\bcode\b|\brepo\b|\bscript\b|\bpipeline\b/i },
  { tag: "Resources", re: /\bpaper\b|\barxiv\b|\bblog\b|\bnotes\b|\btutorial\b/i },
  { tag: "Questions", re: /\bquestion\b|\bconfused\b|\bwhy\b|\bhow do\b/i },
];

function $(id) { return document.getElementById(id); }
function safeStr(x) { return (x == null) ? "" : String(x); }

function norm(s) {
  return safeStr(s)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function escapeHtml(s) {
  return safeStr(s)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function escapeRegExp(s) {
  return safeStr(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ---------------- NEW: title cleanup + author/post# extraction ---------------- */

function stripSpdPrefix(title) {
  // Remove ONLY if it starts with "Special Participation D" (any case),
  // optionally followed by ":" or dash variants.
  return safeStr(title)
    .replace(/^\s*special\s+participation\s+d\s*[:\-–—]?\s*/i, "")
    .trim();
}

function extractPostNumberFromText(text) {
  const s = safeStr(text);
  const matches = [...s.matchAll(/#\s*(\d{1,7})\b/g)];
  return matches.length ? matches[matches.length - 1][1] : "";
}

function stripTrailingPostNumberFromTitle(title, postNo) {
  let t = safeStr(title).trim();
  if (!t) return t;
  if (postNo) {
    const re = new RegExp(`\\s*#\\s*${escapeRegExp(postNo)}\\b\\s*$`);
    t = t.replace(re, "");
  } else {
    t = t.replace(/\s*#\s*\d+\b\s*$/, "");
  }
  return t.trim();
}

function extractAuthorFromRawText(rawText, titleFull) {
  // We try to find a window near the title, then match patterns like:
  // "N Nicolas Rault-Wang 2 weeks ago in Curiosity"
  const full = safeStr(rawText).replace(/\s+/g, " ").trim();
  const title = safeStr(titleFull).replace(/\s+/g, " ").trim();

  let window = full.slice(0, 650);
  if (title) {
    const lo = full.toLowerCase();
    const tlo = title.toLowerCase();
    const pos = lo.lastIndexOf(tlo);
    if (pos !== -1) window = full.slice(pos, Math.min(full.length, pos + 850));
  }

  // Handles: "A Abdelaziz Mohamed 22 hours ago in ..."
  // Handles: "J Joe Berry Last month in ..."
  const re = /\b(?:#\s*\d+\s*)?[A-Z]\s+([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,6})\s+(?:\d+\s+(?:minute|hour|day|week|month|year)s?\s+ago|Last\s+(?:week|month|year)|Yesterday|Today)\s+in\b/;
  const m = window.match(re);
  if (m) return m[1].trim();

  // Fallback: sometimes content might include "by Name"
  const re2 = /\bby\s+([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,6})\b/i;
  const m2 = window.match(re2);
  if (m2) return m2[1].trim();

  return "";
}

function cleanEdUiHeader(rawText, titleFull) {
  // Goal: make raw_text usable:
  // remove left-pane junk, then remove redundant header (title/#/author/time/STAR WATCH/VIEWS).
  let t = safeStr(rawText).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const title = safeStr(titleFull).replace(/\s+/g, " ").trim();

  // If the title appears multiple times (left list + thread), keep from the last occurrence.
  if (title) {
    const lo = t.toLowerCase();
    const tlo = title.toLowerCase();
    const pos = lo.lastIndexOf(tlo);
    if (pos !== -1) t = t.slice(pos).trim();
  }

  // If it starts with the title, remove it
  if (title && t.toLowerCase().startsWith(title.toLowerCase())) {
    t = t.slice(title.length).trim();
  }

  // The most reliable marker: everything after "VIEWS" is usually the student's actual content.
  const mViews = t.match(/\bVIEWS\b/i);
  if (mViews && typeof mViews.index === "number") {
    t = t.slice(mViews.index + mViews[0].length).trim();
  }

  // Extra cleanup (in case "VIEWS" wasn't present, or partial extraction):
  // Strip STAR/WATCH tokens that often appear in the UI header.
  t = t.replace(/\bSTAR\b|\bWATCH\b/gi, "").trim();

  // Strip a leading "post header line" if it remains:
  // "#503 N Name 2 weeks ago in Curiosity ..."
  t = t.replace(
    /^\s*(?:#\d+\s*)?[A-Z]\s+[A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,6}\s+(?:\d+\s+(?:minute|hour|day|week|month|year)s?\s+ago|Last\s+(?:week|month|year)|Yesterday|Today)\s+in\s+\w+\s*/i,
    ""
  ).trim();

  // Final collapse
  t = t.replace(/\s+/g, " ").trim();
  return t;
}

function summarizeText(text) {
  const cleaned = safeStr(text).replace(/\s+/g, " ").trim();
  if (!cleaned) return "No text extracted (open the post link to view on Ed).";
  return cleaned.slice(0, 320) + (cleaned.length > 320 ? "…" : "");
}

/* ---------------- Existing helpers ---------------- */

function tokenizeQueryForFilter(q) {
  return norm(q).split(" ").map(x => x.trim()).filter(Boolean);
}

function tokenizeQueryForHighlight(q) {
  const toks = safeStr(q).trim().split(/\s+/).map(t => t.trim()).filter(Boolean);
  const uniq = [...new Set(toks)].filter(t => t.length >= 2);
  uniq.sort((a,b) => b.length - a.length);
  return uniq.slice(0, 6);
}

function highlightHtml(text, tokens) {
  const base = escapeHtml(text);
  if (!tokens || tokens.length === 0) return base;

  let out = base;
  for (const t of tokens) {
    const re = new RegExp(escapeRegExp(t), "ig");
    out = out.replace(re, (m) => `<mark class="mark">${m}</mark>`);
  }
  return out;
}

function isGithubUrl(url) {
  return /https?:\/\/(www\.)?github\.com\//i.test(url);
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function classifyLink(url) {
  const u = safeStr(url);
  if (isGithubUrl(u)) return { label: "GitHub", icon: "🐙", cls: "linkpill--gh" };
  if (/arxiv\.org/i.test(u)) return { label: "arXiv", icon: "📄", cls: "linkpill--paper" };
  if (/\.pdf(\?|#|$)/i.test(u)) return { label: "PDF", icon: "📎", cls: "linkpill--paper" };
  if (/docs\.google\.com/i.test(u)) return { label: "Google Doc", icon: "📝", cls: "linkpill--doc" };
  if (/colab\.research\.google\.com/i.test(u)) return { label: "Colab", icon: "⚙️", cls: "linkpill--doc" };
  if (/(youtube\.com|youtu\.be)/i.test(u)) return { label: "Video", icon: "▶", cls: "" };
  return { label: "Link", icon: "↗", cls: "" };
}

function linkCount(post) {
  return (post.links || []).length;
}

function inferTags(post) {
  const hay = `${post.title}\n${post.text}\n${(post.links||[]).map(x=>x.url).join("\n")}`;
  const tags = new Set();
  for (const rule of TAG_RULES) {
    if (rule.re.test(hay)) tags.add(rule.tag);
  }
  tags.add("Special Participation D");
  return [...tags].sort((a,b)=>a.localeCompare(b));
}

function computeFeaturedScore(post) {
  let score = 0;
  const t = `${post.title}\n${post.text}`;
  const links = post.links || [];
  if (/\bresults?\b|\bbenchmark\b|\bablations?\b/i.test(t)) score += 3;
  if (/\bcode\b|\brepo\b|\bgithub\b/i.test(t)) score += 2;
  if (links.some(l => isGithubUrl(l.url))) score += 3;
  if (/\barxiv\b|\bpaper\b/i.test(t)) score += 1;
  if (t.length > 1200) score += 1;
  if (score > 10) score = 10;
  return score;
}

function downloadText(filename, text) {
  const blob = new Blob([text], {type: "application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ---------------- State ---------------- */

let RAW = [];
let POSTS = [];
let POST_BY_ID = new Map();
let ACTIVE_TAGS = new Set();
let TOAST_TIMER = null;

const SCROLL_LOCKS = new Set();

/* ---------------- UI helpers ---------------- */

function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.dataset.show = "true";
  if (TOAST_TIMER) clearTimeout(TOAST_TIMER);
  TOAST_TIMER = setTimeout(() => {
    el.dataset.show = "false";
  }, 1500);
}

function lockScroll(key) {
  SCROLL_LOCKS.add(key);
  document.body.style.overflow = "hidden";
}

function unlockScroll(key) {
  SCROLL_LOCKS.delete(key);
  if (SCROLL_LOCKS.size === 0) document.body.style.overflow = "";
}

async function copyToClipboard(text) {
  const t = safeStr(text);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(t);
      toast("Copied link.");
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = t;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    toast("Copied link.");
    return true;
  } catch {
    toast("Copy failed.");
    return false;
  }
}

function setTheme(theme) {
  const t = (theme === "light") ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  localStorage.setItem(LS_THEME, t);
  toast(t === "light" ? "Light theme" : "Dark theme");
}

function toggleTheme() {
  const cur = document.documentElement.dataset.theme || "dark";
  setTheme(cur === "dark" ? "light" : "dark");
}

function setView(view) {
  const v = (view === "list") ? "list" : "grid";
  $("list").dataset.view = v;
  localStorage.setItem(LS_VIEW, v);
  toast(v === "list" ? "List view" : "Grid view");
}

function toggleView() {
  const cur = $("list").dataset.view || "grid";
  setView(cur === "grid" ? "list" : "grid");
}

function isMobile() {
  return window.matchMedia && window.matchMedia("(max-width: 980px)").matches;
}

function setSidebar(mode) {
  const m = (mode === "collapsed") ? "collapsed" : "open";
  document.documentElement.dataset.sidebar = m;
  localStorage.setItem(LS_SIDEBAR, m);
}

function openDrawer() {
  document.documentElement.dataset.drawer = "open";
  const b = $("drawerBackdrop");
  if (b) b.hidden = false;
  lockScroll("drawer");
}

function closeDrawer() {
  document.documentElement.dataset.drawer = "closed";
  const b = $("drawerBackdrop");
  if (b) b.hidden = true;
  unlockScroll("drawer");
}

function toggleFiltersUI() {
  if (isMobile()) openDrawer();
  else {
    const cur = document.documentElement.dataset.sidebar || "open";
    setSidebar(cur === "collapsed" ? "open" : "collapsed");
  }
}

function updateSearchClear() {
  const q = $("q");
  const btn = $("btnClearSearch");
  if (!q || !btn) return;
  btn.hidden = !(safeStr(q.value).trim().length > 0);
}

function openModal(id, lockKey) {
  const m = $(id);
  if (!m) return;
  closeDrawer();
  m.hidden = false;
  lockScroll(lockKey);
  const closeBtn = m.querySelector("[data-close='true']");
  if (closeBtn) closeBtn.focus();
}

function closeModal(id, lockKey) {
  const m = $(id);
  if (!m) return;
  m.hidden = true;
  unlockScroll(lockKey);
}

/* ---------------- Tags ---------------- */

function buildTagIndex(posts) {
  const counts = new Map();
  for (const p of posts) {
    for (const tag of p.tags) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a,b)=>{
    if (a[0] === "Special Participation D") return 1;
    if (b[0] === "Special Participation D") return -1;
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0]);
  });
}

function renderTags(tagCounts) {
  const box = $("tagBox");
  box.innerHTML = "";
  for (const [tag, count] of tagCounts) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "tag";
    el.dataset.tag = tag;
    el.dataset.active = ACTIVE_TAGS.has(tag) ? "true" : "false";
    el.textContent = `${tag} (${count})`;
    el.onclick = () => {
      if (ACTIVE_TAGS.has(tag)) ACTIVE_TAGS.delete(tag);
      else ACTIVE_TAGS.add(tag);
      renderAll();
    };
    box.appendChild(el);
  }
}

function updateTagActives() {
  const box = $("tagBox");
  if (!box) return;
  for (const el of box.querySelectorAll(".tag")) {
    const tag = el.dataset.tag || "";
    el.dataset.active = ACTIVE_TAGS.has(tag) ? "true" : "false";
  }
}

/* ---------------- Filtering / sorting ---------------- */

function matchesFilters(p) {
  const qTokens = tokenizeQueryForFilter($("q").value);
  const onlyFeatured = $("onlyFeatured").checked;
  const hasGithub = $("hasGithub").checked;
  const hasAttachments = $("hasAttachments").checked;

  if (onlyFeatured && !p.featured.is_featured) return false;

  if (hasGithub) {
    const gh = (p.links || []).some(l => isGithubUrl(l.url));
    if (!gh) return false;
  }

  if (hasAttachments) {
    if ((p.links || []).length === 0) return false;
  }

  if (ACTIVE_TAGS.size > 0) {
    for (const t of ACTIVE_TAGS) {
      if (!p.tags.includes(t)) return false;
    }
  }

  if (qTokens.length > 0) {
    const hay = norm([
      p.title_full,
      p.title,
      p.author,
      p.post_no ? `#${p.post_no}` : "",
      p.summary,
      p.text,
      (p.links||[]).map(x=>x.url).join("\n")
    ].join("\n"));

    for (const tok of qTokens) {
      if (!hay.includes(tok)) return false;
    }
  }

  return true;
}

function sortPosts(arr) {
  const mode = $("sort").value;
  const copy = [...arr];

  if (mode === "title_asc") {
    copy.sort((a,b)=>a.title.localeCompare(b.title));
  } else if (mode === "title_desc") {
    copy.sort((a,b)=>b.title.localeCompare(a.title));
  } else if (mode === "links_desc") {
    copy.sort((a,b)=>linkCount(b) - linkCount(a));
  } else {
    copy.sort((a,b)=>{
      const ds = (b.featured.score - a.featured.score);
      if (ds !== 0) return ds;
      return linkCount(b) - linkCount(a);
    });
  }
  return copy;
}

/* ---------------- Rendering ---------------- */

function renderActiveFilters() {
  const box = $("activeFilters");
  const chips = [];

  const qRaw = safeStr($("q").value).trim();
  if (qRaw) chips.push({ key: "q", label: `Search:`, value: qRaw });

  if ($("onlyFeatured").checked) chips.push({ key: "onlyFeatured", label: "Filter:", value: "Featured only" });
  if ($("hasGithub").checked) chips.push({ key: "hasGithub", label: "Filter:", value: "Has GitHub" });
  if ($("hasAttachments").checked) chips.push({ key: "hasAttachments", label: "Filter:", value: "Has links" });

  for (const t of ACTIVE_TAGS) chips.push({ key: `tag:${t}`, label: "Tag:", value: t });

  if (chips.length === 0) { box.innerHTML = ""; return; }

  const chipHtml = chips.map(c => `
    <button class="afchip" type="button" data-clear="${escapeHtml(c.key)}" title="Remove">
      <span><b>${escapeHtml(c.label)}</b> ${escapeHtml(c.value)}</span>
      <span class="afchip__x" aria-hidden="true">×</span>
    </button>
  `).join("");

  const clearAll = `<button class="afchip afchip--clear" type="button" data-clear="__all">Clear all</button>`;
  box.innerHTML = chipHtml + clearAll;

  box.onclick = (e) => {
    const btn = e.target.closest("[data-clear]");
    if (!btn) return;
    const key = btn.getAttribute("data-clear");

    if (key === "__all") {
      $("q").value = "";
      $("onlyFeatured").checked = false;
      $("hasGithub").checked = false;
      $("hasAttachments").checked = false;
      ACTIVE_TAGS.clear();
      updateSearchClear();
      renderAll();
      return;
    }

    if (key === "q") $("q").value = "";
    else if (key === "onlyFeatured") $("onlyFeatured").checked = false;
    else if (key === "hasGithub") $("hasGithub").checked = false;
    else if (key === "hasAttachments") $("hasAttachments").checked = false;
    else if (key && key.startsWith("tag:")) ACTIVE_TAGS.delete(key.slice(4));

    updateSearchClear();
    renderAll();
  };
}

function openTextModal(postId) {
  const p = POST_BY_ID.get(postId);
  if (!p) return;

  const bits = [];
  if (p.title) bits.push(p.title);
  if (p.post_no) bits.push(`#${p.post_no}`);
  if (p.author) bits.push(`— ${p.author}`);

  $("textTitle").textContent = bits.join(" ");
  $("textBody").textContent = p.text || "";
  $("textOpen").href = p.url || "#";

  openModal("textModal", "text");
}

function renderCard(p, hiTokens) {
  const hasLinks = (p.links || []).length > 0;
  const hasGH = (p.links || []).some(l => isGithubUrl(l.url));

  const badges = [];
  if (p.post_no) badges.push(`<span class="badge badge--post">Post #${escapeHtml(p.post_no)}</span>`);
  if (p.featured.is_featured) badges.push(`<span class="badge badge--feat">Featured · ${p.featured.score}/10</span>`);
  if (hasLinks) badges.push(`<span class="badge badge--link">Links · ${p.links.length}</span>`);
  if (hasGH) badges.push(`<span class="badge badge--gh">GitHub</span>`);

  const titleHtml = highlightHtml(p.title || "Untitled", hiTokens);
  const summaryHtml = highlightHtml(p.summary || "", hiTokens);

  const metaRow = `
    <div class="card__metaRow">
      ${p.author ? `<span class="metaChip" title="Author">👤 ${escapeHtml(p.author)}</span>` : ``}
      ${p.post_no ? `<span class="metaChip" title="Ed post number">🧵 #${escapeHtml(p.post_no)}</span>` : ``}
    </div>
  `;

  const tagHtml = p.tags
    .filter(t => t !== "Special Participation D")
    .slice(0, 12)
    .map(t => `<button class="smalltag" type="button" data-tag-chip="${escapeHtml(t)}">${escapeHtml(t)}</button>`)
    .join("");

  const links = Array.isArray(p.links) ? p.links : [];
  const shownLinks = links.slice(0, 6);
  const linksHtml = shownLinks.map(l => {
    const url = escapeHtml(l.url);
    const dom = escapeHtml(getDomain(l.url) || "");
    const info = classifyLink(l.url);

    const labelRaw = safeStr(l.label).trim();
    const label =
      (labelRaw && labelRaw !== l.url && labelRaw.length <= 42)
        ? labelRaw
        : info.label;

    return `
      <a class="linkpill ${info.cls}" target="_blank" rel="noopener" href="${url}">
        <span class="linkpill__icon" aria-hidden="true">${escapeHtml(info.icon)}</span>
        <span class="linkpill__text">${escapeHtml(label)}</span>
        <span class="linkpill__dom">${dom}</span>
      </a>
    `;
  }).join("");

  const moreCount = links.length - shownLinks.length;
  const morePill = moreCount > 0
    ? `<a class="linkpill linkpill--more" target="_blank" rel="noopener" href="${escapeHtml(p.url)}">+${moreCount} more</a>`
    : "";

  const pct = Math.max(0, Math.min(100, Math.round((p.featured.score || 0) * 10)));

  return `
    <article class="card">
      <div class="card__headline">
        <h3 class="card__title">
          <a target="_blank" rel="noopener" href="${escapeHtml(p.url)}">${titleHtml}</a>
        </h3>
        <div class="card__actions">
          <a class="iconbtn" target="_blank" rel="noopener" href="${escapeHtml(p.url)}" title="Open post" aria-label="Open post">↗</a>
          <button class="iconbtn" type="button" data-copy="${escapeHtml(p.url)}" title="Copy link" aria-label="Copy link">⧉</button>
          <button class="iconbtn" type="button" data-open-text="${escapeHtml(p.id)}" title="View extracted text" aria-label="View extracted text">≡</button>
        </div>
      </div>

      ${metaRow}

      <div class="card__url">
        <a target="_blank" rel="noopener" href="${escapeHtml(p.url)}">${escapeHtml(p.url)}</a>
      </div>

      <div class="card__badges">${badges.join("")}</div>

      <div class="score" title="Featured score: ${p.featured.score}/10">
        <div class="score__fill" style="--pct:${pct}%"></div>
      </div>

      <div class="card__body">
        <p class="summary">${summaryHtml}</p>
        ${tagHtml ? `<div class="smalltags">${tagHtml}</div>` : ``}
        ${(linksHtml || morePill) ? `<div class="linkpills">${linksHtml}${morePill}</div>` : ``}
      </div>
    </article>
  `;
}

function renderAll() {
  const filtered = POSTS.filter(matchesFilters);
  const sorted = sortPosts(filtered);

  $("mTotal").textContent = String(POSTS.length);
  $("mShown").textContent = String(sorted.length);
  $("mFeatured").textContent = String(POSTS.filter(p => p.featured.is_featured).length);

  updateTagActives();
  renderActiveFilters();
  updateSearchClear();

  const list = $("list");
  const hiTokens = tokenizeQueryForHighlight($("q").value);

  if (sorted.length === 0) {
    list.innerHTML = `
      <div class="empty">
        <b>No results</b><br/>
        Try removing a filter, clearing tags, or using fewer keywords.
      </div>
    `;
    return;
  }

  list.innerHTML = sorted.map(p => renderCard(p, hiTokens)).join("");

  list.onclick = async (e) => {
    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      await copyToClipboard(copyBtn.getAttribute("data-copy"));
      return;
    }

    const textBtn = e.target.closest("[data-open-text]");
    if (textBtn) {
      openTextModal(textBtn.getAttribute("data-open-text"));
      return;
    }

    const tagBtn = e.target.closest("[data-tag-chip]");
    if (tagBtn) {
      const t = tagBtn.getAttribute("data-tag-chip");
      if (!t) return;
      if (ACTIVE_TAGS.has(t)) ACTIVE_TAGS.delete(t);
      else ACTIVE_TAGS.add(t);
      renderAll();
      return;
    }
  };
}

/* ---------------- Data load ---------------- */

async function load() {
  const status = $("dataStatus");
  try {
    status.textContent = `Loading ${DATA_FILE} …`;

    const res = await fetch(DATA_FILE, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${DATA_FILE}`);
    RAW = await res.json();

    POSTS = (RAW || []).map((x, idx) => {
      const url = safeStr(x.url);
      const title_full = safeStr(x.title);
      const raw_text_full = safeStr(x.raw_text);
      const links = Array.isArray(x.links) ? x.links : [];

      // Post # from title/raw_text
      const post_no = extractPostNumberFromText(title_full) || extractPostNumberFromText(raw_text_full);

      // Author from raw_text near title
      const author = extractAuthorFromRawText(raw_text_full, title_full);

      // Display title: remove "Special Participation D ..." prefix + remove trailing "#NNN"
      const title_no_prefix = stripSpdPrefix(title_full);
      const title = stripTrailingPostNumberFromTitle(title_no_prefix, post_no);

      // Clean the clunky Ed header; this becomes the "real" text we show/search/summarize
      const text = cleanEdUiHeader(raw_text_full, title_full);
      const summary = summarizeText(text);

      // Enrich tags + featured score based on cleaned text
      const tags = inferTags({ title, text, links });
      const score = computeFeaturedScore({ title, text, links });

      const featured = {
        score,
        is_featured: score >= 8,
        reason:
          score >= 8
            ? (isGithubUrl((links.find(l=>isGithubUrl(l.url))||{}).url || "")
                ? "Has GitHub repo + substantive content."
                : "Substantive content / results / resources.")
            : ""
      };

      return {
        id: `d-${idx+1}`,
        url,

        // NEW fields
        title_full,
        title,
        author,
        post_no,

        // NEW: cleaned
        text,
        summary,

        links,
        tags,
        featured
      };
    });

    POST_BY_ID = new Map(POSTS.map(p => [p.id, p]));

    const total = POSTS.length;
    const feat = POSTS.filter(p => p.featured.is_featured).length;
    status.textContent = `Loaded ${total} posts • Featured: ${feat} • File: ${DATA_FILE}`;

    // Tags once (stable UI)
    renderTags(buildTagIndex(POSTS));

    // Wire UI
    $("q").addEventListener("input", () => renderAll());
    $("onlyFeatured").addEventListener("change", () => renderAll());
    $("hasGithub").addEventListener("change", () => renderAll());
    $("hasAttachments").addEventListener("change", () => renderAll());
    $("sort").addEventListener("change", () => renderAll());

    $("btnClearSearch").addEventListener("click", () => {
      $("q").value = "";
      $("q").focus();
      renderAll();
    });

    $("btnExport").addEventListener("click", () => {
      const filtered = sortPosts(POSTS.filter(matchesFilters));
      downloadText("special_participation_d_filtered.json", JSON.stringify(filtered, null, 2));
      toast(`Exported ${filtered.length} posts.`);
    });

    // Theme + view
    const savedTheme = localStorage.getItem(LS_THEME);
    if (savedTheme) document.documentElement.dataset.theme = savedTheme;
    else {
      const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
      document.documentElement.dataset.theme = prefersLight ? "light" : "dark";
    }

    const savedView = localStorage.getItem(LS_VIEW) || "grid";
    $("list").dataset.view = (savedView === "list") ? "list" : "grid";

    const savedSidebar = localStorage.getItem(LS_SIDEBAR);
    if (savedSidebar) document.documentElement.dataset.sidebar = savedSidebar;

    $("btnTheme").addEventListener("click", toggleTheme);
    $("btnView").addEventListener("click", toggleView);

    $("btnFilters").addEventListener("click", toggleFiltersUI);
    $("drawerBackdrop").addEventListener("click", closeDrawer);

    const openHelp = () => openModal("helpModal", "help");
    $("btnHelp").addEventListener("click", openHelp);
    $("btnHelp2").addEventListener("click", openHelp);

    for (const id of ["helpModal", "textModal"]) {
      const m = $(id);
      m.addEventListener("click", (e) => {
        const close = e.target.closest("[data-close='true']");
        const backdrop = e.target.classList.contains("modal__backdrop");
        if (close || backdrop) {
          if (id === "helpModal") closeModal("helpModal", "help");
          if (id === "textModal") closeModal("textModal", "text");
        }
      });
    }

    // Back to top
    const btnTop = $("btnTop");
    const onScroll = () => {
      const show = window.scrollY > 700;
      btnTop.dataset.show = show ? "true" : "false";
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    btnTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const isK = (e.key || "").toLowerCase() === "k";
      if ((e.ctrlKey || e.metaKey) && isK) {
        e.preventDefault();
        $("q").focus();
        return;
      }

      if (e.key === "Escape") {
        if (!$("textModal").hidden) { closeModal("textModal", "text"); return; }
        if (!$("helpModal").hidden) { closeModal("helpModal", "help"); return; }

        if (document.documentElement.dataset.drawer === "open") { closeDrawer(); return; }

        if (document.activeElement === $("q")) {
          $("q").value = "";
          renderAll();
          return;
        }
      }
    });

    window.addEventListener("resize", () => {
      if (!isMobile()) closeDrawer();
    });

    renderAll();

  } catch (e) {
    console.error(e);
    const msg = safeStr(e && (e.message || e));
    const hint = /failed to fetch/i.test(msg)
      ? "If you opened index.html via file://, your browser may block fetch(). Try serving the folder (e.g., `python -m http.server`)."
      : "";
    status.textContent = `Failed to load data: ${msg}${hint ? " — " + hint : ""}`;
  }
}

load();
