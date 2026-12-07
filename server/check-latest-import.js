
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "library.db"),
  { readonly: true }
);

const latest = db.prepare(`
  SELECT
    id,
    title,
    author,
    year,
    openlibrary_id,
    cover_url,
    digital_access_type
  FROM items
  ORDER BY id DESC
  LIMIT 5
`).all();

console.log("\nLATEST CATALOGUE RECORDS");
console.table(latest);

console.log("\nTOTAL CATALOGUE RECORDS:");
console.log(
  db.prepare("SELECT COUNT(*) AS total FROM items").get().total
);

db.close();
