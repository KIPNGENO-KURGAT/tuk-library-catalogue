
/* ============================================================
   db.js — TUK Library database
   Updated:
   1. Complete database schema
   2. Digital access fields included
   3. Safe Open Library duplicate protection
   4. No automatic Open Library imports on server startup
   ============================================================ */

const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const path = require("path");

const db = new Database(path.join(__dirname, "library.db"));

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

/* ---------- DATABASE SCHEMA ---------- */

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    bio TEXT DEFAULT '',
    avatar TEXT DEFAULT '',
    favourite_genres TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    year INTEGER,
    journal TEXT,
    cover TEXT,
    cover_url TEXT DEFAULT '',
    description TEXT,
    location TEXT,
    call_number TEXT,
    subjects TEXT DEFAULT '',
    page_count INTEGER DEFAULT 0,
    openlibrary_id TEXT DEFAULT '',
    reader_text TEXT DEFAULT '',
    total_copies INTEGER NOT NULL DEFAULT 1,
    available_copies INTEGER NOT NULL DEFAULT 1,

    digital_access_type TEXT NOT NULL DEFAULT 'unavailable',
    digital_url TEXT DEFAULT '',
    digital_provider TEXT DEFAULT '',
    digital_verified_at TEXT DEFAULT '',
    digital_access_notes TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS loans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    borrowed_at TEXT NOT NULL DEFAULT (datetime('now')),
    due_at TEXT NOT NULL,
    returned_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item_id) REFERENCES items(id)
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    body TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item_id) REFERENCES items(id)
  );

  CREATE TABLE IF NOT EXISTS favourites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item_id) REFERENCES items(id)
  );

  CREATE TABLE IF NOT EXISTS reading_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    page INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item_id) REFERENCES items(id)
  );

  CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item_id) REFERENCES items(id)
  );

  CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_id INTEGER NOT NULL,
    page INTEGER NOT NULL,
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item_id) REFERENCES items(id)
  );
`);

/* ---------- SAFE SCHEMA MIGRATIONS ---------- */

// Existing databases may have been created before
// the digital-access columns were introduced.

function ensureColumn(tableName, columnName, definition) {
  const columns = db.prepare(
    `PRAGMA table_info(${tableName})`
  ).all();

  const exists = columns.some(
    column => column.name === columnName
  );

  if (!exists) {
    db.exec(
      `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
    );

    console.log(`Added database column: ${columnName}`);
  }
}

ensureColumn("items", "digital_access_type",
  "TEXT NOT NULL DEFAULT 'unavailable'");

ensureColumn("items", "digital_url",
  "TEXT DEFAULT ''");

ensureColumn("items", "digital_provider",
  "TEXT DEFAULT ''");

ensureColumn("items", "digital_verified_at",
  "TEXT DEFAULT ''");

ensureColumn("items", "digital_access_notes",
  "TEXT DEFAULT ''");

/* ---------- OPEN LIBRARY DUPLICATE PROTECTION ---------- */

// The audit confirmed that duplicate Open Library IDs
// were removed. This index prevents them from returning.
//
// Empty IDs are allowed because manually entered records
// may not have an Open Library ID.

db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_items_openlibrary_id_unique
  ON items(openlibrary_id)
  WHERE openlibrary_id IS NOT NULL
    AND TRIM(openlibrary_id) <> '';
`);

console.log("Open Library duplicate protection is active.");

/* ---------- SEED USERS ---------- */

const userCount = db.prepare(
  "SELECT COUNT(*) AS n FROM users"
).get().n;

if (userCount === 0) {
  const insertUser = db.prepare(`
    INSERT INTO users
      (name, email, password_hash, role, bio, favourite_genres)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertUser.run(
    "Library Admin",
    "admin@tuk.ac.ke",
    bcrypt.hashSync("admin123", 10),
    "admin",
    "I manage the library catalogue.",
    ""
  );

  insertUser.run(
    "Student Demo",
    "student@tuk.ac.ke",
    bcrypt.hashSync("student123", 10),
    "student",
    "Computer Science student. I love reading about UI design and science fiction.",
    "Computer Science,Science Fiction"
  );

  console.log("Seeded demonstration users.");
}

/* ---------- SEED ORIGINAL ITEMS ---------- */

// Only seed these records when the catalogue is empty.
// Existing catalogue records are never overwritten.

const itemCount = db.prepare(
  "SELECT COUNT(*) AS n FROM items"
).get().n;

if (itemCount === 0) {
  const seed = db.prepare(`
    INSERT INTO items
      (type, title, author, year, journal, cover,
       description, location, call_number,
       total_copies, available_copies)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const originals = [
    ["book","User Interface Design: Principles and Practice","Daniel Mwangi",2021,null,"📘",
     "A practical introduction to interface design covering layout, colour, typography and usability testing.","Main Library — Shelf 4B","QA76.9 .M83 2021",3,2],

    ["book","Human-Computer Interaction","Sarah Jenkins",2019,null,"📗",
     "Explains how people interact with computer systems and how to design usable software.","Main Library — Shelf 4B","QA76.9 .J46 2019",2,2],

    ["book","Designing for the Digital Age","Kim Goodwin",2017,null,"📙",
     "The full product design process from research to prototyping.","Main Library — Shelf 4C","QA76.9 .G66 2017",1,0],

    ["book","Information Architecture for the Web","Peter Morville",2020,null,"📕",
     "How to organise and label digital content.","Main Library — Shelf 4C","TK5105 .M67 2020",2,1],

    ["book","Usability Engineering","Jakob Nielsen",2015,null,"📘",
     "The classic text on usability heuristics.","Main Library — Shelf 5A","QA76.9 .N54 2015",2,2],

    ["book","Interaction Design: Beyond Human-Computer Interaction","Helen Sharp",2022,null,"📗",
     "A comprehensive overview of interaction design theory and practice.","Main Library — Shelf 5A","QA76.9 .S53 2022",2,0],

    ["article","Usability Evaluation of a University Library OPAC","J. Otieno and M. Wanjiru",2025,
     "East African Journal of Information Science","📄",
     "A usability study of the Koha OPAC at a Kenyan university library.","Online — Open Access","EJIS 12(3), 44–61",99,99],

    ["article","Gen Z Students and Library Discovery Systems","L. Achieng",2024,
     "Journal of Library Technology","📄",
     "How younger students abandon library search tools.","Online — Open Access","JLT 8(2), 12–29",99,99],

    ["article","Plain Language Labels in Search Interfaces","R. Kimani",2023,
     "Information Design Review","📄",
     "Replacing jargon with everyday words improves search success.","Online — Open Access","IDR 5(1), 7–22",99,99],

    ["article","Faceted Search and Filter Confusion","T. Odhiambo",2022,
     "Digital Libraries Quarterly","📄",
     "Why users ignore filter panels.","Online — Open Access","DLQ 14(4), 88–103",99,99],

    ["article","Reducing Abandonment in Academic Search Tools","P. Njeri and S. Ali",2025,
     "Journal of Usability Studies","📄",
     "Clearer entry points reduce abandonment.","Online — Open Access","JUS 20(1), 30–48",99,99],

    ["article","Designing Help That Users Actually Find","E. Wambui",2023,
     "Interaction Design Review","📄",
     "Contextual help is used far more than buried menus.","Online — Open Access","IDR 6(2), 55–70",99,99],

    ["video","How to Search the Library Catalogue (Tutorial)","TUK Library",2024,null,"🎬",
     "A two-minute screencast.","Online — Streaming","VID-2024-07",99,99],

    ["video","Understanding Call Numbers","TUK Library",2023,null,"🎬",
     "How call numbers work.","Online — Streaming","VID-2023-02",99,99],

    ["reserve","COSC 435 Course Reader: User Interface Design","Department of Computing",2026,null,"📖",
     "Compiled readings for COSC 435.","Reserve Desk — Ground Floor","RES COSC435",5,5],

    ["reserve","COSC 435 Past Papers and Marking Schemes","Department of Computing",2025,null,"📖",
     "Past examination papers.","Reserve Desk — Ground Floor","RES COSC435 PP",3,3]
  ];

  const seedTransaction = db.transaction(() => {
    for (const row of originals) {
      seed.run(...row);
    }
  });

  seedTransaction();

  console.log(`Seeded ${originals.length} original items.`);
}

/* ---------- DATABASE READY ---------- */

// IMPORTANT:
// Open Library importing is no longer automatic.
//
// This prevents:
// - Unexpected imports every time the server starts.
// - Uncontrolled catalogue growth.
// - Unnecessary network requests.
// - Accidental repeated imports.
//
// A separate import script will handle adding new books
// safely when the administrator deliberately runs it.

const finalCount = db.prepare(
  "SELECT COUNT(*) AS n FROM items"
).get().n;

console.log("--------------------------------------");
console.log("TUK LIBRARY DATABASE READY");
console.log(`Total catalogue records: ${finalCount}`);
console.log("Automatic Open Library import: DISABLED");
console.log("Digital access fields: AVAILABLE");
console.log("Duplicate Open Library protection: ACTIVE");
console.log("--------------------------------------");

module.exports = db;
