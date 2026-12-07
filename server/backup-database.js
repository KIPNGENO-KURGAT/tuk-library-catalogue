
const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

const dbPath = path.join(__dirname, "library.db");

if (!fs.existsSync(dbPath)) {
  throw new Error("library.db was not found.");
}

const db = new Database(dbPath);

try {
  // Safely checkpoint SQLite's write-ahead log.
  const result = db.pragma("wal_checkpoint(TRUNCATE)");

  if (result[0] && result[0].busy !== 0) {
    throw new Error("Database checkpoint is busy. Backup cancelled.");
  }
} finally {
  db.close();
}

const timestamp = new Date()
  .toISOString()
  .replace(/[:.]/g, "-");

const backupPath = path.join(
  __dirname,
  `library-backup-${timestamp}.db`
);

fs.copyFileSync(dbPath, backupPath);

console.log("\n================================");
console.log(" DATABASE BACKUP SUCCESSFUL");
console.log("================================");
console.log("Backup created at:");
console.log(backupPath);
console.log("\nOriginal database was not modified.");
