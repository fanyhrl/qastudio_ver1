const express = require("express");
const path = require("path");
const { startDatabase, stopDatabase } = require("./db");
const { PrismaClient } = require("@prisma/client");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

let prisma; // diinisialisasi setelah embedded Postgres + DATABASE_URL siap

const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error(e);
  res.status(400).json({ error: e.message });
});

// ================= PROJECT =================
app.get("/api/projects", wrap(async (req, res) => {
  const projects = await prisma.project.findMany({
    orderBy: { id: "asc" },
    include: {
      _count: { select: { requirements: true, testCases: true, defects: true, cycles: true } },
    },
  });
  res.json(projects);
}));

app.post("/api/projects", wrap(async (req, res) => {
  const { name, code, description } = req.body;
  if (!name || !code) throw new Error("name dan code wajib diisi");
  res.json(await prisma.project.create({ data: { name, code: code.toUpperCase(), description } }));
}));

app.patch("/api/projects/:id", wrap(async (req, res) => {
  res.json(await prisma.project.update({ where: { id: +req.params.id }, data: req.body }));
}));

// ================= TEST CYCLE =================
app.get("/api/cycles", wrap(async (req, res) => {
  res.json(await prisma.testCycle.findMany({
    where: { projectId: +req.query.projectId },
    orderBy: { id: "asc" },
    include: { testSets: { include: { _count: { select: { items: true } } } } },
  }));
}));

app.post("/api/cycles", wrap(async (req, res) => {
  const { projectId, name, goal, startDate, endDate } = req.body;
  if (!projectId || !name) throw new Error("projectId dan name wajib diisi");
  res.json(await prisma.testCycle.create({
    data: {
      projectId: +projectId, name, goal,
      startDate: startDate ? new Date(startDate) : null,
      endDate: endDate ? new Date(endDate) : null,
    },
  }));
}));

app.patch("/api/cycles/:id", wrap(async (req, res) => {
  res.json(await prisma.testCycle.update({ where: { id: +req.params.id }, data: req.body }));
}));

// ================= REQUIREMENT =================
app.get("/api/requirements", wrap(async (req, res) => {
  res.json(await prisma.requirement.findMany({
    where: { projectId: +req.query.projectId },
    orderBy: { code: "asc" },
    include: { _count: { select: { testCases: true } } },
  }));
}));

app.post("/api/requirements", wrap(async (req, res) => {
  const { projectId, code, title, description } = req.body;
  if (!projectId || !code || !title) throw new Error("projectId, code, dan title wajib diisi");
  res.json(await prisma.requirement.create({
    data: { projectId: +projectId, code, title, description },
  }));
}));

const REQ_FLOW = { DRAFT: ["IN_REVIEW"], IN_REVIEW: ["APPROVED", "REJECTED"], REJECTED: ["IN_REVIEW"] };
app.patch("/api/requirements/:id", wrap(async (req, res) => {
  const req_ = await prisma.requirement.findUnique({ where: { id: +req.params.id } });
  const next = req.body.status;
  if (next && !(REQ_FLOW[req_.status] || []).includes(next))
    throw new Error(`Transisi ${req_.status} → ${next} tidak valid`);
  res.json(await prisma.requirement.update({ where: { id: req_.id }, data: { status: next } }));
}));

// ================= TEST CASE =================
app.get("/api/testcases", wrap(async (req, res) => {
  res.json(await prisma.testCase.findMany({
    where: { projectId: +req.query.projectId },
    orderBy: { code: "asc" },
    include: { requirement: { select: { code: true, title: true } } },
  }));
}));

app.post("/api/testcases", wrap(async (req, res) => {
  const { projectId, requirementId, code, title, preconditions, steps, expectedResult, priority } = req.body;
  if (!projectId || !code || !title) throw new Error("projectId, code, dan title wajib diisi");
  if (requirementId) {
    const r = await prisma.requirement.findUnique({ where: { id: +requirementId } });
    if (!r || r.status !== "APPROVED") throw new Error("Requirement harus berstatus APPROVED");
  }
  res.json(await prisma.testCase.create({
    data: {
      projectId: +projectId, requirementId: requirementId ? +requirementId : null,
      code, title, preconditions, steps, expectedResult, priority: priority || "MEDIUM",
    },
  }));
}));

const TC_FLOW = { DRAFT: ["IN_REVIEW"], IN_REVIEW: ["APPROVED", "DRAFT"] };
app.patch("/api/testcases/:id", wrap(async (req, res) => {
  const tc = await prisma.testCase.findUnique({ where: { id: +req.params.id } });
  const next = req.body.status;
  if (next && !(TC_FLOW[tc.status] || []).includes(next))
    throw new Error(`Transisi ${tc.status} → ${next} tidak valid`);
  res.json(await prisma.testCase.update({ where: { id: tc.id }, data: req.body }));
}));

// ================= TEST SET & ASSIGN =================
app.get("/api/testsets", wrap(async (req, res) => {
  res.json(await prisma.testSet.findMany({
    where: { cycleId: +req.query.cycleId },
    orderBy: { id: "asc" },
    include: { items: { include: { testCase: true, executions: { orderBy: { executedAt: "desc" } } } } },
  }));
}));

app.post("/api/testsets", wrap(async (req, res) => {
  const { cycleId, name, description } = req.body;
  if (!cycleId || !name) throw new Error("cycleId dan name wajib diisi");
  res.json(await prisma.testSet.create({ data: { cycleId: +cycleId, name, description } }));
}));

app.post("/api/testsets/:id/items", wrap(async (req, res) => {
  const tc = await prisma.testCase.findUnique({ where: { id: +req.body.testCaseId } });
  if (!tc || tc.status !== "APPROVED") throw new Error("Test case harus berstatus APPROVED");
  res.json(await prisma.testSetItem.create({
    data: { testSetId: +req.params.id, testCaseId: tc.id, assignee: req.body.assignee || null },
  }));
}));

app.patch("/api/items/:id", wrap(async (req, res) => {
  res.json(await prisma.testSetItem.update({
    where: { id: +req.params.id }, data: { assignee: req.body.assignee },
  }));
}));

app.delete("/api/items/:id", wrap(async (req, res) => {
  res.json(await prisma.testSetItem.delete({ where: { id: +req.params.id } }));
}));

// ================= EXECUTION =================
app.post("/api/items/:id/executions", wrap(async (req, res) => {
  const { status, actualResult, executedBy, isRetest, defect } = req.body;
  if (!["PASS", "FAIL", "BLOCKED"].includes(status)) throw new Error("status harus PASS/FAIL/BLOCKED");
  const item = await prisma.testSetItem.findUnique({
    where: { id: +req.params.id },
    include: { testCase: true },
  });
  const execution = await prisma.testExecution.create({
    data: {
      testSetItemId: item.id, status, actualResult,
      executedBy: executedBy || item.assignee, isRetest: !!isRetest,
    },
  });
  // FAIL → otomatis buat defect bila diminta
  let createdDefect = null;
  if (status === "FAIL" && defect && defect.title) {
    const count = await prisma.defect.count();
    createdDefect = await prisma.defect.create({
      data: {
        code: `BUG-${String(count + 1).padStart(3, "0")}`,
        projectId: item.testCase.projectId,
        executionId: execution.id,
        title: defect.title,
        description: defect.description || `Terdeteksi saat eksekusi ${item.testCase.code}`,
        severity: defect.severity || "MEDIUM",
        priority: defect.severity || "MEDIUM",
      },
    });
  }
  res.json({ execution, defect: createdDefect });
}));

app.get("/api/executions", wrap(async (req, res) => {
  res.json(await prisma.testExecution.findMany({
    where: { testSetItem: { testCase: { projectId: +req.query.projectId } } },
    orderBy: { executedAt: "desc" },
    include: { testSetItem: { include: { testCase: { select: { code: true, title: true } }, testSet: { select: { name: true } } } } },
    take: 100,
  }));
}));

// ================= DEFECT =================
app.get("/api/defects", wrap(async (req, res) => {
  res.json(await prisma.defect.findMany({
    where: { projectId: +req.query.projectId },
    orderBy: { id: "asc" },
    include: { execution: { include: { testSetItem: { include: { testCase: { select: { code: true } } } } } } },
  }));
}));

app.post("/api/defects", wrap(async (req, res) => {
  const { projectId, title, description, severity, priority } = req.body;
  if (!projectId || !title) throw new Error("projectId dan title wajib diisi");
  const count = await prisma.defect.count();
  res.json(await prisma.defect.create({
    data: {
      code: `BUG-${String(count + 1).padStart(3, "0")}`,
      projectId: +projectId, title, description,
      severity: severity || "MEDIUM", priority: priority || severity || "MEDIUM",
    },
  }));
}));

const DEFECT_FLOW = {
  OPEN: ["IN_PROGRESS"], IN_PROGRESS: ["FIXED", "OPEN"],
  FIXED: ["RETEST"], RETEST: ["CLOSED", "REOPENED"], REOPENED: ["IN_PROGRESS"],
};
app.patch("/api/defects/:id", wrap(async (req, res) => {
  const d = await prisma.defect.findUnique({ where: { id: +req.params.id } });
  const next = req.body.status;
  if (next && !(DEFECT_FLOW[d.status] || []).includes(next))
    throw new Error(`Transisi ${d.status} → ${next} tidak valid`);
  res.json(await prisma.defect.update({
    where: { id: d.id },
    data: { status: next, closedAt: next === "CLOSED" ? new Date() : null },
  }));
}));

// Retest: catat hasil retest → defect CLOSED (pass) atau REOPENED (fail)
app.post("/api/defects/:id/retest-result", wrap(async (req, res) => {
  const d = await prisma.defect.findUnique({ where: { id: +req.params.id }, include: { execution: true } });
  if (d.status !== "RETEST") throw new Error("Defect harus berstatus RETEST");
  const pass = req.body.result === "PASS";
  if (d.execution) {
    await prisma.testExecution.create({
      data: {
        testSetItemId: d.execution.testSetItemId,
        status: pass ? "PASS" : "FAIL",
        executedBy: req.body.executedBy || "QA",
        isRetest: true,
        actualResult: req.body.note || `Retest defect ${d.code}`,
      },
    });
  }
  res.json(await prisma.defect.update({
    where: { id: d.id },
    data: { status: pass ? "CLOSED" : "REOPENED", closedAt: pass ? new Date() : null },
  }));
}));

// ================= METRICS & REPORT =================
app.get("/api/metrics", wrap(async (req, res) => {
  const projectId = +req.query.projectId;
  const [execs, defects, testCases, reqs] = await Promise.all([
    prisma.testExecution.findMany({
      where: { testSetItem: { testCase: { projectId } } },
      include: { testSetItem: { include: { testSet: { include: { cycle: true } } } } },
    }),
    prisma.defect.findMany({ where: { projectId } }),
    prisma.testCase.findMany({ where: { projectId } }),
    prisma.requirement.findMany({ where: { projectId } }),
  ]);

  const resultDist = { PASS: 0, FAIL: 0, BLOCKED: 0 };
  execs.forEach(e => resultDist[e.status]++);

  const severityDist = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
  defects.forEach(d => severityDist[d.severity]++);

  // tren per cycle: total eksekusi & pass per cycle
  const cycleMap = {};
  execs.forEach(e => {
    const c = e.testSetItem.testSet.cycle.name;
    cycleMap[c] = cycleMap[c] || { executed: 0, passed: 0 };
    cycleMap[c].executed++;
    if (e.status === "PASS") cycleMap[c].passed++;
  });
  const trend = Object.entries(cycleMap).map(([name, v]) => ({ name, ...v }));

  const approvedTc = testCases.filter(t => t.status === "APPROVED").length;
  const coveredReqs = new Set(testCases.map(t => t.requirementId).filter(Boolean)).size;
  const totalReqs = reqs.filter(r => r.status !== "REJECTED").length;

  res.json({
    kpi: {
      totalTestCase: testCases.length,
      passRate: execs.length ? Math.round(resultDist.PASS / execs.length * 100) : 0,
      totalDefect: defects.length,
      openDefect: defects.filter(d => !["CLOSED"].includes(d.status)).length,
      coverage: totalReqs ? Math.round(coveredReqs / totalReqs * 100) : 0,
      totalExecution: execs.length,
    },
    resultDist,
    severityDist,
    trend,
  });
}));

app.get("/api/overview", wrap(async (req, res) => {
  const [projects, cycles, requirements, testCases, executions, defects] = await Promise.all([
    prisma.project.count(), prisma.testCycle.count(), prisma.requirement.count(),
    prisma.testCase.count(), prisma.testExecution.count(), prisma.defect.count(),
  ]);
  res.json({ projects, cycles, requirements, testCases, executions, defects });
}));

app.get("/api/report", wrap(async (req, res) => {
  const projectId = +req.query.projectId;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      cycles: true,
      requirements: { include: { testCases: true } },
      defects: true,
    },
  });
  const execs = await prisma.testExecution.findMany({
    where: { testSetItem: { testCase: { projectId } } },
  });
  const dist = { PASS: 0, FAIL: 0, BLOCKED: 0 };
  execs.forEach(e => dist[e.status]++);
  res.json({
    project: { code: project.code, name: project.name, description: project.description },
    cycles: project.cycles,
    requirements: project.requirements.map(r => ({ code: r.code, title: r.title, status: r.status, testCases: r.testCases.length })),
    defects: project.defects,
    execution: { total: execs.length, ...dist },
    generatedAt: new Date(),
  });
}));

// ================= BOOT =================
const PORT = process.env.PORT || 8080;

// `ready` resolve setelah DB siap (schema push + seed) — dipakai juga oleh
// serverless entry (api/index.js) sebelum meneruskan request.
const ready = (async () => {
  console.log("Menyiapkan database...");
  await startDatabase();
  prisma = new PrismaClient();
  try {
    const { runSeed } = require("./prisma/seed");
    await runSeed(prisma);
  } catch (e) {
    console.warn("Seed dilewati:", e.message);
  }
  console.log("Database siap.");
})();

if (require.main === module) {
  ready.then(() => {
    app.listen(PORT, () => console.log(`QA Studio berjalan di http://localhost:${PORT}`));
  }).catch(e => { console.error("Gagal start:", e); process.exit(1); });

  process.on("SIGINT", async () => { await stopDatabase(); process.exit(0); });
  process.on("SIGTERM", async () => { await stopDatabase(); process.exit(0); });
}

// Vercel Express-detection menuntut default export berupa function/server —
// handler ini sekaligus menunggu DB siap sebelum meneruskan request.
module.exports = async (req, res) => {
  await ready;
  app(req, res);
};
