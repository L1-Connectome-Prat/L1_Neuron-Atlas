// Neuron Explorer: search every neuron, list it with its Level 1 input and
// output bars, and draw the chosen neurons and their synapses in 3D.

import * as THREE from "three";
import { TrackballControls }    from "three/addons/controls/TrackballControls.js";
import { LineSegments2 }        from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial }         from "three/addons/lines/LineMaterial.js";


// ---------------------------------------------------------------------------
// Constants

const DATA        = "data";
const PAGE        = 20;
const MAX_SUGGEST = 60;
const $           = (id) => document.getElementById(id);

const KINDS = { l: "Lineage", c: "Class", t: "Type", i: "Instance", m: "Moniker", n: "Neuron", all: "Search" };
const KIND_RANK = { l: 0, c: 1, t: 2, i: 3, m: 4, n: 5 };

// Neuron colors leave out the reds and greens of the synapse dots
const NEURON_COLORS = ["#3b4a6b", "#4363d8", "#911eb4", "#469990", "#f032e6", "#9a6324", "#42d4f4", "#808000"];
const INPUT_COLOR   = "#1f9e48";
const OUTPUT_COLOR  = "#e0352b";
const BRAIN_COLOR   = "#9aa0a8";
const KEY_SAMPLE    = "#6b7484";
const BRAIN_OPACITY = 0.1;
const COMP_OPACITY  = 0.18;
const LINE_WIDTH    = 1.5;
const DOT_SIZE      = 3;
const CAM_DIST      = 800;

// Columns of the list; those with a value get a filter menu in their header
const COLS = [
  { key: "eye",     label: "" },
  { key: "id",      label: "bodyId" },
  { key: "lineage", label: "Lineage",    value: (n) => n.lineage.name },
  { key: "hemi",    label: "Hemisphere", value: (n) => (n.hemi === "L" ? "Left" : "Right") },
  { key: "class",   label: "Class",      value: (n) => (n.cat === "S" ? "SU" : n.cls) },
  { key: "type",    label: "Type",       value: (n) => n.type },
  { key: "inst",    label: "Instance",   value: (n) => n.inst },
  { key: "moniker", label: "Moniker",    value: (n) => n.moniker },
  { key: "bars",    label: "Inputs · Outputs" },
];
const FILTER_COLS = COLS.filter((c) => c.value);

const VIEWS = {
  frontal: { dir: [0, 0, -1], up: [0, -1, 0], axes: [0, 1] },
  dorsal:  { dir: [0, -1, 0], up: [0, 0, 1],  axes: [0, 2] },
  lateral: { dir: [1, 0, 0],  up: [0, -1, 0], axes: [2, 1] },
};


// ---------------------------------------------------------------------------
// State

const state = { q: "", qk: "", page: 0, eye: [], filters: {}, style: {}, comps: [], cstyle: {}, dot: DOT_SIZE, listClosed: false };

let link      = null;
let index     = null;
let neurons   = [];
let byId      = new Map();
let groups    = new Map();
let groupList = [];
let palette   = [];
let manifest  = null;

const cache = new Map();


// ---------------------------------------------------------------------------
// Helpers

function fetchData(path, kind = "json") {
  if (!cache.has(path)) {
    cache.set(path, fetch(`${DATA}/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return kind === "json" ? r.json() : r.arrayBuffer();
    }));
  }
  return cache.get(path);
}

// HTML built with textContent only - names come from data files
function h(tag, cls, str) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (str !== undefined) e.textContent = str;
  return e;
}

function mix(hex, target, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(target.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

const dim     = (hex) => mix(hex, "#ffffff", 0.62);
const percent = (v) => (v > 0 && v < 0.005 ? "<1%" : `${Math.round(v * 100)}%`);


// ---------------------------------------------------------------------------
// Index and groups

function addGroup(kind, label, id) {
  if (!label) return;
  const key = `${kind}:${label}`;
  if (!groups.has(key)) {
    const g = { kind, label, lower: label.toLowerCase(), ids: [], order: groups.size };
    groups.set(key, g);
  }
  groups.get(key).ids.push(id);
}

function buildIndex(data) {
  const f = Object.fromEntries(data.fields.map((k, i) => [k, i]));
  neurons = data.neurons.map((r) => {
    const lin = data.lineages[r[f.lineage]];
    const n = {
      id:         r[f.id],
      lineage:    lin,
      cat:        r[f.category],
      hemi:       r[f.hemisphere],
      cls:        r[f.class],
      type:       r[f.type],
      inst:       r[f.instance],
      moniker:    r[f.moniker],
      typeLabel:  r[f.type_label],
      instLabel:  r[f.instance_label],
      classLabel: r[f.class] && r[f.class] !== "NA" ? `${lin.name}_${r[f.class]}` : "",
      inputs:     r[f.inputs],
      outputs:    r[f.outputs],
    };
    n.text = [n.id, lin.name, n.classLabel, n.typeLabel, n.instLabel, n.moniker].join("\n").toLowerCase();
    return n;
  });
  byId = new Map(neurons.map((n) => [n.id, n]));

  for (const n of neurons) {
    addGroup("l", n.lineage.name, n.id);
    addGroup("c", n.classLabel, n.id);
    addGroup("t", n.typeLabel, n.id);
    addGroup("i", n.instLabel, n.id);
    addGroup("m", n.moniker, n.id);
  }
  groupList = [...groups.values()];
}

// Neurons of the current query, before the Diff / SU and hemisphere filters
function queryIds() {
  if (!state.q) return null;
  if (state.qk === "n") return byId.has(+state.q) ? [+state.q] : [];
  if (state.qk && state.qk !== "all") return groups.get(`${state.qk}:${state.q}`)?.ids ?? [];
  const q = state.q.toLowerCase();
  return neurons.filter((n) => n.text.includes(q)).map((n) => n.id);
}

// Column filters; `skip` leaves one column out, for the options of its own menu
function passes(n, skip) {
  for (const c of FILTER_COLS) {
    const f = state.filters[c.key];
    if (c.key !== skip && f && !f.includes(c.value(n))) return false;
  }
  return true;
}

function filtered(ids) {
  return ids.map((id) => byId.get(id)).filter((n) => passes(n));
}


// ---------------------------------------------------------------------------
// Search box and suggestions

const input   = $("ex-search");
const suggest = $("ex-suggest");
let options   = [];
let active    = -1;

function suggestions(q) {
  const ql  = q.toLowerCase();
  const out = groupList.filter((g) => g.lower.includes(ql));
  out.sort((a, b) => (b.lower === ql) - (a.lower === ql)
                  || KIND_RANK[a.kind] - KIND_RANK[b.kind]
                  || a.order - b.order);

  if (/^\d{3,}$/.test(q)) {
    for (const n of neurons) {
      if (String(n.id).startsWith(q)) out.push({ kind: "n", label: String(n.id), ids: [n.id], neuron: n });
      if (out.length > MAX_SUGGEST) break;
    }
  }
  return out.slice(0, MAX_SUGGEST);
}

function renderSuggest() {
  const q = input.value.trim();
  if (!q) { closeSuggest(); return; }

  const all = neurons.filter((n) => n.text.includes(q.toLowerCase())).length;
  options = [{ kind: "all", label: q, count: all }, ...suggestions(q)];
  active  = -1;

  suggest.replaceChildren(...options.map((o, i) => {
    const row = h("div", "ex-option" + (o.kind === "all" ? " free" : ""));
    row.setAttribute("role", "option");
    row.dataset.i = i;
    const name = h("span", "name");
    if (o.kind === "all") {
      name.append("All neurons matching “", h("b", null, o.label), "”");
    } else {
      name.textContent = o.label;
      if (o.neuron) name.title = o.neuron.instLabel || o.neuron.typeLabel;
    }
    const count = o.kind === "all" ? o.count : o.ids.length;
    row.append(name, h("span", "kind", `${KINDS[o.kind]} · ${count}`));
    return row;
  }));
  suggest.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function closeSuggest() {
  suggest.hidden = true;
  input.setAttribute("aria-expanded", "false");
  active = -1;
}

function moveActive(step) {
  if (suggest.hidden || !options.length) return;
  active = (active + step + options.length) % options.length;
  suggest.querySelectorAll(".ex-option").forEach((el, i) => el.classList.toggle("on", i === active));
  suggest.children[active]?.scrollIntoView({ block: "nearest" });
}

function choose(o) {
  closeSuggest();
  setQuery(o.label, o.kind);
}

function setQuery(q, kind) {
  state.q       = q;
  state.qk      = q ? kind : "";
  state.page    = 0;
  state.filters = {};
  input.value   = q;
  closeMenu();
  setListClosed(false);
  writeLink();
  renderResults();
}

function bindSearch() {
  input.addEventListener("input", () => {
    if (!input.value.trim() && state.q) setQuery("", "");
    renderSuggest();
  });
  input.addEventListener("focus", () => { if (input.value.trim() && input.value !== state.q) renderSuggest(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown")      { e.preventDefault(); if (suggest.hidden) renderSuggest(); moveActive(1); }
    else if (e.key === "ArrowUp")   { e.preventDefault(); moveActive(-1); }
    else if (e.key === "Escape")    { closeSuggest(); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const q = input.value.trim();
      if (active >= 0) choose(options[active]);
      else if (q) choose({ kind: "all", label: q });
    }
  });
  input.addEventListener("blur", () => setTimeout(closeSuggest, 120));

  // pointerdown keeps the focus in the box until the choice is made
  suggest.addEventListener("pointerdown", (e) => {
    const row = e.target.closest(".ex-option");
    if (!row) return;
    e.preventDefault();
    choose(options[+row.dataset.i]);
  });
}


// ---------------------------------------------------------------------------
// Results

const results = $("ex-results");

function renderResults() {
  hideTip();
  const ids = queryIds();
  if (!ids) { renderEmpty(); return; }

  const list  = filtered(ids);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  state.page  = Math.min(state.page, pages - 1);
  const from  = state.page * PAGE;
  const rows  = list.slice(from, from + PAGE);

  const head  = h("div", "ex-head");
  const title = h("div", "ex-title");
  title.append(h("b", null, state.q), h("span", "ex-sub", `${KINDS[state.qk] || "Search"} · ${list.length} neuron${list.length === 1 ? "" : "s"}`));
  if (Object.keys(state.filters).length) {
    const clear = h("button", "link", "Clear filters");
    clear.onclick = () => { state.filters = {}; state.page = 0; closeMenu(); writeLink(); renderResults(); };
    title.append(h("span", "ex-sub", `${ids.length - list.length} filtered out`), clear);
  }
  head.append(title);

  if (list.length > PAGE) {
    const pager = h("div", "ex-pager");
    const prev  = h("button", "btn", "‹");
    const next  = h("button", "btn", "›");
    prev.disabled = state.page === 0;
    next.disabled = state.page >= pages - 1;
    prev.setAttribute("aria-label", "Previous 20");
    next.setAttribute("aria-label", "Next 20");
    prev.onclick = () => { state.page--; renderResults(); results.scrollTop = 0; };
    next.onclick = () => { state.page++; renderResults(); results.scrollTop = 0; };
    pager.append(h("span", null, `${from + 1}–${from + rows.length} of ${list.length}`), prev, next);
    head.append(pager);
  }

  if (!ids.length) {
    results.replaceChildren(head, h("p", "ex-none", "No neurons match this search."));
    return;
  }

  // The header stays when a filter empties the list, so the filter can be undone
  const table = h("table", "ex-table");
  const thead = h("thead");
  const hr    = h("tr");
  for (const c of COLS) {
    const th = h("th", `c-${c.key}`);
    if (c.value) {
      const b = h("button", "ex-th" + (state.filters[c.key] ? " on" : ""), c.label);
      b.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      b.dataset.col = c.key;
      b.setAttribute("aria-haspopup", "dialog");
      b.title = `Filter ${c.label}`;
      b.onclick = () => (menuCol === c.key ? closeMenu() : openMenu(c.key, b));
      th.append(b);
    } else {
      th.textContent = c.label;
    }
    hr.append(th);
  }
  thead.append(hr);

  const tbody = h("tbody");
  for (const n of rows) tbody.append(row(n));
  table.append(thead, tbody);
  const parts = [head, table];
  if (!rows.length) parts.push(h("p", "ex-none", "No neurons for these filters."));
  results.replaceChildren(...parts);
}

// Names that open their group: from one instance to its type, class or lineage
function groupCell(key, text, kind, label, title) {
  const td = h("td", `c-${key}`);
  if (!text) return td;
  if (!label) { td.textContent = text; return td; }
  const b = h("button", "ex-go", text);
  b.title = title || `Show ${label}`;
  b.onclick = () => setQuery(label, kind);
  td.append(b);
  return td;
}

function row(n) {
  const tr = h("tr");
  tr.dataset.id = n.id;

  const eyeTd = h("td", "c-eye");
  const eye   = h("button", "ex-eye");
  eye.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M1.5 10S4.8 4 10 4s8.5 6 8.5 6-3.3 6-8.5 6S1.5 10 1.5 10Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.6" fill="currentColor"/></svg>';
  eye.onclick = () => toggleEye(n.id);
  eyeTd.append(eye);

  const cls   = n.cat === "S" ? "SU" : n.cls;
  const clsTd = groupCell("class", cls, "c", n.classLabel);
  if (n.cat === "S") clsTd.classList.add("muted");
  tr.append(
    eyeTd,
    h("td", "c-id", String(n.id)),
    groupCell("lineage", n.lineage.name, "l", n.lineage.name),
    h("td", "c-hemi", n.hemi === "L" ? "Left" : "Right"),
    clsTd,
    groupCell("type", n.type, "t", n.typeLabel, n.typeLabel),
    groupCell("inst", n.inst, "i", n.instLabel, n.instLabel),
    groupCell("moniker", n.moniker, "m", n.moniker),
  );

  const bars = h("td", "c-bars");
  if (n.inputs.length || n.outputs.length) {
    const box = h("div", "ex-bars");
    box.append(bar(n, "inputs"), bar(n, "outputs"));
    bars.append(box);
  } else if (n.cat !== "S") {
    // SU neurons are left blank; only Diff neurons say their data is missing
    bars.append(h("span", "ex-nodata", "No synapse data"));
  }
  tr.append(bars);
  paintEye(tr, n.id);
  return tr;
}

function bar(n, which) {
  const flat = n[which];
  const el   = h("div", `ex-bar ${which}`);
  el.dataset.id    = n.id;
  el.dataset.which = which;
  let total = 0;
  for (let k = 1; k < flat.length; k += 2) total += flat[k];
  for (let k = 0; k < flat.length; k += 2) {
    if (!flat[k + 1]) continue;
    const seg  = flat[k];
    const comp = index.colors[seg >> 1];
    const s    = h("span");
    s.style.flexGrow   = flat[k + 1];
    s.style.background = seg & 1 ? dim(comp) : comp;
    s.dataset.k = k;
    el.append(s);
  }
  if (!flat.length) el.classList.add("empty");
  el.dataset.total = total;
  return el;
}

function renderEmpty() {
  const box = h("div", "ex-empty");
  box.append(h("p", null, "Search for a lineage, class, type, instance, bodyId, or moniker. Each result is a group of neurons, and its names lead to the wider groups around it."));
  const chips = h("div", "ex-examples");
  for (const [label, kind] of [["BAla1/2", "l"], ["BAla1/2_Tdl|Mac", "c"], ["BAla3/4_07a_Vm|IC-SM-IC*-SM*", "i"], ["MooncrawlerDN", "m"], ["Tdl", "all"]]) {
    const ok = kind === "all" || groups.has(`${kind}:${label}`);
    if (!ok) continue;
    const b = h("button", "ex-example");
    b.append(h("span", null, label), h("i", null, KINDS[kind] === "Search" ? "Text" : KINDS[kind]));
    b.onclick = () => setQuery(label, kind);
    chips.append(b);
  }
  box.append(chips);
  results.replaceChildren(box);
}


// ---------------------------------------------------------------------------
// Bar tooltip - the share leads, the compartment follows

const tip = $("mx-tooltip");

function showTip(e, seg) {
  const el    = seg.parentElement;
  const n     = byId.get(+el.dataset.id);
  const flat  = n[el.dataset.which];
  const k     = +seg.dataset.k;
  const total = +el.dataset.total;
  const code  = flat[k];
  const comp  = index.compartments[code >> 1];
  const what  = el.dataset.which === "inputs" ? "inputs (PSDs)" : "outputs (T-bars)";

  tip.replaceChildren();
  const top = h("div");
  top.append(h("span", "value", percent(flat[k + 1] / total)), h("span", "unit", `of ${total.toLocaleString()} ${what}`));
  const where = h("div", "what");
  where.append(h("b", null, comp), h("span", "dim", code & 1 ? " · contralateral" : " · ipsilateral"));
  tip.append(top, where, h("div", "meta", `${flat[k + 1].toLocaleString()} synapse${flat[k + 1] === 1 ? "" : "s"}`));
  tip.hidden = false;
  const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
  const y = Math.min(e.clientY + 14, window.innerHeight - tip.offsetHeight - 8);
  tip.style.left = `${x}px`;
  tip.style.top  = `${y}px`;
}

function hideTip() { tip.hidden = true; }

function bindTips() {
  const at = (e) => e.target.closest(".ex-bar span");
  results.addEventListener("pointermove", (e) => { const s = at(e); s ? showTip(e, s) : hideTip(); });
  results.addEventListener("pointerleave", hideTip);
  results.addEventListener("click", (e) => { const s = at(e); if (s) showTip(e, s); });
  results.addEventListener("scroll", hideTip);
}


// ---------------------------------------------------------------------------
// Compartment key

function renderKey() {
  $("ex-key").replaceChildren(...index.compartments.map((c, i) => {
    const item = h("span", "ex-key-item");
    const sw   = h("button", "ex-key-sw");
    const dot  = h("i");
    const name = h("button", "ex-key-name", c);
    item.dataset.comp = c;
    dot.style.background = index.colors[i];
    sw.append(dot);
    sw.setAttribute("aria-label", `Opacity of ${c} in the 3D view`);
    sw.title = `Opacity of ${c} in the 3D view`;
    item.append(sw, name);
    return item;
  }));
  paintKey();
  const sides = $("ex-sides").querySelectorAll("i");
  sides[0].style.background = KEY_SAMPLE;
  sides[1].style.background = dim(KEY_SAMPLE);
}


// The name of a compartment in the key shows its left and right sides in the
// 3D view; its color square sets their opacity. The bars keep the atlas colors.
function paintKey() {
  $("ex-key").querySelectorAll(".ex-key-item").forEach((item) => {
    const on   = state.comps.includes(item.dataset.comp);
    const name = item.querySelector(".ex-key-name");
    item.classList.toggle("on", on);
    name.setAttribute("aria-pressed", on);
    name.title = on ? "Remove from the 3D view" : "Show the left and right sides in the 3D view";
  });
}

function toggleComp(c) {
  const i = state.comps.indexOf(c);
  if (i >= 0) { state.comps.splice(i, 1); delete state.cstyle[c]; }
  else state.comps.push(c);
  if (picked("c", c)) closePicker();
  writeLink();
  syncViewer();
}

function bindKey() {
  $("ex-key").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const c = b.parentElement.dataset.comp;
    if (b.classList.contains("ex-key-name")) { toggleComp(c); return; }
    if (picked("c", c)) { closePicker(); return; }
    if (!state.comps.includes(c)) toggleComp(c);
    openPicker({ kind: "c", id: c }, b);
  });
}


// ---------------------------------------------------------------------------
// Column filter menus: every value of the column in the current search,
// counted under the other filters, each with a checkbox

const menu  = $("ex-menu");
let menuCol = null;

function openMenu(key, anchor) {
  menuCol = key;
  const col = FILTER_COLS.find((c) => c.key === key);
  const sel = state.filters[key];

  const counts = new Map();
  for (const id of queryIds() || []) {
    const n = byId.get(id);
    if (!passes(n, key)) continue;
    const v = col.value(n);
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  for (const v of sel || []) if (!counts.has(v)) counts.set(v, 0);
  const values = [...counts.keys()];
  const on     = new Set(sel ?? values);

  const set = (next) => {
    if (next.length === values.length && values.every((v) => next.includes(v))) delete state.filters[key];
    else state.filters[key] = next;
    state.page = 0;
    writeLink();
    renderResults();
    openMenu(key, null);
  };

  const head = h("div", "ex-menu-head");
  head.append(h("b", null, col.label));
  if (sel) {
    const clear = h("button", "link", "Clear");
    clear.onclick = () => set(values);
    head.append(clear);
  }

  const item = (label, count, checked, onChange, only) => {
    const row = h("label", "ex-menu-item");
    const box = h("input");
    box.type    = "checkbox";
    box.checked = checked;
    box.onchange = () => onChange(box.checked);
    row.append(box, h("span", "name" + (label === "(none)" ? " muted" : ""), label), h("span", "count", count));
    if (only) {
      const o = h("button", "link only", "Only");
      o.onclick = (e) => { e.preventDefault(); only(); };
      row.append(o);
    }
    return row;
  };

  const list = h("div", "ex-menu-list");
  const all  = item("All", [...counts.values()].reduce((a, b) => a + b, 0), on.size === values.length,
                    (c) => set(c ? values : []));
  all.classList.add("all");
  all.querySelector("input").indeterminate = on.size > 0 && on.size < values.length;
  list.append(all);
  for (const v of values) {
    list.append(item(v || "(none)", counts.get(v), on.has(v),
                     (c) => set(values.filter((x) => (x === v ? c : on.has(x)))),
                     () => set([v])));
  }

  const parts = [head];
  if (values.length > 10) {
    const find = h("input", "ex-menu-find");
    find.type        = "search";
    find.placeholder = "Filter…";
    find.setAttribute("aria-label", `Find a ${col.label.toLowerCase()}`);
    find.oninput = () => {
      const q = find.value.trim().toLowerCase();
      list.querySelectorAll(".ex-menu-item:not(.all)").forEach((r) => {
        r.hidden = !!q && !r.querySelector(".name").textContent.toLowerCase().includes(q);
      });
    };
    parts.push(find);
  }
  parts.push(list);

  const scroll = menu.querySelector(".ex-menu-list")?.scrollTop || 0;
  menu.replaceChildren(...parts);
  menu.hidden = false;
  list.scrollTop = anchor ? 0 : scroll;

  if (anchor) {
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left - 6, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top  = `${Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`;
  }
  results.querySelectorAll(".ex-th").forEach((b) => b.classList.toggle("open", b.dataset.col === key));
}

function closeMenu() {
  menu.hidden = true;
  menuCol = null;
  results.querySelectorAll(".ex-th.open").forEach((b) => b.classList.remove("open"));
}

function bindMenu() {
  document.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !e.target.closest(".ex-th")) closeMenu();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  window.addEventListener("resize", closeMenu);
  results.addEventListener("scroll", closeMenu);
}


// ---------------------------------------------------------------------------
// Link state

function writeLink() {
  const style = Object.entries(state.style)
                      .filter(([id]) => state.eye.includes(+id))
                      .map(([id, v]) => `${id}~${(v.c || "").replace("#", "")}~${v.a ?? ""}`);
  const comps = state.comps.map((c) => (state.cstyle[c] ? `${c}~${state.cstyle[c].a}` : c));
  link.setParams({
    q:   state.q || null,
    qk:  state.q && state.qk !== "all" ? state.qk : null,
    xf:  Object.keys(state.filters).length ? JSON.stringify(state.filters) : null,
    eye: state.eye.length ? state.eye.join(",") : null,
    ecs: style.length ? style.join(",") : null,
    ecp: comps.length ? comps.join(",") : null,
  });
}

function readLink() {
  state.q   = link.getParam("q") || "";
  state.qk  = state.q ? (link.getParam("qk") || "all") : "";
  state.eye = (link.getParam("eye") || "").split(",").map(Number).filter((id) => byId.has(id));

  try {
    const f = JSON.parse(link.getParam("xf") || "{}");
    for (const c of FILTER_COLS) if (Array.isArray(f[c.key])) state.filters[c.key] = f[c.key].map(String);
  } catch { state.filters = {}; }

  for (const item of (link.getParam("ecs") || "").split(",").filter(Boolean)) {
    const [id, c, a] = item.split("~");
    const v = {};
    if (/^[0-9a-f]{6}$/i.test(c)) v.c = `#${c}`;
    if (a !== undefined && a !== "") v.a = Math.min(1, Math.max(0, +a));
    state.style[id] = v;
  }

  for (const item of (link.getParam("ecp") || "").split(",").filter(Boolean)) {
    const [c, a] = item.split("~");
    if (!index.compartments.includes(c) || state.comps.includes(c)) continue;
    state.comps.push(c);
    if (a !== undefined && a !== "" && !isNaN(+a)) state.cstyle[c] = { a: Math.min(1, Math.max(0, +a)) };
  }
  input.value = state.q;
}


// ---------------------------------------------------------------------------
// 3D view

const viewer = $("ex-viewer");
const canvas = $("ex-view");
let scene, camera, renderer, controls, brainMesh = null;
let center = new THREE.Vector3();
let extent = [100, 100, 100];
let viewHalfHeight = 60;
let dirty = true;
const drawn = new Map();

// Default colors follow the order of the chosen neurons; the picker overrides them
const baseColor = (id) => NEURON_COLORS[state.eye.indexOf(id) % NEURON_COLORS.length];
const colorOf   = (id) => state.style[id]?.c ?? baseColor(id);
const alphaOf   = (id) => state.style[id]?.a ?? 1;

// Compartments keep their atlas color, the same on both sides; only the opacity changes
const compColorOf = (c) => index.colors[index.compartments.indexOf(c)];
const compAlphaOf = (c) => state.cstyle[c]?.a ?? COMP_OPACITY;
const compsDrawn  = new Map();

function paintEye(tr, id) {
  const on  = state.eye.includes(id);
  const eye = tr.querySelector(".ex-eye");
  eye.classList.toggle("on", on);
  eye.style.color = on ? colorOf(id) : "";
  eye.setAttribute("aria-pressed", on);
  eye.setAttribute("aria-label", `${on ? "Hide" : "Show"} neuron ${id} in 3D`);
  eye.title = on ? "Remove from the 3D view" : "Show in the 3D view";
}

function paintEyes() {
  results.querySelectorAll("tbody tr").forEach((tr) => paintEye(tr, +tr.dataset.id));
}

function toggleEye(id) {
  const i = state.eye.indexOf(id);
  if (i >= 0) { state.eye.splice(i, 1); delete state.style[id]; }
  else state.eye.push(id);
  if (picked("n", id)) closePicker();
  writeLink();
  syncViewer();
}

function initScene() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setClearColor("#ffffff", 1);

  scene  = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
  scene.add(camera);
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const headlight = new THREE.DirectionalLight(0xffffff, 1.4);
  headlight.position.set(0.3, 0.5, 1);
  camera.add(headlight);

  controls = new TrackballControls(camera, canvas);
  controls.rotateSpeed  = 3.0;
  controls.zoomSpeed    = 1.2;
  controls.panSpeed     = 0.9;
  controls.staticMoving = true;
  controls.addEventListener("change", () => { dirty = true; });

  new ResizeObserver(resize).observe(canvas);

  const loop = () => {
    requestAnimationFrame(loop);
    if (viewer.hidden) return;
    controls.update();
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
  };
  loop();
}

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.left   = -viewHalfHeight * aspect;
  camera.right  =  viewHalfHeight * aspect;
  camera.top    =  viewHalfHeight;
  camera.bottom = -viewHalfHeight;
  camera.updateProjectionMatrix();
  controls.handleResize();
  for (const d of drawn.values()) d.line.material.resolution.set(w, h);
  dirty = true;
}

function setView(name) {
  const v      = VIEWS[name];
  const aspect = canvas.clientWidth / canvas.clientHeight || 1;
  const need   = Math.max(extent[v.axes[1]] / 2, extent[v.axes[0]] / 2 / aspect) * 1.08;
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(new THREE.Vector3(...v.dir), CAM_DIST);
  camera.up.set(...v.up);
  camera.zoom = viewHalfHeight / need;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  controls.update();
  dirty = true;
}

async function loadBrain() {
  manifest       = await fetchData("manifest.json");
  const brain    = manifest.context.brain;
  palette        = manifest.palette;
  center.set(...brain.center);
  extent         = [0, 1, 2].map((k) => brain.max[k] - brain.min[k]);
  viewHalfHeight = Math.max(...extent) * 0.55;

  const buf  = await fetchData(brain.file, "buffer");
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf, 0, brain.nv * 3), 3));
  geom.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, brain.nv * 12, brain.nf * 3), 1));
  geom.computeVertexNormals();
  brainMesh = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({
    color: BRAIN_COLOR, transparent: true, opacity: BRAIN_OPACITY, depthWrite: false, side: THREE.DoubleSide,
  }));
  brainMesh.visible = $("ex-brain").checked;
  scene.add(brainMesh);
}

// Round synapse dots drawn over the skeletons; from 5px up they get a white
// rim about 1px wide, which would swallow the color of a smaller dot
function rimOf(px) {
  return px >= 5 ? Math.pow(1 - 2 / px, 2) : 2;
}

function setDotSize(mat) {
  const px = state.dot * window.devicePixelRatio;
  mat.uniforms.size.value = px;
  mat.uniforms.rim.value  = rimOf(state.dot);
}

function dotMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) },
                size:  { value: state.dot * window.devicePixelRatio },
                rim:   { value: rimOf(state.dot) } },
    vertexShader: `
      uniform float size;
      void main() {
        gl_Position  = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float rim;
      void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r = dot(c, c);
        if (r > 1.0) discard;
        gl_FragColor = vec4(r > rim ? vec3(1.0) : color, 1.0);
      }`,
    depthTest: false,
  });
}

function dots(pos, offset, nodes, color) {
  const xyz = new Float32Array(nodes.length * 3);
  nodes.forEach((j, k) => {
    const a = (offset + j) * 3;
    xyz[k * 3] = pos[a]; xyz[k * 3 + 1] = pos[a + 1]; xyz[k * 3 + 2] = pos[a + 2];
  });
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
  const p = new THREE.Points(geom, dotMaterial(color));
  p.renderOrder = 10;
  return p;
}

async function drawNeuron(id) {
  const n    = byId.get(id);
  const key  = n.lineage.key;
  const [info, sites] = await Promise.all([fetchData(`lineages/${key}.json`), fetchData(`explorer/synapses/${key}.json`)]);
  const meta = info.neurons.find((m) => m.id === id);
  const file = info.files[meta.file];
  const buf  = await fetchData(file.path, "buffer");
  if (!state.eye.includes(id) || drawn.has(id)) return;

  const pos = new Float32Array(buf, 0, file.nodes * 3);
  const par = new Int32Array(buf, file.nodes * 12, file.nodes);
  const segs = [];
  for (let i = 0; i < meta.n; i++) {
    const p = par[meta.offset + i];
    if (p < 0) continue;
    const a = (meta.offset + p) * 3;
    const b = (meta.offset + i) * 3;
    segs.push(pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2]);
  }
  const geom = new LineSegmentsGeometry();
  geom.setPositions(segs);
  const mat  = new LineMaterial({ color: colorOf(id), linewidth: LINE_WIDTH, worldUnits: false });
  mat.resolution.set(canvas.clientWidth, canvas.clientHeight);

  const group = new THREE.Group();
  const line  = new LineSegments2(geom, mat);
  group.add(line);

  let soma = null;
  if (meta.soma) {
    const r = Math.min(Math.max(meta.soma[3], 0.3), 6);
    soma = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshLambertMaterial({ color: colorOf(id) }));
    soma.position.set(meta.soma[0], meta.soma[1], meta.soma[2]);
    group.add(soma);
  }

  const s       = sites[id] || { i: [], o: [] };
  const inputs  = dots(pos, meta.offset, s.i, INPUT_COLOR);
  const outputs = dots(pos, meta.offset, s.o, OUTPUT_COLOR);
  inputs.visible  = $("ex-inputs").checked;
  outputs.visible = $("ex-outputs").checked;
  group.add(inputs, outputs);

  scene.add(group);
  drawn.set(id, { group, line, soma, inputs, outputs });
  applyStyle(id);
  dirty = true;
  renderShown();
}

function removeNeuron(id) {
  const d = drawn.get(id);
  if (!d) return;
  scene.remove(d.group);
  d.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  drawn.delete(id);
  dirty = true;
}

function meshFromBuffer(buf, s, material) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf, 0, s.nv * 3), 3));
  geom.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, s.nv * 12, s.nf * 3), 1));
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, material);
  mesh.renderOrder = 1;
  return mesh;
}

// Both sides share one material, so they always take the same color
async function drawComp(c) {
  const comp = manifest.compartments.find((p) => p.id === c);
  if (!comp) return;
  const sides = [comp.sides.Left, comp.sides.Right];
  const bufs  = await Promise.all(sides.map((s) => fetchData(s.file, "buffer")));
  if (!state.comps.includes(c) || compsDrawn.has(c)) return;

  const material = new THREE.MeshLambertMaterial({
    color: compColorOf(c), transparent: true, opacity: compAlphaOf(c), depthWrite: false, side: THREE.DoubleSide,
  });
  const group = new THREE.Group();
  sides.forEach((s, k) => group.add(meshFromBuffer(bufs[k], s, material)));
  scene.add(group);
  compsDrawn.set(c, { group, material });
  applyCompStyle(c);
}

function removeComp(c) {
  const d = compsDrawn.get(c);
  if (!d) return;
  scene.remove(d.group);
  d.group.traverse((o) => o.geometry?.dispose());
  d.material.dispose();
  compsDrawn.delete(c);
  dirty = true;
}

function applyCompStyle(c) {
  const d = compsDrawn.get(c);
  if (!d) return;
  const a = compAlphaOf(c);
  const transparent = a < 1;
  if (d.material.transparent !== transparent) d.material.needsUpdate = true;
  d.material.color.set(compColorOf(c));
  d.material.transparent = transparent;
  d.material.opacity     = a;
  d.material.depthWrite  = !transparent;
  dirty = true;
}

function applyStyle(id) {
  const d = drawn.get(id);
  if (!d) return;
  const a = alphaOf(id);
  for (const mat of [d.line.material, d.soma?.material].filter(Boolean)) {
    const transparent = a < 1;
    if (mat.transparent !== transparent) mat.needsUpdate = true;
    mat.color.set(colorOf(id));
    mat.transparent = transparent;
    mat.opacity     = a;
    mat.depthWrite  = !transparent;
  }
  dirty = true;
}

function recolor() {
  for (const id of drawn.keys()) applyStyle(id);
  for (const c of compsDrawn.keys()) applyCompStyle(c);
}

let sceneReady = null;
let freshView  = false;

const anyShown = () => state.eye.length > 0 || state.comps.length > 0;

async function syncViewer() {
  paintEyes();
  paintKey();
  viewer.hidden = !anyShown();
  setListClosed(state.listClosed);
  if (!anyShown()) {
    for (const id of [...drawn.keys()]) removeNeuron(id);
    for (const c of [...compsDrawn.keys()]) removeComp(c);
    renderShown();
    return;
  }

  initScene();
  if (!sceneReady) sceneReady = loadBrain().then(() => { resize(); setView("frontal"); });
  resize();
  if (freshView) { freshView = false; sceneReady.then(() => setView("frontal")); }

  for (const id of [...drawn.keys()]) if (!state.eye.includes(id)) removeNeuron(id);
  for (const c of [...compsDrawn.keys()]) if (!state.comps.includes(c)) removeComp(c);
  recolor();
  renderShown();

  status("Loading…");
  try {
    await sceneReady;
    await Promise.all([...state.eye.map(drawNeuron), ...state.comps.map(drawComp)]);
    status("");
  } catch (err) {
    status(`Failed to load: ${err.message}`);
  }
}

function status(msg) {
  $("ex-status").hidden = !msg;
  $("ex-status").textContent = msg || "";
}

// The 3D legend lists the neurons only; the compartments are marked in the key
function renderShown() {
  $("ex-shown").replaceChildren(...state.eye.map((id) => {
    const n    = byId.get(id);
    const side = n.hemi === "L" ? "Left" : "Right";
    const item = h("div", "ex-shown-item");
    const sw   = h("button", "legend-swatch swatch-btn");
    const dash = h("span", "dash");
    dash.style.background = colorOf(id);
    dash.style.opacity    = Math.max(alphaOf(id), 0.15);
    sw.append(dash);
    sw.title = `Color / opacity of ${id}`;
    sw.setAttribute("aria-label", `Color and opacity of neuron ${id}`);
    sw.onclick = () => (picked("n", id) ? closePicker() : openPicker({ kind: "n", id }, sw));
    const name = h("span", "name", n.instLabel || n.typeLabel);
    name.title = `${n.instLabel || n.typeLabel} · ${side}`;
    const x    = h("button", "link", "✕");
    x.setAttribute("aria-label", `Remove ${id}`);
    x.onclick = () => toggleEye(id);
    const text = h("span", "text");
    text.append(name, h("span", "meta", `${id} · ${side}`));
    item.append(sw, text, x);
    return item;
  }));
}

function bindViewer() {
  const clear = () => { state.eye = []; state.comps = []; state.cstyle = {}; closePicker(); writeLink(); syncViewer(); };
  $("ex-clear").addEventListener("click", clear);
  $("ex-close").addEventListener("click", clear);
  $("ex-views").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && renderer) setView(b.dataset.v);
  });
  const toggle = (id, key) => $(id).addEventListener("change", (e) => {
    for (const d of drawn.values()) d[key].visible = e.target.checked;
    dirty = true;
  });
  toggle("ex-inputs", "inputs");
  toggle("ex-outputs", "outputs");
  $("ex-brain").addEventListener("change", (e) => { if (brainMesh) brainMesh.visible = e.target.checked; dirty = true; });

  $("ex-dot-size").addEventListener("input", (e) => {
    state.dot = +e.target.value;
    $("ex-dot-size-out").textContent = `${state.dot}px`;
    for (const d of drawn.values()) {
      for (const p of [d.inputs, d.outputs]) setDotSize(p.material);
    }
    dirty = true;
  });

  $("ex-clear-page").addEventListener("click", reset);
  bindSplit();

  $("ex-hide-list").addEventListener("click", () => setListClosed(true));
  $("ex-show-list").addEventListener("click", () => setListClosed(false));
}

// The divider between the list and the 3D view sets the width of the view.
// The list keeps at least LIST_MIN pixels; a double-click returns to the default.

const VIEWER_MIN = 320;
const LIST_MIN   = 420;
let viewerWidth  = null;

function setViewerWidth(w) {
  const tab = $("tab-explorer");
  if (w === null) { viewerWidth = null; tab.style.removeProperty("--ex-viewer-w"); return; }
  const panel = tab.querySelector(".side-panel").offsetWidth;
  const max   = Math.max(VIEWER_MIN, tab.clientWidth - panel - LIST_MIN);
  viewerWidth = Math.round(Math.min(Math.max(w, VIEWER_MIN), max));
  tab.style.setProperty("--ex-viewer-w", `${viewerWidth}px`);
  $("ex-split").setAttribute("aria-valuenow", viewerWidth);
}

function bindSplit() {
  const split = $("ex-split");
  split.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    split.setPointerCapture(e.pointerId);
    split.classList.add("dragging");
    document.body.classList.add("ex-resizing");
    hideTip();
  });
  split.addEventListener("pointermove", (e) => {
    if (!split.hasPointerCapture(e.pointerId)) return;
    setViewerWidth($("tab-explorer").getBoundingClientRect().right - e.clientX);
  });
  const end = (e) => {
    if (!split.hasPointerCapture(e.pointerId)) return;
    split.releasePointerCapture(e.pointerId);
    split.classList.remove("dragging");
    document.body.classList.remove("ex-resizing");
  };
  split.addEventListener("pointerup", end);
  split.addEventListener("pointercancel", end);
  split.addEventListener("dblclick", () => setViewerWidth(null));
  split.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 80 : 24;
    if (e.key === "ArrowLeft")  { setViewerWidth((viewerWidth ?? viewer.offsetWidth) + step); e.preventDefault(); }
    if (e.key === "ArrowRight") { setViewerWidth((viewerWidth ?? viewer.offsetWidth) - step); e.preventDefault(); }
  });
  // Keep the list its minimum width when the window narrows; a hidden tab has no width to measure
  window.addEventListener("resize", () => {
    if (viewerWidth !== null && $("tab-explorer").clientWidth) setViewerWidth(viewerWidth);
  });
}

// The list closes only while the 3D view is open, which then takes its place
function setListClosed(closed) {
  state.listClosed = closed && anyShown();
  $("tab-explorer").classList.toggle("list-closed", state.listClosed);
  $("ex-hide-list").hidden = !anyShown();
  $("ex-split").hidden = !anyShown();
  $("ex-show-list").hidden = !state.listClosed;
  if (state.listClosed) { closeMenu(); hideTip(); }
}


// ---------------------------------------------------------------------------
// Color and opacity picker for a neuron, as in the anatomy legend; for a
// compartment it sets the opacity only

const picker = $("ex-picker");
let pick = null;

const picked    = (kind, id) => pick !== null && pick.kind === kind && pick.id === id;
const pickColor = () => (pick.kind === "n" ? colorOf(pick.id) : compColorOf(pick.id));
const pickAlpha = () => (pick.kind === "n" ? alphaOf(pick.id) : compAlphaOf(pick.id));

function syncPicker() {
  if (pick === null) return;
  const c = pickColor().toLowerCase();
  const a = pickAlpha();
  $("ex-picker-color").value = c;
  $("ex-picker-alpha").value = a;
  $("ex-picker-alpha-out").textContent = a.toFixed(2);
  $("ex-picker-dot").style.background = c;
  $("ex-picker-preview").style.background = c;
  $("ex-picker-preview").style.opacity = a;
  $("ex-picker-alpha").style.accentColor = c;
  $("ex-picker-swatches").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.c === c));
}

function openPicker(target, anchor) {
  pick = target;
  if (target.kind === "n") {
    const n = byId.get(target.id);
    $("ex-picker-title").textContent = `${n.instLabel || n.typeLabel} · ${target.id}`;
  } else {
    $("ex-picker-title").textContent = `${target.id} · Left and right`;
  }
  picker.classList.toggle("alpha-only", target.kind === "c");
  picker.setAttribute("aria-label", target.kind === "c" ? "Compartment opacity" : "Neuron color and opacity");
  const swatches = [...new Set([...NEURON_COLORS, ...palette].map((c) => c.toLowerCase()))].slice(0, 16);
  $("ex-picker-swatches").replaceChildren(...swatches.map((c) => {
    const b = document.createElement("button");
    b.dataset.c = c;
    b.style.background = c;
    b.title = c;
    b.setAttribute("aria-label", `Color ${c}`);
    return b;
  }));
  syncPicker();
  picker.hidden = false;

  // Beside the legend entry, or beside the panel for the key, when it fits; else under it
  const r  = anchor.getBoundingClientRect();
  const pw = picker.offsetWidth;
  const item = (anchor.closest(".ex-shown-item") || anchor.closest(".side-panel") || anchor).getBoundingClientRect();
  const beside = item.right + pw + 16 <= window.innerWidth;
  const left = beside ? item.right + 8 : r.left;
  const top  = beside ? r.top - 12 : r.bottom + 6;
  picker.style.left = `${Math.max(8, Math.min(left, window.innerWidth - pw - 8))}px`;
  picker.style.top  = `${Math.max(8, Math.min(top, window.innerHeight - picker.offsetHeight - 8))}px`;
}

function closePicker() {
  picker.hidden = true;
  pick = null;
}

function restyle(patch) {
  if (pick === null) return;
  const store = pick.kind === "n" ? state.style : state.cstyle;
  if (patch) store[pick.id] = { ...store[pick.id], ...patch };
  else delete store[pick.id];
  if (pick.kind === "n") { applyStyle(pick.id); paintEyes(); }
  else applyCompStyle(pick.id);
  renderShown();
  syncPicker();
  writeLink();
}

function bindPicker() {
  $("ex-picker-color").addEventListener("input", (e) => restyle({ c: e.target.value }));
  $("ex-picker-alpha").addEventListener("input", (e) => restyle({ a: +e.target.value }));
  $("ex-picker-swatches").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) restyle({ c: b.dataset.c });
  });
  $("ex-picker-reset").addEventListener("click", () => restyle(null));
  $("ex-picker-close").addEventListener("click", closePicker);
  $("ex-picker-done").addEventListener("click", closePicker);
  document.addEventListener("pointerdown", (e) => {
    if (!picker.hidden && !picker.contains(e.target) && !e.target.closest(".ex-shown .swatch-btn, .ex-key-sw")) closePicker();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePicker(); });
}


// ---------------------------------------------------------------------------
// Mount

export async function mount(l) {
  link = l;
  results.replaceChildren(h("p", "ex-none", "Loading…"));
  index = await fetchData("explorer/neurons.json");
  buildIndex(index);
  readLink();
  renderKey();
  bindKey();
  bindSearch();
  bindTips();
  bindMenu();
  bindViewer();
  bindPicker();
  renderResults();
  if (anyShown()) syncViewer();
}

// Back to the starting state, for Clear all on the Lineage Explorer
export function reset() {
  if (!index) return;
  Object.assign(state, { q: "", qk: "", page: 0, eye: [], filters: {}, style: {}, comps: [], cstyle: {},
                         dot: DOT_SIZE, listClosed: false });
  input.value = "";
  writeLink();
  closeSuggest();
  closeMenu();
  closePicker();
  hideTip();
  $("ex-dot-size").value = DOT_SIZE;
  $("ex-dot-size-out").textContent = `${DOT_SIZE}px`;
  for (const id of ["ex-inputs", "ex-outputs", "ex-brain"]) $(id).checked = true;
  if (brainMesh) brainMesh.visible = true;
  freshView = true;
  renderResults();
  syncViewer();
}

export function refresh() {
  if (renderer) { resize(); dirty = true; }
}
