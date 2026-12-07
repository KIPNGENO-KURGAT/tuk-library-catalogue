
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "library.db")
);

db.pragma("foreign_keys = ON");

const transaction = db.transaction(() => {
  const original = db.prepare(`
    SELECT *
    FROM items
    WHERE id = 198
  `).get();

  const duplicate = db.prepare(`
    SELECT *
    FROM items
    WHERE id = 231
  `).get();

  if (!original || !duplicate) {
    throw new Error("Expected records were not found. Nothing deleted.");
  }

  if (
    original.title !== "Pride and Prejudice" ||
    duplicate.title !== "Pride and Prejudice" ||
    original.author !== "Jane Austen" ||
    duplicate.author !== "Jane Austen"
  ) {
    throw new Error("Record details do not match. Nothing deleted.");
  }

  if (
    original.digital_access_type !== "external" ||
    !original.digital_url.includes("gutenberg.org")
  ) {
    throw new Error("Original digital access verification failed.");
  }

  const relatedTables = [
    "loans",
    "reviews",
    "favourites",
    "reading_progress",
    "history",
    "bookmarks"
  ];

  for (const table of relatedTables) {
    const count = db.prepare(`
      SELECT COUNT(*) AS total
      FROM ${table}
      WHERE item_id = 231
    `).get().total;

    if (count > 0) {
      throw new Error(
        `Record 231 has activity in ${table}. Nothing deleted.`
      );
    }
  }

  const result = db.prepare(`
    DELETE FROM items
    WHERE id = 231
  `).run();

  if (result.changes !== 1) {
    throw new Error("Expected one record to be deleted.");
  }
});

try {
  transaction();

  console.log("\nCLEANUP SUCCESSFUL");
  console.log("Removed duplicate record: 231");
  console.log("Preserved original record: 198");
  console.log("Preserved Project Gutenberg access.");
  console.log("No student activity was lost.");

} catch (error) {
  console.error("\nCLEANUP STOPPED:", error.message);
  process.exitCode = 1;

} finally {
  db.close();
}
