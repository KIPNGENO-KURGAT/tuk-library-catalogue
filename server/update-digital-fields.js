
const db = require("./db");

const columns = [
    {
        name: "digital_access_type",
        sql: "TEXT NOT NULL DEFAULT 'unavailable'"
    },
    {
        name: "digital_url",
        sql: "TEXT DEFAULT ''"
    },
    {
        name: "digital_provider",
        sql: "TEXT DEFAULT ''"
    },
    {
        name: "digital_verified_at",
        sql: "TEXT DEFAULT ''"
    },
    {
        name: "digital_access_notes",
        sql: "TEXT DEFAULT ''"
    }
];

try {
    const existingColumns = db
        .prepare("PRAGMA table_info(items)")
        .all()
        .map(column => column.name);

    for (const column of columns) {
        if (!existingColumns.includes(column.name)) {
            db.exec(`
                ALTER TABLE items
                ADD COLUMN ${column.name} ${column.sql}
            `);

            console.log(`Added column: ${column.name}`);
        } else {
            console.log(`Already exists: ${column.name}`);
        }
    }

    console.log("\nDigital access database update completed.");

    const updatedColumns = db
        .prepare("PRAGMA table_info(items)")
        .all();

    console.table(
        updatedColumns.filter(column =>
            columns.some(item => item.name === column.name)
        )
    );

} catch (error) {
    console.error("Database update failed:", error.message);
}
