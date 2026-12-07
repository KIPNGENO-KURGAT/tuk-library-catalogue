
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "library.db"),
  { readonly: true, fileMustExist: true }
);

console.log("\n======================================");
console.log(" TUK LIBRARY — DUPLICATE CATALOGUE AUDIT");
console.log("======================================\n");

const total = db.prepare(`
  SELECT COUNT(*) AS count FROM items
`).get();

console.log("TOTAL CATALOGUE RECORDS:", total.count);


// 1. Find duplicate Open Library IDs

console.log("\n--- DUPLICATE OPEN LIBRARY IDs ---");

const duplicateOlids = db.prepare(`
  SELECT
    openlibrary_id,
    COUNT(*) AS copies
  FROM items
  WHERE openlibrary_id IS NOT NULL
    AND TRIM(openlibrary_id) != ''
  GROUP BY openlibrary_id
  HAVING COUNT(*) > 1
  ORDER BY copies DESC
`).all();

console.table(duplicateOlids);


// 2. Find records with the same title and author

console.log("\n--- POSSIBLE DUPLICATES: SAME TITLE AND AUTHOR ---");

const duplicateTitles = db.prepare(`
  SELECT
    LOWER(TRIM(title)) AS normalized_title,
    LOWER(TRIM(author)) AS normalized_author,
    COUNT(*) AS copies
  FROM items
  GROUP BY
    LOWER(TRIM(title)),
    LOWER(TRIM(author))
  HAVING COUNT(*) > 1
  ORDER BY copies DESC
`).all();

console.table(duplicateTitles);


// 3. Display all records in the possible duplicate groups

console.log("\n--- DETAILS OF POSSIBLE DUPLICATE RECORDS ---");

const duplicateDetails = db.prepare(`
  SELECT
    id,
    title,
    author,
    year,
    openlibrary_id,
    call_number,
    total_copies,
    available_copies
  FROM items
  WHERE (
    LOWER(TRIM(title)),
    LOWER(TRIM(author))
  ) IN (
    SELECT
      LOWER(TRIM(title)),
      LOWER(TRIM(author))
    FROM items
    GROUP BY
      LOWER(TRIM(title)),
      LOWER(TRIM(author))
    HAVING COUNT(*) > 1
  )
  ORDER BY LOWER(title), LOWER(author), year, id
`).all();

console.table(duplicateDetails);


// 4. Show records with no Open Library ID

console.log("\n--- RECORDS WITHOUT OPEN LIBRARY IDs ---");

const withoutOlid = db.prepare(`
  SELECT COUNT(*) AS count
  FROM items
  WHERE openlibrary_id IS NULL
     OR TRIM(openlibrary_id) = ''
`).get();

console.log("Records without Open Library IDs:", withoutOlid.count);


console.log("\n======================================");
console.log(" AUDIT COMPLETE — NO RECORDS MODIFIED");
console.log("======================================\n");

db.close();
