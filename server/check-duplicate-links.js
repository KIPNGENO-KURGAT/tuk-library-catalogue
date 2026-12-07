
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "library.db"),
  { readonly: true, fileMustExist: true }
);

const relatedTables = [
  "loans",
  "reviews",
  "favourites",
  "reading_progress",
  "history",
  "bookmarks"
];

console.log("\n======================================");
console.log(" TUK LIBRARY — DUPLICATE USAGE CHECK");
console.log("======================================\n");

const duplicateGroups = db.prepare(`
  SELECT openlibrary_id, COUNT(*) AS copies
  FROM items
  WHERE openlibrary_id IS NOT NULL
    AND TRIM(openlibrary_id) != ''
  GROUP BY openlibrary_id
  HAVING COUNT(*) > 1
  ORDER BY copies DESC
`).all();

for (const group of duplicateGroups) {
  console.log("\n--------------------------------------");
  console.log("OPEN LIBRARY ID:", group.openlibrary_id);
  console.log("REPEATED RECORDS:", group.copies);

  const records = db.prepare(`
    SELECT id, title, author, year, total_copies, available_copies
    FROM items
    WHERE openlibrary_id = ?
    ORDER BY id
  `).all(group.openlibrary_id);

  for (const item of records) {
    console.log("\nCatalogue record:", item);

    for (const table of relatedTables) {
      const exists = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type = 'table' AND name = ?
      `).get(table);

      if (!exists) continue;

      const columns = db.prepare(
        `PRAGMA table_info("${table}")`
      ).all();

      if (!columns.some(column => column.name === "item_id")) {
        console.log(`  ${table}: no item_id column`);
        continue;
      }

      const result = db.prepare(
        `SELECT COUNT(*) AS count FROM "${table}" WHERE item_id = ?`
      ).get(item.id);

      console.log(`  ${table}: ${result.count}`);
    }
  }
}

console.log("\n======================================");
console.log(" CHECK COMPLETE — NO RECORDS MODIFIED");
console.log("======================================\n");

db.close();
