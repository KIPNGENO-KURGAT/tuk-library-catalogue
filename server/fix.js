const db = require('better-sqlite3')('library.db');
try {
  db.exec("ALTER TABLE items ADD COLUMN reader_text TEXT DEFAULT ''");
  console.log("✅ reader_text column successfully added!");
} catch (e) {
  console.log("Note: Column might already exist.", e.message);
}