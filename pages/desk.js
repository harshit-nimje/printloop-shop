// desk.js — the shop counter's own screen.
//
// Deliberately not part of the student PWA. That app is a phone app: a feed, a tab bar, a bottom sheet, a thumb
// reaching the top of the screen. This is a terminal that sits on a counter next to a printer and a UPI phone, and
// it answers three questions all day: what came in, what is paid, what is still on the counter. Nothing else.
//
// The one thing it cannot do from a browser is press Ctrl+P. So "print" here means two honest things: it opens the
// files in the order they were chained, and it writes the batch's own cover sheet. A local print agent (or Chrome
// kiosk mode) is what would remove that last manual step — see KNOWN GAPS in the release notes.
const API = (globalThis.PL && globalThis.PL.API) || "";
const TK = "pl-desk-tk";
const $ = s => document.querySelector(s);
const el = (t, a = {}, ...k) => {
  const n = document.createElement(t);
  for (const [k2, v] of Object.entries(a)) if (v != null && v !== false) n.setAttribute(k2, v);
  for (const c of k.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const money = n => "Rs " + (Math.round(+n || 0));
const spec = o => [
  o.pages + (o.pages === 1 ? " page" : " pages"),
  o.copies + (o.copies === 1 ? " copy" : " copies"),
  o.colour ? "Colour" : "B&W",
  o.two ? "2-sided" : "1-sided",
  o.size && o.size !== "A4" ? o.size : null,
].filter(Boolean).join(" \u00b7 ");
const sheetsOf = o => (o.two ? Math.ceil(o.pages / 2) : o.pages) * o.copies;

let tk = "";
try { tk = localStorage.getItem(TK) || "" } catch (_) { }
let board = null, tab = "all", busy = false, timer = 0, err = "";

async function call(path, o = {}) {
  const h = { ...(o.headers || {}) };
  if (tk) h.authorization = "Bearer " + tk;
  if (o.json) { h["content-type"] = "application/json"; o.body = JSON.stringify(o.json) }
  const r = await fetch(API + path, { ...o, headers: h, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && tk) { signOut(true) }
  if (!r.ok) throw new Error(d.error || "Request failed (" + r.status + ")");
  return d;
}

function toast(t) {
  let n = $("#toast");
  if (!n) { n = el("div", { id: "toast" }); document.body.append(n) }
  n.textContent = t; n.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => n.classList.remove("on"), 2400);
}

function signOut(silent) {
  if (!silent && tk) call("/api/desk/out", { method: "POST" }).catch(() => { });
  tk = ""; try { localStorage.removeItem(TK) } catch (_) { }
  clearInterval(timer); timer = 0; board = null; err = ""; render();
}

// ---- sign in ----------------------------------------------------------------
function gate() {
  const inp = el("input", { type: "password", inputmode: "numeric", autocomplete: "off", placeholder: "\u2022\u2022\u2022\u2022", maxlength: 12, "aria-label": "Desk PIN" });
  const go = el("button", { disabled: "" }, "Open the desk");
  const msg = el("div", { class: "hint" }, "The PIN is set on the deployment as DESK_PIN. It stays valid for 12 hours.");
  const submit = async () => {
    const pin = inp.value.trim();
    if (!pin) return;
    go.disabled = true; go.textContent = "Checking\u2026";
    try {
      const d = await call("/api/desk/login", { method: "POST", json: { pin } });
      tk = d.token; try { localStorage.setItem(TK, tk) } catch (_) { }
      inp.value = ""; start();
    } catch (e) {
      msg.textContent = e.message; go.disabled = false; go.textContent = "Open the desk";
    }
  };
  go.onclick = submit;
  inp.onkeydown = e => { if (e.key === "Enter") submit() };
  const box = el("div", { class: "gate" },
    el("h1", null, "Shop desk"),
    el("p", null, "PrintLoop \u00b7 the counter screen"),
    inp, go, msg);
  $("#app").replaceChildren(box);
  setTimeout(() => inp.focus(), 60);
}

// ---- the board --------------------------------------------------------------
const ORDER = { q: 0, paid: 1, printed: 2 };
const allOrders = () => (board?.groups || []).flatMap(g => g.orders.map(o => ({ ...o, gid: g.gid, gname: g.name })));
const shown = () => {
  const a = allOrders().sort((x, y) => ORDER[x.state] - ORDER[y.state] || x.at - y.at);
  if (tab === "all") return a;
  if (tab === "new") return a.filter(o => o.state === "q");
  if (tab === "paid") return a.filter(o => o.state === "paid");
  return a.filter(o => o.state === "printed");
};

function row(o) {
  const act = [];
  if (o.state === "q") {
    act.push(el("button", { class: "b go", "data-mark": "paid", "data-id": o.id }, "Money in"));
    act.push(el("button", { class: "b gh", "data-mark": "cancel", "data-id": o.id, title: "Send it back to the class feed" }, "Refuse"));
  }
  if (o.state === "paid") act.push(el("button", { class: "b pr", "data-mark": "printed", "data-id": o.id }, "Printed"));
  if (o.state === "printed") act.push(el("button", { class: "b go", "data-mark": "collected", "data-id": o.id }, "Handed over"));
  return el("div", { class: "o", "data-s": o.state },
    el("div", { class: "edge" }),
    el("div", null,
      el("div", { class: "fn" }, o.file),
      el("div", { class: "spec" }, spec(o), " \u00b7 ", sheetsOf(o) + " sheets"),
      el("div", { class: "who" }, (o.owner.name || "Student") + (o.owner.batch ? " \u00b7 batch " + o.owner.batch : "") + " \u00b7 " + o.gname),
      o.note ? el("div", { class: "who" }, "\u201c" + o.note + "\u201d") : null,
      o.utr ? el("div", { class: "utr" }, "UPI ref " + o.utr) : null),
    el("div", { class: "right" },
      el("span", { class: "badge " + o.state }, o.state === "q" ? "unpaid" : o.state === "paid" ? "paid" : "on counter"),
      el("span", { class: "amt" }, money(o.amount)),
      el("button", { class: "b gh", "data-open": o.id, title: "Open the file to print it" }, "Open"),
      ...act));
}

function group(g) {
  const rows = g.orders.filter(o => tab === "all" || (tab === "new" ? o.state === "q" : tab === "paid" ? o.state === "paid" : o.state === "printed"));
  if (!rows.length) return null;
  const paid = rows.filter(o => o.state === "paid");
  const sheets = rows.reduce((s, o) => s + sheetsOf(o), 0);
  return el("section", { class: "group" },
    el("div", { class: "ghead" },
      el("h2", null, g.name || "Class"),
      el("span", { class: "meta" }, rows.length + " order" + (rows.length === 1 ? "" : "s") + " \u00b7 " + sheets + " sheets \u00b7 " + money(rows.reduce((s, o) => s + o.amount, 0))),
      el("button", { class: "printall", "data-batch": g.gid, disabled: paid.length ? null : "" },
        paid.length ? "Print " + paid.length + " paid" : "Nothing paid yet")),
    el("div", { class: "orders" }, ...rows.map(row)));
}

function render() {
  if (!tk) return gate();
  const app = $("#app");
  const st = board?.stats || { queued: 0, paid: 0, printed: 0, money: 0, sheets: 0 };
  const groups = (board?.groups || []).map(group).filter(Boolean);
  app.replaceChildren(
    el("div", { class: "top" },
      el("div", { class: "brand" }, board?.name || "Shop desk", el("small", null, "PrintLoop \u00b7 counter")),
      el("div", { class: "spacer" }),
      el("div", { class: "clock" },
        el("div", null, el("span", { class: "dot" + (err ? " off" : "") }), err ? "reconnecting" : "live"),
        el("div", { id: "clk" }, new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }))),
      el("button", { class: "ghost", "data-act": "out" }, "Sign out")),
    err ? el("div", { class: "err" }, err) : null,
    el("div", { class: "stats" },
      el("div", { class: "tile n" }, el("b", null, st.queued), el("span", null, "unpaid")),
      el("div", { class: "tile p" }, el("b", null, st.paid), el("span", null, "paid \u00b7 to print")),
      el("div", { class: "tile r" }, el("b", null, st.printed), el("span", null, "on the counter")),
      el("div", { class: "tile m" }, el("b", null, money(st.money)), el("span", null, st.sheets + " sheets")),),
    el("div", { class: "tabs" }, ...[["all", "Everything"], ["new", "Unpaid"], ["paid", "To print"], ["printed", "Counter"]]
      .map(([k, l]) => el("button", { class: "tab" + (tab === k ? " on" : ""), "data-tab": k }, l))),
    groups.length ? groups : el("div", { class: "empty" },
      board ? "Nothing in the queue. Orders land here the moment a student sends a file." : "Loading\u2026"));
}

async function load() {
  try { board = await call("/api/desk/board"); err = "" }
  catch (e) { err = e.message }
  render();
}

function start() {
  clearInterval(timer);
  load();
  // a counter screen is left open for hours: poll only while it is the tab in front, and say so when it fails
  timer = setInterval(() => { if (document.visibilityState === "visible" && !busy) load() }, 6000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load() });
}

// ---- acting -----------------------------------------------------------------
async function mark(id, to) {
  busy = true;
  try {
    await call("/api/desk/mark", { method: "POST", json: { ids: [id], to } });
    toast({ paid: "Money in \u00b7 ready to print", printed: "Printed \u00b7 on the counter", collected: "Handed over", cancel: "Sent back to the class" }[to] || "Done");
    await load();
  } catch (e) { toast(e.message) }
  busy = false;
}

async function openFile(id) {
  try {
    const r = await fetch(API + "/api/desk/file?id=" + encodeURIComponent(id), { headers: { authorization: "Bearer " + tk }, cache: "no-store" });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not open the file");
    const b = await r.blob(), u = URL.createObjectURL(b);
    const w = window.open(u, "_blank");
    if (!w) { const a = el("a", { href: u, download: "" }); document.body.append(a); a.click(); a.remove() }
    setTimeout(() => URL.revokeObjectURL(u), 120000);
  } catch (e) { toast(e.message) }
}

/* The batch is the point: one class, one stack, printed chained. This opens the cover sheet first (order codes,
   specs, the total) and then every paid file in the order they arrived, so the shop prints a stack with a front
   page it can tick off — and never has to match a loose sheet to a student by hand. */
async function batch(gid) {
  const g = (board?.groups || []).find(x => x.gid === gid);
  if (!g) return;
  const list = g.orders.filter(o => o.state === "paid");
  if (!list.length) return toast("Nothing paid in this class yet");
  const sheets = list.reduce((s, o) => s + sheetsOf(o), 0), total = list.reduce((s, o) => s + o.amount, 0);
  const w = window.open("", "_blank");
  if (w) {
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Batch \u00b7 ${(g.name || "").replace(/[<&]/g, "")}</title>
<style>body{font:13px/1.5 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:17px;margin:0 0 2px}
p.m{margin:0 0 16px;color:#555;font-size:12px}table{width:100%;border-collapse:collapse}
td,th{text-align:left;padding:6px 4px;border-bottom:1px solid #ddd;font-size:12px}th{font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#777}
td.n{text-align:right;font-variant-numeric:tabular-nums}tr.t td{font-weight:700;border-bottom:0;padding-top:10px}</style>
<h1>${(board?.name || "PrintLoop").replace(/[<&]/g, "")} \u00b7 batch</h1>
<p class="m">${(g.name || "").replace(/[<&]/g, "")}${g.batch ? " \u00b7 batch " + g.batch : ""} \u00b7 ${list.length} orders \u00b7 ${sheets} sheets \u00b7 ${new Date().toLocaleString("en-IN")}</p>
<table><tr><th>#</th><th>File</th><th>Spec</th><th>Student</th><th class="n">Sheets</th><th class="n">Paid</th></tr>
${list.map((o, i) => `<tr><td>${String(i + 1).padStart(2, "0")}</td><td>${(o.file || "").replace(/[<&]/g, "")}</td>
<td>${spec(o)}</td><td>${(o.owner.name || "").replace(/[<&]/g, "")}</td><td class="n">${sheetsOf(o)}</td><td class="n">${money(o.amount)}</td></tr>`).join("")}
<tr class="t"><td colspan="4">Total</td><td class="n">${sheets}</td><td class="n">${money(total)}</td></tr></table>
<p class="m" style="margin-top:14px">Chained print: open each file in this order. Two-sided batches carry a blank page
behind an odd file so the next one starts on a fresh sheet.</p>`);
    w.document.close();
  }
  for (const o of list) { await openFile(o.id); await new Promise(r => setTimeout(r, 700)) }
  toast("Allow pop-ups for this site to open the whole batch at once");
}

document.addEventListener("click", async e => {
  const t = e.target.closest("[data-act],[data-tab],[data-mark],[data-open],[data-batch]");
  if (!t) return;
  if (t.dataset.act === "out") return signOut();
  if (t.dataset.tab) { tab = t.dataset.tab; return render() }
  if (t.dataset.mark) return mark(t.dataset.id, t.dataset.mark);
  if (t.dataset.open) return openFile(t.dataset.open);
  if (t.dataset.batch) return batch(t.dataset.batch);
});

render();
if (tk) start(); else gate();
