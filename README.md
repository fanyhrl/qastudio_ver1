# QA Studio — Portofolio Quality Assurance

Aplikasi web portofolio QA Engineer yang **fungsional penuh** — bukan mockup.
Semua fitur terhubung ke database PostgreSQL melalui Prisma ORM.

## Teknologi

- **Backend:** Node.js + Express (REST API di `server.js`)
- **Database:** PostgreSQL embedded (`embedded-postgres`) — tidak perlu install Postgres, cluster dibuat otomatis di `data/pgdata`
- **ORM:** Prisma 6 (`prisma/schema.prisma`)
- **Frontend:** HTML/CSS/JS murni di `public/` (tanpa build step)

## Menjalankan

```powershell
# Node.js portable ada di D:\Devin\tools\node
$env:PATH = "D:\Devin\tools\node;$env:PATH"
cd D:\Devin\portofolio_qastudio
npm start          # = node server.js
```

Buka http://localhost:8080

Saat pertama jalan, server otomatis:
1. `initdb` cluster Postgres di `data/pgdata` (port 5433)
2. `prisma db push` — sinkron schema
3. `prisma/seed.js` — isi data dummy (2 project, cycle, requirement, test case, eksekusi, defect)

Seed bisa dijalankan ulang manual dengan `npm run seed` (dilewati otomatis jika data sudah ada).

## Fitur (mengikuti flowchart workflow QA)

| Modul | Fungsi |
|---|---|
| Proyek | Buat & pilih proyek aktif |
| Test Cycle | Buat cycle, transisi PLANNED → RUNNING → CLOSED |
| Requirement | CRUD + alur review DRAFT → IN_REVIEW → APPROVED/REJECTED |
| Test Case | CRUD, tautkan ke requirement APPROVED, review DRAFT → IN_REVIEW → APPROVED |
| Test Set & Assign | Buat test set per cycle, tambah test case APPROVED, assign tester |
| Eksekusi | Catat PASS / FAIL / BLOCKED per item; FAIL bisa otomatis buat defect |
| Defect | Lifecycle OPEN → IN_PROGRESS → FIXED → RETEST → CLOSED/REOPENED |
| Ringkasan | KPI + donut/bar/line chart dihitung real-time dari DB |
| Laporan | Final test report digenerate dari data aktual, bisa dicetak ke PDF |

## Struktur

```
server.js            REST API + static file server + boot sequence
db.js                bootstrap embedded PostgreSQL + prisma db push
prisma/schema.prisma model data (8 tabel)
prisma/seed.js       data dummy
public/index.html    halaman portfolio + studio
public/script.js     logic frontend (API client, tab modules, chart SVG)
public/styles.css    styling
data/pgdata/         cluster Postgres (auto-generated, di-gitignore)
```
