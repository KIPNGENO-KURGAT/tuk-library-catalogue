
const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(
  path.join(__dirname, "library.db"),
  { readonly: true, fileMustExist: true }
);

const fields = [
  "type",
  "title",
  "author",
  "year",
  "cover_url",
  "location",
  "call_number",
  "total_copies",
  "available_copies",
  "digital_access_type",
  "digital_url",
  "digital_provider",
  "digital_verified_at",
  "digital_access_notes"
];

const groups = db.prepare(`
  SELECT openlibrary_id, COUNT(*) AS copies
  FROM items
  WHERE openlibrary_id IS NOT NULL
    AND TRIM(openlibrary_id) != ''
  GROUP BY openlibrary_id
  HAVING COUNT(*) > 1
  ORDER BY openlibrary_id
`).all();

console.log("\n======================================");
console.log(" DUPLICATE METADATA SAFETY REVIEW");
console.log("======================================");

let differencesFound = 0;
let digitalEntriesFound = 0;

for (const group of groups) {
  const records = db.prepare(`
    SELECT *
    FROM items
    WHERE openlibrary_id = ?
    ORDER BY id
  `).all(group.openlibrary_id);

  const differences = fields.filter(field => {
    const values = new Set(
      records.map(record => JSON.stringify(record[field] ?? null))
    );
    return values.size > 1;
  });

  const digitalEntries = records.filter(record =>
    record.digital_access_type &&
    record.digital_access_type !== "unavailable" &&
    record.digital_url
  );

  if (differences.length || digitalEntries.length) {
    console.log("\n--------------------------------------");
    console.log("Open Library ID:", group.openlibrary_id);
    console.log("Different fields:", differences.join(", ") || "None");
    console.log("Configured digital entries:", digitalEntries.length);

    for (const record of records) {
      console.log({
        id: record.id,
        title: record.title,
        type: record.type,
        year: record.year,
        total_copies: record.total_copies,
        available_copies: record.available_copies,
        digital_access_type: record.digital_access_type,
        digital_url: record.digital_url,
        digital_provider: record.digital_provider
      });
    }

    differencesFound++;
    digitalEntriesFound += digitalEntries.length;
  }
}

console.log("\n======================================");
console.log("GROUPS WITH DIFFERENCES:", differencesFound);
console.log("CONFIGURED DIGITAL ENTRIES:", digitalEntriesFound);

if (differencesFound === 0) {
  console.log("All checked duplicate metadata matches.");
}

console.log("NO RECORDS MODIFIED");
console.log("======================================\n");

db.close();
