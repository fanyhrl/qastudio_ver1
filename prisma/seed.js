// Seed data dummy — mencakup seluruh siklus workflow QA
// Bisa jalan standalone (node prisma/seed.js) atau dipanggil in-process dari server
const { PrismaClient } = require("@prisma/client");

async function runSeed(prisma) {
  const existing = await prisma.project.count();
  if (existing > 0) {
    console.log("Data sudah ada, seed dilewati.");
    return;
  }

  // ===== Project =====
  const proj = await prisma.project.create({
    data: {
      code: "ECM",
      name: "E-Commerce Platform",
      description: "Platform belanja online — modul checkout, payment, dan order tracking.",
    },
  });
  const proj2 = await prisma.project.create({
    data: {
      code: "FIN",
      name: "Fintech Payment Gateway",
      description: "Integrasi payment gateway untuk transfer, VA, dan e-wallet.",
    },
  });

  // ===== Test Cycle =====
  const cycle1 = await prisma.testCycle.create({
    data: {
      projectId: proj.id, name: "Sprint 1 - Smoke & Sanity",
      goal: "Verifikasi fitur utama berjalan", status: "CLOSED",
      startDate: new Date("2026-11-02"), endDate: new Date("2026-11-13"),
    },
  });
  const cycle2 = await prisma.testCycle.create({
    data: {
      projectId: proj.id, name: "Sprint 2 - Regression",
      goal: "Regression penuh sebelum release", status: "RUNNING",
      startDate: new Date("2026-11-16"), endDate: new Date("2026-12-04"),
    },
  });
  await prisma.testCycle.create({
    data: {
      projectId: proj2.id, name: "Cycle 1 - API Testing",
      goal: "Validasi endpoint payment", status: "RUNNING",
      startDate: new Date("2026-12-01"), endDate: new Date("2026-12-18"),
    },
  });

  // ===== Requirements =====
  const reqData = [
    ["REQ-001", "User dapat login dengan email & password", "APPROVED"],
    ["REQ-002", "User dapat menambahkan produk ke keranjang", "APPROVED"],
    ["REQ-003", "User dapat checkout dengan metode pembayaran pilihan", "APPROVED"],
    ["REQ-004", "User menerima email konfirmasi setelah order", "IN_REVIEW"],
    ["REQ-005", "User dapat melacak status pengiriman", "IN_REVIEW"],
    ["REQ-006", "Admin dapat mengelola katalog produk", "DRAFT"],
  ];
  const reqs = {};
  for (const [code, title, status] of reqData) {
    reqs[code] = await prisma.requirement.create({
      data: { projectId: proj.id, code, title, status },
    });
  }
  for (const [code, title, status] of [
    ["REQ-001", "Payment via Virtual Account", "APPROVED"],
    ["REQ-002", "Payment via e-wallet", "APPROVED"],
    ["REQ-003", "Webhook settlement notification", "IN_REVIEW"],
  ]) {
    await prisma.requirement.create({ data: { projectId: proj2.id, code, title, status } });
  }

  // ===== Test Cases =====
  const tcData = [
    ["TC-001", "REQ-001", "Login dengan kredensial valid", "HIGH", "APPROVED"],
    ["TC-002", "REQ-001", "Login dengan password salah", "HIGH", "APPROVED"],
    ["TC-003", "REQ-001", "Login dengan email tidak terdaftar", "MEDIUM", "APPROVED"],
    ["TC-004", "REQ-002", "Tambah 1 produk ke keranjang", "CRITICAL", "APPROVED"],
    ["TC-005", "REQ-002", "Tambah produk melebihi stok", "MEDIUM", "APPROVED"],
    ["TC-006", "REQ-002", "Hapus produk dari keranjang", "MEDIUM", "APPROVED"],
    ["TC-007", "REQ-003", "Checkout dengan transfer bank", "CRITICAL", "APPROVED"],
    ["TC-008", "REQ-003", "Checkout dengan e-wallet", "CRITICAL", "APPROVED"],
    ["TC-009", "REQ-003", "Checkout dengan kartu kredit", "HIGH", "IN_REVIEW"],
    ["TC-010", "REQ-003", "Checkout dengan saldo tidak cukup", "HIGH", "APPROVED"],
    ["TC-011", "REQ-004", "Email konfirmasi terkirim < 1 menit", "MEDIUM", "DRAFT"],
    ["TC-012", "REQ-005", "Tracking status 'Dalam Pengiriman'", "MEDIUM", "DRAFT"],
  ];
  const tcs = {};
  for (const [code, reqCode, title, priority, status] of tcData) {
    tcs[code] = await prisma.testCase.create({
      data: {
        projectId: proj.id, requirementId: reqs[reqCode].id,
        code, title, priority, status,
        preconditions: "User sudah terdaftar dan berada di halaman terkait",
        steps: "1. Buka halaman fitur\n2. Lakukan aksi sesuai skenario\n3. Verifikasi hasil",
        expectedResult: "Sistem merespons sesuai skenario tanpa error",
      },
    });
  }

  // ===== Test Sets =====
  const set1 = await prisma.testSet.create({
    data: { cycleId: cycle1.id, name: "Smoke Test - Core Flow", description: "Sanity check fitur utama" },
  });
  const set2 = await prisma.testSet.create({
    data: { cycleId: cycle2.id, name: "Regression - Checkout & Cart", description: "Full regression modul transaksi" },
  });

  // ===== Test Set Items + Assign =====
  const testers = ["Andi", "Budi", "Citra", "Dewi"];
  const set1Cases = ["TC-001", "TC-002", "TC-004", "TC-007"];
  const set2Cases = ["TC-001", "TC-002", "TC-003", "TC-004", "TC-005", "TC-006", "TC-007", "TC-008", "TC-010"];

  const items = [];
  for (const [i, c] of set1Cases.entries()) {
    items.push(await prisma.testSetItem.create({
      data: { testSetId: set1.id, testCaseId: tcs[c].id, assignee: testers[i % 4] },
    }));
  }
  for (const [i, c] of set2Cases.entries()) {
    items.push(await prisma.testSetItem.create({
      data: { testSetId: set2.id, testCaseId: tcs[c].id, assignee: testers[i % 4] },
    }));
  }

  // ===== Executions (cycle 1 selesai, cycle 2 berjalan) =====
  const execPlan = [
    // set1: semua sudah dieksekusi
    [items[0], "PASS", "Andi"], [items[1], "PASS", "Budi"],
    [items[2], "PASS", "Citra"], [items[3], "FAIL", "Dewi"],
    // set2: sebagian dieksekusi
    [items[4], "PASS", "Andi"], [items[5], "PASS", "Budi"],
    [items[6], "FAIL", "Citra"], [items[7], "PASS", "Dewi"],
    [items[8], "BLOCKED", "Andi"], [items[9], "PASS", "Budi"],
    [items[10], "FAIL", "Citra"],
  ];

  const executions = [];
  for (const [item, status, by] of execPlan) {
    executions.push(await prisma.testExecution.create({
      data: {
        testSetItemId: item.id, status, executedBy: by,
        actualResult: status === "PASS" ? "Sesuai expected result"
          : status === "BLOCKED" ? "Environment staging down, tidak bisa diakses"
          : "Hasil tidak sesuai — ditemukan anomali pada alur",
        executedAt: new Date(Date.now() - Math.random() * 20 * 86400000),
      },
    }));
  }

  // Retest untuk item yang FAIL di cycle 1 (sudah diperbaiki)
  await prisma.testExecution.create({
    data: {
      testSetItemId: items[3].id, status: "PASS", executedBy: "Dewi",
      isRetest: true, actualResult: "Fix terverifikasi, checkout berjalan normal",
      executedAt: new Date(Date.now() - 3 * 86400000),
    },
  });

  // ===== Defects =====
  const defectData = [
    ["BUG-001", executions[3].id, "Checkout gagal saat memilih transfer bank", "CRITICAL", "CLOSED"],
    ["BUG-002", executions[6].id, "Email tidak terdaftar masih bisa reset password", "HIGH", "RETEST"],
    ["BUG-003", executions[10].id, "Stok minus muncul di keranjang saat race condition", "CRITICAL", "IN_PROGRESS"],
    ["BUG-004", null, "UI tombol checkout tertutup banner di mobile", "LOW", "OPEN"],
    ["BUG-005", null, "Total harga tidak update setelah voucher dibatalkan", "MEDIUM", "OPEN"],
    ["BUG-006", null, "Error 500 saat upload bukti pembayaran > 5MB", "HIGH", "FIXED"],
    ["BUG-007", null, "Sorting produk berdasarkan harga tidak akurat", "LOW", "CLOSED"],
  ];
  for (const [code, execId, title, severity, status] of defectData) {
    await prisma.defect.create({
      data: {
        code, projectId: proj.id, executionId: execId, title, severity,
        priority: severity, status,
        description: "Ditemukan saat eksekusi test. Langkah reproduksi terlampir pada evidence.",
        closedAt: status === "CLOSED" ? new Date() : null,
      },
    });
  }

  console.log("Seed selesai: 2 project, 3 cycle, 9 requirement, 12 test case, 2 test set, 12 eksekusi, 7 defect.");
}

module.exports = { runSeed };

if (require.main === module) {
  const prisma = new PrismaClient();
  runSeed(prisma)
    .catch(e => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
}
