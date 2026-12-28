/* ===================================================================
   QA Studio — frontend app (terhubung ke REST API + PostgreSQL)
   =================================================================== */

// ---------- API helper ----------
async function api(path, method = "GET", body) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request gagal");
  return data;
}

function toast(msg, isErr) {
  const t = document.createElement("div");
  t.className = "toast" + (isErr ? " err" : "");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = d => d ? new Date(d).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const STATUS_BADGE = {
  DRAFT: "gray", IN_REVIEW: "amber", APPROVED: "green", REJECTED: "red",
  PLANNED: "gray", RUNNING: "blue", CLOSED: "green", ACTIVE: "green",
  OPEN: "red", IN_PROGRESS: "amber", FIXED: "blue", RETEST: "purple", REOPENED: "red",
  PASS: "green", FAIL: "red", BLOCKED: "amber",
};
const badge = s => `<span class="badge ${STATUS_BADGE[s] || "gray"}">${esc(s)}</span>`;

// ---------- State ----------
const state = {
  projectId: +localStorage.getItem("qa_project") || null,
  tab: "projects",
  cycleId: null,
  testSetId: null,
};

// ===================================================================
// DIAGRAM — detail panel + link ke modul studio
// ===================================================================
const NODE_DETAILS = {
  "create-project": { phase: "Fase 1 · Inisiasi", title: "Create Project", desc: "Inisialisasi proyek pengujian: scope, objektif kualitas, tim, dan timeline.", deliverables: ["Project charter pengujian", "Scope & tim"] },
  "define-cycle": { phase: "Fase 1 · Perencanaan", title: "Define Test Cycle", desc: "Membagi pengujian ke siklus — smoke, regression, UAT — dengan jadwal dan entry/exit criteria.", deliverables: ["Test plan", "Entry & exit criteria"] },
  "req-mgmt": { phase: "Fase 2 · Requirement", title: "Requirement Management", desc: "Mengelola kebutuhan agar setiap requirement testable dan traceable.", deliverables: ["Traceability matrix", "Requirement terprioritas"] },
  "req-review": { phase: "Fase 2 · Requirement", title: "Requirement Review & Approval", desc: "Review bersama stakeholder; requirement harus APPROVED sebelum test case dibuat.", deliverables: ["Sign-off requirement", "Acceptance criteria"] },
  "tc-design": { phase: "Fase 3 · Desain", title: "Test Case Design", desc: "Merancang test case: precondition, steps, expected result, priority.", deliverables: ["Test case", "Test data"] },
  "tc-review": { phase: "Fase 3 · Desain", title: "Test Case Review", desc: "Peer review untuk coverage dan kualitas; hanya test case APPROVED yang masuk test set.", deliverables: ["Test case tervalidasi"] },
  "create-testset": { phase: "Fase 4 · Persiapan", title: "Create Test Set", desc: "Mengelompokkan test case ke test set per fitur/siklus.", deliverables: ["Test set"] },
  "assign-tc": { phase: "Fase 4 · Persiapan", title: "Assign Test Cases", desc: "Mendistribusikan test case ke tester.", deliverables: ["Assignment matrix"] },
  "execution": { phase: "Fase 5 · Eksekusi", title: "Test Execution", desc: "Menjalankan test dan mencatat actual result + evidence.", deliverables: ["Actual result", "Execution log"] },
  "test-result": { phase: "Fase 5 · Eksekusi", title: "Test Result", desc: "Titik keputusan: Pass, Fail, atau Blocked.", deliverables: ["Status per test case"] },
  "create-defect": { phase: "Fase 6 · Defect", title: "Create Defect / Bug", desc: "Mencatat defect: repro steps, severity, priority, evidence. Di aplikasi ini defect otomatis dibuat saat hasil FAIL.", deliverables: ["Bug report", "Severity & priority"] },
  "bugfix-retest": { phase: "Fase 6 · Defect", title: "Bug Fix & Retest", desc: "Fix oleh developer → retest oleh QA → closed atau reopened.", deliverables: ["Verifikasi fix", "Retest record"] },
  "pass": { phase: "Hasil", title: "Pass", desc: "Actual result sesuai expected result.", deliverables: ["Status PASS"] },
  "fail": { phase: "Hasil", title: "Fail", desc: "Actual result tidak sesuai — memicu pembuatan defect.", deliverables: ["Bukti kegagalan"] },
  "blocked": { phase: "Hasil", title: "Blocked", desc: "Tidak bisa dieksekusi karena dependency/env issue.", deliverables: ["Alasan blokir"] },
  "record-passed": { phase: "Fase 7 · Pencatatan", title: "Record Passed", desc: "Semua hasil terekam otomatis ke database untuk audit trail.", deliverables: ["Execution record"] },
  "record-blocked": { phase: "Fase 7 · Pencatatan", title: "Record Blocked", desc: "Test terblokir dicatat beserta alasannya.", deliverables: ["Blocked log"] },
  "test-summary": { phase: "Fase 8 · Pelaporan", title: "Test Summary", desc: "Rekap pass/fail/blocked, coverage, defect — lihat di section Ringkasan.", deliverables: ["Test summary report"] },
  "dashboard": { phase: "Fase 8 · Pelaporan", title: "Quality Dashboard", desc: "Grafik metrik real-time — lihat di section Ringkasan.", deliverables: ["Dashboard metrik"] },
  "final-report": { phase: "Fase 8 · Pelaporan", title: "Final Test Report", desc: "Laporan akhir untuk go/no-go — digenerate otomatis di section Laporan.", deliverables: ["Final report", "Sign-off"] },
};

const nodes = document.querySelectorAll("#flowchart .node");
let pendingTab = null;

function showDetail(key) {
  const d = NODE_DETAILS[key];
  if (!d) return;
  document.getElementById("dpPhase").textContent = d.phase;
  document.getElementById("dpTitle").textContent = d.title;
  document.getElementById("dpDesc").textContent = d.desc;
  const list = document.getElementById("dpDeliverables");
  list.innerHTML = "";
  (d.deliverables || []).forEach(i => {
    const li = document.createElement("li");
    li.textContent = i;
    list.appendChild(li);
  });
  document.getElementById("dpDeliverablesBlock").hidden = !(d.deliverables || []).length;
  document.getElementById("dpOpenModule").hidden = !key;
}

nodes.forEach(node => {
  node.addEventListener("click", () => {
    nodes.forEach(n => n.classList.remove("active"));
    node.classList.add("active");
    pendingTab = node.dataset.tab || null;
    showDetail(node.dataset.key);
  });
});
document.querySelector('.node[data-key="create-project"]').classList.add("active");
showDetail("create-project");

document.getElementById("dpOpenModule").addEventListener("click", () => {
  if (pendingTab === "summary") location.hash = "#summary";
  else if (pendingTab === "report") location.hash = "#report";
  else if (pendingTab) switchTab(pendingTab);
});

// ===================================================================
// STUDIO — modul fungsional
// ===================================================================
const panel = document.getElementById("studioPanel");
const tabBtns = document.querySelectorAll("#studioTabs button");

function switchTab(tab) {
  state.tab = tab;
  tabBtns.forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  renderTab();
}
tabBtns.forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));

async function renderTab() {
  panel.innerHTML = '<p class="loading">Memuat…</p>';
  try {
    await RENDERERS[state.tab]();
    bindPanelActions();
  } catch (e) {
    panel.innerHTML = `<div class="error-box">${esc(e.message)}</div>`;
  }
}

// ---------- util render ----------
const input = (name, label, opts = {}) =>
  `<div class="field ${opts.grow ? "grow" : ""}"><label>${label}</label><input name="${name}" ${opts.attrs || ""} placeholder="${opts.ph || ""}"></div>`;
const selectField = (name, label, options, opts = {}) =>
  `<div class="field"><label>${label}</label><select name="${name}">${options}</select></div>`;
const optList = (arr, fn) => arr.map(x => `<option value="${fn(x)[0]}">${esc(fn(x)[1])}</option>`).join("");

function readForm(form) {
  const data = {};
  new FormData(form).forEach((v, k) => data[k] = v);
  return data;
}

const RENDERERS = {};

// ---------- PROJECTS ----------
RENDERERS.projects = async () => {
  const projects = await api("/api/projects");
  panel.innerHTML = `
    <form class="form-row" data-form="project">
      ${input("code", "Kode", { ph: "ECM", attrs: 'maxlength="6" required' })}
      ${input("name", "Nama Proyek", { ph: "Nama aplikasi", grow: true, attrs: "required" })}
      ${input("description", "Deskripsi", { ph: "Opsional", grow: true })}
      <button class="btn btn-primary btn-sm">Buat Proyek</button>
    </form>
    <div class="table-wrap"><table class="app">
      <tr><th>Kode</th><th>Nama</th><th>Status</th><th>Req</th><th>TC</th><th>Cycle</th><th>Defect</th><th>Aksi</th></tr>
      ${projects.map(p => `
        <tr>
          <td><b>${esc(p.code)}</b></td><td>${esc(p.name)}</td><td>${badge(p.status)}</td>
          <td>${p._count.requirements}</td><td>${p._count.testCases}</td>
          <td>${p._count.cycles}</td><td>${p._count.defects}</td>
          <td>${p.id === state.projectId
            ? '<span class="badge blue">AKTIF</span>'
            : `<button class="btn-act" data-act="activate-project" data-id="${p.id}">Jadikan Aktif</button>`}
          </td>
        </tr>`).join("")}
    </table></div>`;
};

// ---------- CYCLES ----------
RENDERERS.cycles = async () => {
  const cycles = await api(`/api/cycles?projectId=${state.projectId}`);
  panel.innerHTML = `
    <form class="form-row" data-form="cycle">
      ${input("name", "Nama Cycle", { ph: "Sprint 3 - UAT", grow: true, attrs: "required" })}
      ${input("goal", "Tujuan", { ph: "Opsional", grow: true })}
      ${input("startDate", "Mulai", { attrs: 'type="date"' })}
      ${input("endDate", "Selesai", { attrs: 'type="date"' })}
      <button class="btn btn-primary btn-sm">Buat Cycle</button>
    </form>
    <div class="table-wrap"><table class="app">
      <tr><th>Nama</th><th>Tujuan</th><th>Periode</th><th>Test Set</th><th>Status</th><th>Aksi</th></tr>
      ${cycles.map(c => `
        <tr>
          <td><b>${esc(c.name)}</b></td><td>${esc(c.goal || "—")}</td>
          <td>${fmtDate(c.startDate)} – ${fmtDate(c.endDate)}</td>
          <td>${c.testSets.length} set</td><td>${badge(c.status)}</td>
          <td>
            ${c.status === "PLANNED" ? `<button class="btn-act success" data-act="cycle-status" data-id="${c.id}" data-status="RUNNING">▶ Mulai</button>` : ""}
            ${c.status === "RUNNING" ? `<button class="btn-act" data-act="cycle-status" data-id="${c.id}" data-status="CLOSED">✔ Tutup</button>` : ""}
          </td>
        </tr>`).join("") || `<tr class="empty-row"><td colspan="6">Belum ada cycle</td></tr>`}
    </table></div>`;
};

// ---------- REQUIREMENTS ----------
RENDERERS.requirements = async () => {
  const reqs = await api(`/api/requirements?projectId=${state.projectId}`);
  panel.innerHTML = `
    <form class="form-row" data-form="requirement">
      ${input("code", "Kode", { ph: "REQ-007", attrs: "required" })}
      ${input("title", "Judul Requirement", { ph: "User dapat …", grow: true, attrs: "required" })}
      <button class="btn btn-primary btn-sm">Tambah</button>
    </form>
    <div class="table-wrap"><table class="app">
      <tr><th>Kode</th><th>Judul</th><th>Test Case</th><th>Status</th><th>Aksi</th></tr>
      ${reqs.map(r => `
        <tr>
          <td><b>${esc(r.code)}</b></td><td>${esc(r.title)}</td>
          <td>${r._count.testCases}</td><td>${badge(r.status)}</td>
          <td>
            ${r.status === "DRAFT" ? `<button class="btn-act" data-act="req-status" data-id="${r.id}" data-status="IN_REVIEW">Kirim Review</button>` : ""}
            ${r.status === "IN_REVIEW" ? `<button class="btn-act success" data-act="req-status" data-id="${r.id}" data-status="APPROVED">✔ Approve</button><button class="btn-act danger" data-act="req-status" data-id="${r.id}" data-status="REJECTED">✖ Reject</button>` : ""}
            ${r.status === "REJECTED" ? `<button class="btn-act" data-act="req-status" data-id="${r.id}" data-status="IN_REVIEW">Review Ulang</button>` : ""}
          </td>
        </tr>`).join("") || `<tr class="empty-row"><td colspan="5">Belum ada requirement</td></tr>`}
    </table></div>`;
};

// ---------- TEST CASES ----------
RENDERERS.testcases = async () => {
  const [tcs, reqs] = await Promise.all([
    api(`/api/testcases?projectId=${state.projectId}`),
    api(`/api/requirements?projectId=${state.projectId}`),
  ]);
  const approvedReqs = reqs.filter(r => r.status === "APPROVED");
  panel.innerHTML = `
    <form class="form-row" data-form="testcase">
      ${input("code", "Kode", { ph: "TC-013", attrs: "required" })}
      ${input("title", "Judul Test Case", { ph: "Verifikasi …", grow: true, attrs: "required" })}
      ${selectField("requirementId", "Requirement", '<option value="">— tanpa —</option>' + optList(approvedReqs, r => [r.id, `${r.code} · ${r.title}`]))}
      ${selectField("priority", "Prioritas", ["LOW", "MEDIUM", "HIGH", "CRITICAL"].map(p => `<option>${p}</option>`).join(""))}
      <button class="btn btn-primary btn-sm">Tambah</button>
    </form>
    ${approvedReqs.length === 0 ? '<p class="error-box">Belum ada requirement APPROVED — approve dulu di tab Requirement untuk menautkan test case.</p>' : ""}
    <div class="table-wrap"><table class="app">
      <tr><th>Kode</th><th>Judul</th><th>Requirement</th><th>Prioritas</th><th>Status</th><th>Aksi</th></tr>
      ${tcs.map(t => `
        <tr>
          <td><b>${esc(t.code)}</b></td><td>${esc(t.title)}</td>
          <td>${t.requirement ? esc(t.requirement.code) : "—"}</td>
          <td>${badge(t.priority)}</td><td>${badge(t.status)}</td>
          <td>
            ${t.status === "DRAFT" ? `<button class="btn-act" data-act="tc-status" data-id="${t.id}" data-status="IN_REVIEW">Kirim Review</button>` : ""}
            ${t.status === "IN_REVIEW" ? `<button class="btn-act success" data-act="tc-status" data-id="${t.id}" data-status="APPROVED">✔ Approve</button><button class="btn-act" data-act="tc-status" data-id="${t.id}" data-status="DRAFT">↩ Draft</button>` : ""}
          </td>
        </tr>`).join("") || `<tr class="empty-row"><td colspan="6">Belum ada test case</td></tr>`}
    </table></div>`;
};

// ---------- TEST SETS & ASSIGN ----------
RENDERERS.testsets = async () => {
  const cycles = await api(`/api/cycles?projectId=${state.projectId}`);
  if (!state.cycleId || !cycles.find(c => c.id === state.cycleId)) {
    state.cycleId = cycles.find(c => c.status === "RUNNING")?.id || cycles[0]?.id || null;
  }
  const sets = state.cycleId ? await api(`/api/testsets?cycleId=${state.cycleId}`) : [];
  const approvedTcs = await api(`/api/testcases?projectId=${state.projectId}`)
    .then(t => t.filter(x => x.status === "APPROVED"));

  panel.innerHTML = `
    <div class="form-row">
      ${selectField("cycleSel", "Cycle", optList(cycles, c => [c.id, `${c.name} (${c.status})`]))}
      <button class="btn btn-ghost btn-sm" id="loadSets">Muat</button>
    </div>
    <form class="form-row" data-form="testset">
      ${input("name", "Nama Test Set", { ph: "Regression - Payment", grow: true, attrs: "required" })}
      ${input("description", "Deskripsi", { ph: "Opsional", grow: true })}
      <button class="btn btn-primary btn-sm">Buat Test Set</button>
    </form>
    ${sets.map(s => `
      <div class="sub-block">
        <h4>${esc(s.name)}</h4>
        <p class="muted">${esc(s.description || "")} · ${s.items.length} test case</p>
        <form class="form-row" data-form="additem" data-set="${s.id}">
          ${selectField("testCaseId", "Tambah Test Case (APPROVED)",
            optList(approvedTcs.filter(t => !s.items.some(i => i.testCaseId === t.id)), t => [t.id, `${t.code} · ${t.title}`]))}
          ${input("assignee", "Assign ke", { ph: "Nama tester" })}
          <button class="btn btn-ghost btn-sm">+ Tambah</button>
        </form>
        <div class="table-wrap"><table class="app">
          <tr><th>Kode</th><th>Judul</th><th>Assignee</th><th>Hasil Terakhir</th><th>Aksi</th></tr>
          ${s.items.map(i => `
            <tr>
              <td><b>${esc(i.testCase.code)}</b></td><td>${esc(i.testCase.title)}</td>
              <td>
                <input class="assignee-input" data-id="${i.id}" value="${esc(i.assignee || "")}" placeholder="Belum di-assign" style="border:1px solid var(--border);border-radius:6px;padding:4px 8px;font:inherit;font-size:.82rem">
              </td>
              <td>${i.executions.length ? badge(i.executions[0].status) : '<span class="badge gray">BELUM</span>'}</td>
              <td><button class="btn-act danger" data-act="del-item" data-id="${i.id}">Hapus</button></td>
            </tr>`).join("") || `<tr class="empty-row"><td colspan="5">Belum ada item</td></tr>`}
        </table></div>
      </div>`).join("") || '<p class="muted">Pilih cycle untuk melihat test set.</p>'}`;

  document.getElementById("loadSets").addEventListener("click", () => {
    state.cycleId = +panel.querySelector('[name="cycleSel"]').value;
    renderTab();
  });
  panel.querySelector('[name="cycleSel"]').value = state.cycleId || "";
};

// ---------- EXECUTION ----------
RENDERERS.execution = async () => {
  const cycles = await api(`/api/cycles?projectId=${state.projectId}`);
  if (!state.cycleId) state.cycleId = cycles.find(c => c.status === "RUNNING")?.id || cycles[0]?.id || null;
  const sets = state.cycleId ? await api(`/api/testsets?cycleId=${state.cycleId}`) : [];
  if (!state.testSetId || !sets.find(s => s.id === state.testSetId)) state.testSetId = sets[0]?.id || null;
  const set = sets.find(s => s.id === state.testSetId);

  panel.innerHTML = `
    <div class="form-row">
      ${selectField("cycleSel", "Cycle", optList(cycles, c => [c.id, `${c.name} (${c.status})`]))}
      ${selectField("setSel", "Test Set", optList(sets, s => [s.id, s.name]))}
      <button class="btn btn-ghost btn-sm" id="loadExec">Muat</button>
    </div>
    ${set ? `
      <div class="table-wrap"><table class="app">
        <tr><th>Kode</th><th>Judul</th><th>Assignee</th><th>Riwayat</th><th>Hasil Terakhir</th><th>Catat Hasil</th></tr>
        ${set.items.map(i => `
          <tr>
            <td><b>${esc(i.testCase.code)}</b></td><td>${esc(i.testCase.title)}</td>
            <td>${esc(i.assignee || "—")}</td>
            <td>${i.executions.length}x</td>
            <td>${i.executions.length ? badge(i.executions[0].status) : '<span class="badge gray">BELUM</span>'}</td>
            <td>
              <button class="btn-act success" data-act="exec" data-id="${i.id}" data-status="PASS">Pass</button>
              <button class="btn-act danger" data-act="exec" data-id="${i.id}" data-status="FAIL">Fail</button>
              <button class="btn-act" data-act="exec" data-id="${i.id}" data-status="BLOCKED">Blocked</button>
            </td>
          </tr>`).join("") || `<tr class="empty-row"><td colspan="6">Test set kosong — tambahkan item di tab Test Set</td></tr>`}
      </table></div>` : '<p class="muted">Pilih cycle & test set untuk mulai eksekusi.</p>'}`;

  document.getElementById("loadExec").addEventListener("click", () => {
    state.cycleId = +panel.querySelector('[name="cycleSel"]').value;
    state.testSetId = +panel.querySelector('[name="setSel"]').value || null;
    renderTab();
  });
  if (state.cycleId) panel.querySelector('[name="cycleSel"]').value = state.cycleId;
  if (state.testSetId) panel.querySelector('[name="setSel"]').value = state.testSetId;
};

// ---------- DEFECTS ----------
RENDERERS.defects = async () => {
  const defects = await api(`/api/defects?projectId=${state.projectId}`);
  panel.innerHTML = `
    <form class="form-row" data-form="defect">
      ${input("title", "Judul Defect", { ph: "Error saat …", grow: true, attrs: "required" })}
      ${selectField("severity", "Severity", ["LOW", "MEDIUM", "HIGH", "CRITICAL"].map(s => `<option>${s}</option>`).join(""))}
      <button class="btn btn-primary btn-sm">Catat Defect</button>
    </form>
    <div class="table-wrap"><table class="app">
      <tr><th>Kode</th><th>Judul</th><th>Severity</th><th>Status</th><th>Dari Test</th><th>Aksi</th></tr>
      ${defects.map(d => `
        <tr>
          <td><b>${esc(d.code)}</b></td><td>${esc(d.title)}</td>
          <td>${badge(d.severity)}</td><td>${badge(d.status)}</td>
          <td>${d.execution?.testSetItem?.testCase?.code || "—"}</td>
          <td>
            ${d.status === "OPEN" ? `<button class="btn-act" data-act="def-status" data-id="${d.id}" data-status="IN_PROGRESS">Mulai Perbaikan</button>` : ""}
            ${d.status === "IN_PROGRESS" ? `<button class="btn-act" data-act="def-status" data-id="${d.id}" data-status="FIXED">Tandai Fixed</button>` : ""}
            ${d.status === "FIXED" ? `<button class="btn-act" data-act="def-status" data-id="${d.id}" data-status="RETEST">Kirim Retest</button>` : ""}
            ${d.status === "RETEST" ? `<button class="btn-act success" data-act="retest-result" data-id="${d.id}" data-result="PASS">✔ Lolos</button><button class="btn-act danger" data-act="retest-result" data-id="${d.id}" data-result="FAIL">✖ Masih Gagal</button>` : ""}
            ${d.status === "REOPENED" ? `<button class="btn-act" data-act="def-status" data-id="${d.id}" data-status="IN_PROGRESS">Perbaiki Lagi</button>` : ""}
          </td>
        </tr>`).join("") || `<tr class="empty-row"><td colspan="6">Belum ada defect 🎉</td></tr>`}
    </table></div>`;
};

// ---------- actions & forms (event delegation) ----------
function bindPanelActions() {
  panel.querySelectorAll("form[data-form]").forEach(f => {
    f.addEventListener("submit", onFormSubmit);
  });
  panel.querySelectorAll("[data-act]").forEach(btn => {
    btn.addEventListener("click", onAction);
  });
  panel.querySelectorAll(".assignee-input").forEach(inp => {
    inp.addEventListener("change", async () => {
      await api(`/api/items/${inp.dataset.id}`, "PATCH", { assignee: inp.value });
      toast("Assignee diperbarui");
      refreshAll();
    });
  });
}

async function onFormSubmit(e) {
  e.preventDefault();
  const data = readForm(e.target);
  try {
    switch (e.target.dataset.form) {
      case "project":
        await api("/api/projects", "POST", data);
        toast("Proyek dibuat"); break;
      case "cycle":
        await api("/api/cycles", "POST", { ...data, projectId: state.projectId });
        toast("Cycle dibuat"); break;
      case "requirement":
        await api("/api/requirements", "POST", { ...data, projectId: state.projectId });
        toast("Requirement ditambahkan"); break;
      case "testcase":
        await api("/api/testcases", "POST", { ...data, projectId: state.projectId });
        toast("Test case ditambahkan"); break;
      case "testset":
        await api("/api/testsets", "POST", { ...data, cycleId: state.cycleId });
        toast("Test set dibuat"); break;
      case "additem":
        await api(`/api/testsets/${e.target.dataset.set}/items`, "POST", data);
        toast("Test case masuk test set"); break;
      case "defect":
        await api("/api/defects", "POST", { ...data, projectId: state.projectId });
        toast("Defect dicatat"); break;
    }
    await refreshAll();
  } catch (err) { toast(err.message, true); }
}

async function onAction(e) {
  const { act, id, status } = e.currentTarget.dataset;
  try {
    switch (act) {
      case "activate-project":
        setProject(+id); return;
      case "cycle-status":
        await api(`/api/cycles/${id}`, "PATCH", { status }); break;
      case "req-status":
        await api(`/api/requirements/${id}`, "PATCH", { status }); break;
      case "tc-status":
        await api(`/api/testcases/${id}`, "PATCH", { status }); break;
      case "del-item":
        await api(`/api/items/${id}`, "DELETE"); break;
      case "def-status":
        await api(`/api/defects/${id}`, "PATCH", { status }); break;
      case "retest-result":
        await api(`/api/defects/${id}/retest-result`, "POST", { result: e.currentTarget.dataset.result });
        toast(e.currentTarget.dataset.result === "PASS" ? "Defect closed ✔" : "Defect reopened ✖"); break;
      case "exec":
        await recordExecution(+id, e.currentTarget.dataset.status); break;
    }
    await refreshAll();
  } catch (err) { toast(err.message, true); }
}

// FAIL → tanya apakah sekaligus buat defect (sesuai diagram: Fail → Create Defect)
async function recordExecution(itemId, status) {
  let defect = null;
  if (status === "FAIL") {
    const title = prompt("FAIL tercatat. Judul defect (kosongkan untuk skip pembuatan bug):");
    if (title) {
      const severity = prompt("Severity (LOW/MEDIUM/HIGH/CRITICAL):", "HIGH") || "MEDIUM";
      defect = { title, severity: severity.toUpperCase() };
    }
  }
  let actualResult = null;
  if (status === "BLOCKED") actualResult = prompt("Alasan blocked:", "Menunggu environment/dependency") || "Blocked";
  const res = await api(`/api/items/${itemId}/executions`, "POST", { status, actualResult, defect });
  toast(`Hasil ${status} tercatat${res.defect ? ` — defect ${res.defect.code} dibuat` : ""}`);
}

// ===================================================================
// PROJECT SELECTOR
// ===================================================================
const projectSelect = document.getElementById("projectSelect");
async function loadProjects() {
  const projects = await api("/api/projects");
  if (!projects.length) {
    panel.innerHTML = '<p class="error-box">Belum ada proyek. Buat proyek pertama di tab Proyek.</p>';
    return;
  }
  if (!state.projectId || !projects.find(p => p.id === state.projectId)) {
    state.projectId = projects[0].id;
  }
  localStorage.setItem("qa_project", state.projectId);
  projectSelect.innerHTML = projects.map(p =>
    `<option value="${p.id}" ${p.id === state.projectId ? "selected" : ""}>${esc(p.code)} — ${esc(p.name)}</option>`
  ).join("");
}
projectSelect.addEventListener("change", () => setProject(+projectSelect.value));
function setProject(id) {
  state.projectId = id;
  state.cycleId = null; state.testSetId = null;
  localStorage.setItem("qa_project", id);
  loadProjects().then(refreshAll);
}

// ===================================================================
// CHARTS (SVG murni, data dari API)
// ===================================================================
const SVG_NS = "http://www.w3.org/2000/svg";
const easeOut = p => 1 - Math.pow(1 - p, 3);
function svgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}
function animate(duration, onFrame) {
  const start = performance.now();
  const tick = now => {
    const p = Math.min((now - start) / duration, 1);
    onFrame(easeOut(p));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderDonut(resultDist) {
  const wrap = document.getElementById("donutChart");
  wrap.innerHTML = "";
  const data = [
    { label: "Pass", value: resultDist.PASS || 0, color: "#3d7bc4" },
    { label: "Fail", value: resultDist.FAIL || 0, color: "#d96a6a" },
    { label: "Blocked", value: resultDist.BLOCKED || 0, color: "#e0a93e" },
  ];
  const total = data.reduce((s, d) => s + d.value, 0);
  const R = 62, C = 2 * Math.PI * R;
  const svg = svgEl("svg", { viewBox: "0 0 180 180", class: "donut-svg" });
  svg.appendChild(svgEl("circle", { cx: 90, cy: 90, r: R, class: "donut-bg" }));
  let acc = 0;
  const segs = data.filter(d => d.value > 0).map(d => {
    const len = (d.value / total) * C;
    const seg = svgEl("circle", {
      cx: 90, cy: 90, r: R, class: "donut-seg", stroke: d.color,
      "stroke-dasharray": `0 ${C}`, "stroke-dashoffset": -acc,
      transform: "rotate(-90 90 90)",
    });
    acc += len;
    seg.dataset.len = len;
    svg.appendChild(seg);
    return seg;
  });
  const t1 = svgEl("text", { x: 90, y: 86, class: "donut-total" }); t1.textContent = total;
  const t2 = svgEl("text", { x: 90, y: 106, class: "donut-total-label" }); t2.textContent = "Eksekusi";
  svg.appendChild(t1); svg.appendChild(t2);
  const legend = document.createElement("div");
  legend.className = "donut-legend";
  data.forEach(d => {
    const s = document.createElement("span");
    s.innerHTML = `<i style="background:${d.color}"></i>${d.label} <b>${d.value}</b>`;
    legend.appendChild(s);
  });
  wrap.appendChild(svg); wrap.appendChild(legend);
  animate(1000, p => segs.forEach(seg => {
    const len = +seg.dataset.len * p;
    seg.setAttribute("stroke-dasharray", `${len} ${C - len}`);
  }));
}

function renderBar(severityDist) {
  const wrap = document.getElementById("barChart");
  wrap.innerHTML = "";
  const data = [
    { label: "Critical", value: severityDist.CRITICAL || 0, color: "#b34040" },
    { label: "High", value: severityDist.HIGH || 0, color: "#d96a6a" },
    { label: "Medium", value: severityDist.MEDIUM || 0, color: "#3d7bc4" },
    { label: "Low", value: severityDist.LOW || 0, color: "#8fb4dd" },
  ];
  const W = 360, H = 200, base = 160, barW = 52, gap = (W - data.length * barW) / (data.length + 1);
  const maxV = Math.max(...data.map(d => d.value), 5);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg" });
  svg.appendChild(svgEl("line", { x1: 0, y1: base, x2: W, y2: base, class: "chart-gridline" }));
  const bars = data.map((d, i) => {
    const x = gap + i * (barW + gap);
    const fullH = (d.value / maxV) * (base - 30);
    const rect = svgEl("rect", { x, y: base, width: barW, height: 0, rx: 8, fill: d.color });
    svg.appendChild(rect);
    const val = svgEl("text", { x: x + barW / 2, y: base - fullH - 8, class: "chart-value-label" });
    val.textContent = d.value; val.style.opacity = 0; svg.appendChild(val);
    const lbl = svgEl("text", { x: x + barW / 2, y: base + 20, class: "chart-axis-label", "text-anchor": "middle" });
    lbl.textContent = d.label; svg.appendChild(lbl);
    return { rect, val, fullH };
  });
  wrap.appendChild(svg);
  animate(900, p => bars.forEach(({ rect, val, fullH }) => {
    const h = fullH * p;
    rect.setAttribute("y", base - h); rect.setAttribute("height", h);
    val.style.opacity = p;
  }));
}

function renderLine(trend) {
  const wrap = document.getElementById("lineChart");
  const legend = document.getElementById("lineLegend");
  wrap.innerHTML = ""; legend.innerHTML = "";
  const W = 560, H = 230, padL = 40, padR = 16, padT = 14, padB = 34;
  const names = trend.map(t => t.name);
  const maxV = Math.max(...trend.map(t => t.executed), 10);
  const x = i => padL + i * (W - padL - padR) / Math.max(names.length - 1, 1);
  const y = v => H - padB - (v / maxV) * (H - padT - padB);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg" });
  for (let v = 0; v <= maxV; v += Math.ceil(maxV / 4)) {
    svg.appendChild(svgEl("line", { x1: padL, y1: y(v), x2: W - padR, y2: y(v), class: "chart-gridline" }));
    const t = svgEl("text", { x: padL - 8, y: y(v) + 4, class: "chart-axis-label", "text-anchor": "end" });
    t.textContent = v; svg.appendChild(t);
  }
  names.forEach((c, i) => {
    const t = svgEl("text", { x: x(i), y: H - 10, class: "chart-axis-label", "text-anchor": "middle" });
    t.textContent = c.length > 14 ? c.slice(0, 13) + "…" : c;
    t.setAttribute("title", c);
    svg.appendChild(t);
  });
  const series = [
    { name: "Executed", color: "#8fb4dd", key: "executed" },
    { name: "Passed", color: "#1a4e8a", key: "passed" },
  ];
  const paths = series.map(s => {
    const dAttr = trend.map((t, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(t[s.key])}`).join(" ");
    const path = svgEl("path", {
      d: dAttr, fill: "none", stroke: s.color, "stroke-width": 2.5,
      "stroke-linecap": "round", "stroke-linejoin": "round",
      pathLength: 100, "stroke-dasharray": 100, "stroke-dashoffset": 100,
    });
    svg.appendChild(path);
    trend.forEach((t, i) => {
      svg.appendChild(svgEl("circle", { cx: x(i), cy: y(t[s.key]), r: 4, fill: "#fff", stroke: s.color, "stroke-width": 2 }));
    });
    const lg = document.createElement("span");
    lg.innerHTML = `<i style="background:${s.color}"></i>${s.name}`;
    legend.appendChild(lg);
    return path;
  });
  wrap.appendChild(svg);
  animate(1200, p => paths.forEach(path => path.setAttribute("stroke-dashoffset", 100 - 100 * p)));
}

// ===================================================================
// METRICS + REPORT loaders
// ===================================================================
async function loadMetrics() {
  if (!state.projectId) return;
  const m = await api(`/api/metrics?projectId=${state.projectId}`);
  document.getElementById("kpiTc").textContent = m.kpi.totalTestCase;
  document.getElementById("kpiPass").textContent = m.kpi.passRate + "%";
  document.getElementById("kpiDefect").textContent = m.kpi.openDefect;
  document.getElementById("kpiCov").textContent = m.kpi.coverage + "%";
  renderDonut(m.resultDist);
  renderBar(m.severityDist);
  renderLine(m.trend);
}

async function loadReport() {
  if (!state.projectId) return;
  const r = await api(`/api/report?projectId=${state.projectId}`);
  const card = document.getElementById("reportCard");
  card.innerHTML = `
    <h3>Final Test Report — ${esc(r.project.name)}</h3>
    <p class="rep-meta">Kode proyek: ${esc(r.project.code)} · Digenerate ${new Date(r.generatedAt).toLocaleString("id-ID")}</p>
    <div class="rep-kpis">
      <div><b>${r.execution.total}</b><span>Total Eksekusi</span></div>
      <div><b>${r.execution.PASS}</b><span>Pass</span></div>
      <div><b>${r.execution.FAIL}</b><span>Fail</span></div>
      <div><b>${r.execution.BLOCKED}</b><span>Blocked</span></div>
    </div>
    <h4>Test Cycle</h4>
    <div class="table-wrap"><table class="app">
      <tr><th>Cycle</th><th>Periode</th><th>Status</th></tr>
      ${r.cycles.map(c => `<tr><td>${esc(c.name)}</td><td>${fmtDate(c.startDate)} – ${fmtDate(c.endDate)}</td><td>${badge(c.status)}</td></tr>`).join("")}
    </table></div>
    <h4>Requirement</h4>
    <div class="table-wrap"><table class="app">
      <tr><th>Kode</th><th>Judul</th><th>Status</th><th>Test Case</th></tr>
      ${r.requirements.map(x => `<tr><td>${esc(x.code)}</td><td>${esc(x.title)}</td><td>${badge(x.status)}</td><td>${x.testCases}</td></tr>`).join("")}
    </table></div>
    <h4>Defect</h4>
    <div class="table-wrap"><table class="app">
      <tr><th>Kode</th><th>Judul</th><th>Severity</th><th>Status</th></tr>
      ${r.defects.map(d => `<tr><td>${esc(d.code)}</td><td>${esc(d.title)}</td><td>${badge(d.severity)}</td><td>${badge(d.status)}</td></tr>`).join("")}
    </table></div>`;
}

// ===================================================================
// HERO + refresh semua data live
// ===================================================================
async function loadHero() {
  const o = await api("/api/overview");
  animateCount("statProjects", o.projects);
  animateCount("statTestCases", o.testCases);
  animateCount("statExecutions", o.executions);
  animateCount("statDefects", o.defects);
}
function animateCount(id, target) {
  const el = document.getElementById(id);
  const start = performance.now();
  const tick = now => {
    const p = Math.min((now - start) / 900, 1);
    el.textContent = Math.round(target * easeOut(p));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function refreshAll() {
  await Promise.all([renderTab(), loadMetrics(), loadReport(), loadHero()]);
}

// ===================================================================
// Reveal + mobile nav
// ===================================================================
const revealTargets = document.querySelectorAll(
  ".section-title, .flowchart-wrap, .detail-panel, .kpi-card, .chart-card, .report-card, .contact-inner, .studio-panel, .studio-bar"
);
revealTargets.forEach(el => el.classList.add("reveal"));
const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("visible"); revealObserver.unobserve(e.target); }
  });
}, { threshold: 0.1 });
revealTargets.forEach(el => revealObserver.observe(el));

const navToggle = document.getElementById("navToggle");
const navLinks = document.getElementById("navLinks");
navToggle.addEventListener("click", () => navLinks.classList.toggle("open"));
navLinks.querySelectorAll("a").forEach(a => a.addEventListener("click", () => navLinks.classList.remove("open")));

// ===================================================================
// BOOT
// ===================================================================
(async () => {
  try {
    await loadProjects();
    await refreshAll();
  } catch (e) {
    panel.innerHTML = `<div class="error-box">Gagal terhubung ke API: ${esc(e.message)}. Pastikan server berjalan (node server.js).</div>`;
  }
})();
