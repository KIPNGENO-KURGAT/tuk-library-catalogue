
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "library.db"),
  { readonly: true }
);

const itemIds = [198, 231];

const relatedTables = [
  "loans",
  "reviews",
  "favourites",
  "reading_progress",
  "history",
  "bookmarks"
];

console.log("\nPRIDE AND PREJUDICE RECORD DETAILS");

const records = db.prepare(`
  SELECT *
  FROM items
  WHERE id IN (?, ?)
  ORDER BY id
`).all(...itemIds);

console.table(records.map(item => ({
  id: item.id,
  title: item.title,
  author: item.author,
  year: item.year,
  openlibrary_id: item.openlibrary_id,
  digital_access_type: item.digital_access_type,
  digital_provider: item.digital_provider,
  digital_url: item.digital_url
})));

console.log("\nRELATED STUDENT ACTIVITY");

for (const table of relatedTables) {
  const rows = db.prepare(`
    SELECT item_id, COUNT(*) AS total
    FROM ${table}
    WHERE item_id IN (?, ?)
    GROUP BY item_id
  `).all(...itemIds);

  console.log(`\n${table}:`);
  console.table(rows);
}

console.log("\nCHECK COMPLETE — NO RECORDS MODIFIED");

db.close();
