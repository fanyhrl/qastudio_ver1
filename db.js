// Bootstrap database
// - Lokal: embedded PostgreSQL (tidak perlu install apa pun)
// - Vercel/serverless: pakai DATABASE_URL (hosted Postgres, mis. Neon/Supabase/Vercel Postgres)
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const PG_PORT = 5433;
const DB_NAME = "qastudio";
const LOCAL_URL = `postgresql://postgres:postgres@localhost:${PG_PORT}/${DB_NAME}`;

let pg = null;

function pushSchema() {
  const prismaBin = path.join(__dirname, "node_modules", ".bin", "prisma.cmd");
  const bin = fs.existsSync(prismaBin) ? `"${prismaBin}"` : "npx --yes prisma";
  execSync(`${bin} db push --skip-generate`, {
    cwd: __dirname,
    env: process.env,
    stdio: "inherit",
  });
}

async function startDatabase() {
  if (process.env.DATABASE_URL) {
    // Mode hosted (Vercel) — schema sudah di-push saat build (vercel-build).
    // Di runtime tidak ada execSync CLI; cukup connect via DATABASE_URL.
    console.log("Mode hosted Postgres:", process.env.DATABASE_URL.split("@")[1]?.split("/")[0] || "(env)");
    return;
  }

  // Mode lokal — embedded Postgres.
  // import() dinamis via variabel agar Vercel file-tracing tidak membundel
  // binary Postgres (~100MB) ke dalam serverless function.
  const mod = "embedded-postgres";
  const EmbeddedPostgres = (await import(mod)).default;

  const dataDir = path.join(__dirname, "data", "pgdata");
  pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: "postgres",
    port: PG_PORT,
    persistent: true,
    autoRehydrateSymlinks: true,
  });

  // initdb hanya saat pertama kali — lewati jika cluster sudah ada
  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    await pg.initialise();
  }
  await pg.start();

  try {
    await pg.createDatabase(DB_NAME);
  } catch (e) {
    // database sudah ada — abaikan
  }

  process.env.DATABASE_URL = LOCAL_URL;
  pushSchema();
}

async function stopDatabase() {
  if (pg) await pg.stop();
}

module.exports = { startDatabase, stopDatabase };
