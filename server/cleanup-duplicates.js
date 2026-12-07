
const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

const dbPath = path.join(__dirname, "library.db");

const backupPath = path.join(
  __dirname,
  "library-backup-2026-12-06T13-59-35-459Z.db"
);

if (!fs.existsSync(backupPath)) {
  throw new Error("Backup not found. Cleanup cancelled.");
}

const db = new Database(dbPath);

const relatedTables = [
  "loans",
  "reviews",
  "favourites",
  "reading_progress",
  "history",
  "bookmarks"
];

try {
  const result = db.transaction(() => {
    const duplicateGroups = db.prepare(`
      SELECT openlibrary_id, COUNT(*) AS copies
      FROM items
      WHERE openlibrary_id IS NOT NULL
        AND TRIM(openlibrary_id) != ''
      GROUP BY openlibrary_id
      HAVING COUNT(*) > 1
    `).all();

    let removed = 0;

    for (const group of duplicateGroups) {
      const records = db.prepare(`
        SELECT *
        FROM items
        WHERE openlibrary_id = ?
        ORDER BY id ASC
      `).all(group.openlibrary_id);

      // Keep the first record.
      const keep = records[0];

      for (const duplicate of records.slice(1)) {
        // Safety: never delete a record with student activity.
        for (const table of relatedTables) {
          const count = db.prepare(
            `SELECT COUNT(*) AS count
             FROM "${table}"
             WHERE item_id = ?`
          ).get(duplicate.id).count;

          if (count > 0) {
            throw new Error(
              `Record ${duplicate.id} has ${count} entries in ${table}. Cleanup cancelled.`
            );
          }
        }

        // Safety: duplicate metadata must match the retained record.
        const metadataFields = [
          "type", "title", "author", "year", "cover_url",
          "location", "call_number", "total_copies",
          "available_copies", "digital_access_type",
          "digital_url", "digital_provider",
          "digital_verified_at", "digital_access_notes"
        ];

        for (const field of metadataFields) {
          if ((duplicate[field] ?? null) !== (keep[field] ?? null)) {
            throw new Error(
              `Metadata mismatch for ${group.openlibrary_id}, field ${field}. Cleanup cancelled.`
            );
          }
        }

        db.prepare(
          "DELETE FROM items WHERE id = ?"
        ).run(duplicate.id);

        removed++;
      }
    }

    // Prevent future duplicate Open Library IDs.
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_items_openlibrary_id_unique
      ON items(openlibrary_id)
      WHERE openlibrary_id IS NOT NULL
        AND TRIM(openlibrary_id) <> '';
    `);

    return {
      groups: duplicateGroups.length,
      removed,
      remaining: db.prepare(
        "SELECT COUNT(*) AS count FROM items"
      ).get().count
    };
  })();

  console.log("\n======================================");
  console.log(" DUPLICATE CLEANUP SUCCESSFUL");
  console.log("======================================");
  console.log("Duplicate groups processed:", result.groups);
  console.log("Records removed:", result.removed);
  console.log("Remaining catalogue records:", result.remaining);
  console.log("Unique Open Library ID index: created");
  console.log("======================================\n");

} catch (error) {
  console.error("\nCLEANUP CANCELLED:");
  console.error(error.message);
  console.error("Database transaction rolled back.");
  process.exitCode = 1;

} finally {
  db.close();
}
