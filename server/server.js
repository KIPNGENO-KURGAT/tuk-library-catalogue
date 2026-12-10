
/* ============================================================
   server.js — TUK Library API + Frontend
   Phase 5: Verified Digital Access + Existing Library Features
   ============================================================ */

require("dotenv").config();
const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const db = require("./db");
const { signToken, requireAuth, requireAdmin } = require("./auth");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

/* ============================================================
   DIGITAL ACCESS HELPERS
   ============================================================ */

const DIGITAL_ACCESS_TYPES = [
  "unavailable",
  "external",
  "embedded",
  "lendable"
];

function validateDigitalAccess(type, url) {
  const accessType = type || "unavailable";
  const digitalUrl = (url || "").trim();

  if (!DIGITAL_ACCESS_TYPES.includes(accessType)) {
    return {
      valid: false,
      error: "Digital access type must be unavailable, external, embedded or lendable."
    };
  }

  if (accessType === "unavailable") {
    return { valid: true, type: accessType, url: "" };
  }

  if (!digitalUrl) {
    return {
      valid: false,
      error: "A digital URL is required for this access type."
    };
  }

  try {
    const parsed = new URL(digitalUrl);

    if (!["http:", "https:"].includes(parsed.protocol)) {
      return {
        valid: false,
        error: "Only HTTP and HTTPS digital links are allowed."
      };
    }

    if (accessType === "embedded" && parsed.protocol !== "https:") {
      return {
        valid: false,
        error: "Embedded reading requires a secure HTTPS link."
      };
    }

    return {
      valid: true,
      type: accessType,
      url: parsed.toString()
    };
  } catch (error) {
    return {
      valid: false,
      error: "Please provide a valid digital URL."
    };
  }
}

/* ============================================================
   AUTH ROUTES
   ============================================================ */

app.post("/api/auth/register", (req, res) => {
  const { name, email, password } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({
      error: "Name, email and password are required."
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      error: "Password must be at least 6 characters."
    });
  }

  const existing = db.prepare(
    "SELECT id FROM users WHERE email = ?"
  ).get(email);

  if (existing) {
    return res.status(409).json({
      error: "An account with that email already exists."
    });
  }

  const hash = bcrypt.hashSync(password, 10);

  const info = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'student')"
  ).run(name, email, hash);

  const user = {
    id: info.lastInsertRowid,
    name,
    email,
    role: "student"
  };

  res.json({ token: signToken(user), user });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({
      error: "Email and password are required."
    });
  }

  const row = db.prepare(
    "SELECT * FROM users WHERE email = ?"
  ).get(email);

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({
      error: "Wrong email or password."
    });
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role
  };

  res.json({ token: signToken(user), user });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  const row = db.prepare(`
    SELECT id, name, email, role, bio, avatar,
           favourite_genres, created_at
    FROM users
    WHERE id = ?
  `).get(req.user.id);

  res.json({ user: row });
});

/* ============================================================
   PROFILE
   ============================================================ */

app.put("/api/profile", requireAuth, (req, res) => {
  const { name, bio, avatar, favourite_genres } = req.body || {};

  if (!name) {
    return res.status(400).json({ error: "Name is required." });
  }

  db.prepare(`
    UPDATE users
    SET name = ?, bio = ?, avatar = ?, favourite_genres = ?
    WHERE id = ?
  `).run(
    name,
    bio || "",
    avatar || "",
    favourite_genres || "",
    req.user.id
  );

  const row = db.prepare(`
    SELECT id, name, email, role, bio, avatar, favourite_genres
    FROM users
    WHERE id = ?
  `).get(req.user.id);

  res.json({ user: row });
});

app.post("/api/profile/password", requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (!currentPassword || !newPassword) {
    return res.status(400).json({
      error: "Both passwords are required."
    });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({
      error: "New password must be at least 6 characters."
    });
  }

  const row = db.prepare(
    "SELECT password_hash FROM users WHERE id = ?"
  ).get(req.user.id);

  if (!bcrypt.compareSync(currentPassword, row.password_hash)) {
    return res.status(401).json({
      error: "Current password is wrong."
    });
  }

  db.prepare(
    "UPDATE users SET password_hash = ? WHERE id = ?"
  ).run(
    bcrypt.hashSync(newPassword, 10),
    req.user.id
  );

  res.json({ ok: true });
});



/* ============================================================
   SEARCH + FILTER OPTIONS
   Filter options are collected from the WHOLE catalogue.
   Search results are collected separately.
   ============================================================ */

/* Split multiple subjects stored in one field */
function splitCatalogueValues(value) {
  return String(value || "")
    .split(/[,;|]/)
    .map(value => value.trim())
    .filter(Boolean);
}

/* Remove duplicates and sort values */
function uniqueSorted(values, numeric = false) {
  const cleaned = [...new Set(
    values
      .map(value => String(value ?? "").trim())
      .filter(Boolean)
  )];

  return cleaned.sort((a, b) => {
    if (numeric) {
      return Number(b) - Number(a);
    }

    return a.localeCompare(b, undefined, {
      numeric: true,
      sensitivity: "base"
    });
  });
}

/* Get filter options from every catalogue record */
function getCatalogueFilterOptions() {
  const rows = db.prepare(`
    SELECT
      type,
      author,
      year,
      subjects,
      location
    FROM items
  `).all();

  return {
    resourceTypes: uniqueSorted(
      rows.map(row => row.type)
    ),

    authors: uniqueSorted(
      rows.map(row => row.author)
    ),

    years: uniqueSorted(
      rows
        .map(row => row.year)
        .filter(value => value !== null && value !== ""),
      true
    ),

    subjects: uniqueSorted(
      rows.flatMap(row => splitCatalogueValues(row.subjects))
    ),

    locations: uniqueSorted(
      rows.map(row => row.location)
    )
  };
}

/* Catalogue search endpoint */
app.get("/api/search", (req, res) => {
  try {
    const q = String(req.query.q || "")
      .trim()
      .toLowerCase();

    const type = String(req.query.type || "")
      .trim()
      .toLowerCase();

    const subject = String(req.query.subject || "")
      .trim()
      .toLowerCase();

    const minYear = Number(req.query.minYear) || null;
    const maxYear = Number(req.query.maxYear) || null;

    const synonyms = {
      "ui": "user interface",
      "ux": "user experience",
      "hci": "human computer interaction",
      "opac": "library catalogue",
      "catalog": "catalogue",
      "cosc435": "cosc 435 user interface design",
      "cosc 435": "user interface design"
    };

    const extras = [];

    for (const key in synonyms) {
      if (q.includes(key)) {
        extras.push(synonyms[key]);
      }
    }

    const expanded = [q, ...extras].join(" ").trim();

    const words = expanded
      .split(/\s+/)
      .filter(word => word.length > 1);

    const where = [];
    const params = [];

    for (const word of words) {
      where.push(`
        (
          LOWER(IFNULL(title, '')) LIKE ?
          OR LOWER(IFNULL(author, '')) LIKE ?
          OR LOWER(IFNULL(journal, '')) LIKE ?
          OR LOWER(IFNULL(description, '')) LIKE ?
          OR LOWER(IFNULL(call_number, '')) LIKE ?
          OR LOWER(IFNULL(subjects, '')) LIKE ?
        )
      `);

      const like = `%${word}%`;

      params.push(
        like, like, like,
        like, like, like
      );
    }

    if (subject) {
      where.push("LOWER(IFNULL(subjects, '')) LIKE ?");
      params.push(`%${subject}%`);
    }

    if (minYear) {
      where.push("CAST(year AS INTEGER) >= ?");
      params.push(minYear);
    }

    if (maxYear) {
      where.push("CAST(year AS INTEGER) <= ?");
      params.push(maxYear);
    }

    let sql = "SELECT * FROM items";

    if (where.length) {
      sql += " WHERE " + where.join(" AND ");
    }

    if (type && type !== "all") {
      sql += (where.length ? " AND " : " WHERE ");
      sql += "LOWER(IFNULL(type, '')) = ?";
      params.push(type);
    }

    sql += `
      ORDER BY
        CAST(year AS INTEGER) DESC,
        title COLLATE NOCASE ASC
    `;

    const rows = db.prepare(sql).all(...params);

    const items = rows.map(item => ({
      ...item,

      type: item.type || "other",
      resource_type: item.type || "other",

      author: item.author || "",

      year: item.year ?? "",
      publication_year: item.year ?? "",

      subjects: item.subjects || "",
      subject: item.subjects || "",
      category: item.subjects || "",

      location: item.location || "",
      library_location: item.location || "",

      available_copies: Number(item.available_copies) || 0,
      total_copies: Number(item.total_copies) || 0,

      cover_url: item.cover_url || ""
    }));

    /*
      IMPORTANT:
      These filter options are taken from the whole catalogue,
      not just the current search results.
    */
    const filters = getCatalogueFilterOptions();

    res.json({
      query: q,
      count: items.length,
      items,
      filters
    });

  } catch (error) {
    console.error("Catalogue search failed:", error);

    res.status(500).json({
      error: "The catalogue search could not be completed.",
      details: error.message
    });
  }
});


/* ============================================================
   BROWSE
   ============================================================ */

app.get("/api/browse", (req, res) => {
  const featured = db.prepare(`
    SELECT * FROM items
    WHERE cover_url != ''
    ORDER BY RANDOM()
    LIMIT 12
  `).all();

  const newest = db.prepare(`
    SELECT * FROM items
    WHERE type = 'book'
    ORDER BY year DESC
    LIMIT 12
  `).all();

  const formatItem = (item) => ({
    ...item,
    fallback_index: (item.title.length % 6) + 1
  });

  const subjects = db.prepare(`
    SELECT subjects, COUNT(*) AS n
    FROM items
    WHERE type = 'book' AND subjects != ''
    GROUP BY subjects
    ORDER BY n DESC
    LIMIT 8
  `).all();

  res.json({
    featured: featured.map(formatItem),
    newest: newest.map(formatItem),
    subjects
  });
});

/* ============================================================
   ITEM DETAIL
   ============================================================ */

app.get("/api/items/:id", (req, res) => {
  const item = db.prepare(
    "SELECT * FROM items WHERE id = ?"
  ).get(req.params.id);

  if (!item) {
    return res.status(404).json({ error: "Item not found." });
  }

  const rating = db.prepare(`
    SELECT AVG(rating) AS avg, COUNT(*) AS n
    FROM reviews
    WHERE item_id = ?
  `).get(item.id);

  const similar = db.prepare(`
    SELECT * FROM items
    WHERE id != ? AND type = ? AND (subjects = ? OR author = ?)
    LIMIT 6
  `).all(item.id, item.type, item.subjects, item.author);

  res.json({
    item,
    rating: {
      average: rating.avg || 0,
      count: rating.n || 0
    },
    similar
  });
});

/* ============================================================
   BORROWING
   ============================================================ */

app.post("/api/loans", requireAuth, (req, res) => {
  const { itemId } = req.body || {};

  if (!itemId) {
    return res.status(400).json({ error: "itemId is required." });
  }

  const item = db.prepare(
    "SELECT * FROM items WHERE id = ?"
  ).get(itemId);

  if (!item) {
    return res.status(404).json({ error: "Item not found." });
  }

  if (item.available_copies < 1) {
    return res.status(400).json({
      error: "No copies available. You can place a hold instead."
    });
  }

  const existing = db.prepare(`
    SELECT id FROM loans
    WHERE user_id = ? AND item_id = ? AND returned_at IS NULL
  `).get(req.user.id, itemId);

  if (existing) {
    return res.status(400).json({
      error: "You already have this item on loan."
    });
  }

  const dueAt = new Date(
    Date.now() + 14 * 24 * 60 * 60 * 1000
  ).toISOString();

  db.prepare(`
    INSERT INTO loans (user_id, item_id, due_at)
    VALUES (?, ?, ?)
  `).run(req.user.id, itemId, dueAt);

  db.prepare(`
    UPDATE items
    SET available_copies = available_copies - 1
    WHERE id = ?
  `).run(itemId);

  db.prepare(`
    INSERT INTO history (user_id, item_id, action)
    VALUES (?, ?, 'borrow')
  `).run(req.user.id, itemId);

  res.json({ ok: true, dueAt });
});

app.post("/api/loans/:id/return", requireAuth, (req, res) => {
  const loan = db.prepare(`
    SELECT * FROM loans
    WHERE id = ? AND user_id = ?
  `).get(req.params.id, req.user.id);

  if (!loan) {
    return res.status(404).json({ error: "Loan not found." });
  }

  if (loan.returned_at) {
    return res.status(400).json({ error: "Already returned." });
  }

  db.prepare(`
    UPDATE loans
    SET returned_at = datetime('now')
    WHERE id = ?
  `).run(loan.id);

  db.prepare(`
    UPDATE items
    SET available_copies = available_copies + 1
    WHERE id = ?
  `).run(loan.item_id);

  db.prepare(`
    INSERT INTO history (user_id, item_id, action)
    VALUES (?, ?, 'return')
  `).run(req.user.id, loan.item_id);

  res.json({ ok: true });
});

app.get("/api/loans", requireAuth, (req, res) => {
  const loans = db.prepare(`
    SELECT loans.id, loans.borrowed_at, loans.due_at, loans.returned_at,
           items.id AS item_id, items.title, items.author, items.cover,
           items.cover_url, items.call_number, items.location
    FROM loans
    JOIN items ON items.id = loans.item_id
    WHERE loans.user_id = ?
    ORDER BY loans.borrowed_at DESC
  `).all(req.user.id);

  res.json({ loans });
});

/* ============================================================
   REVIEWS
   ============================================================ */

app.get("/api/items/:id/reviews", (req, res) => {
  const rows = db.prepare(`
    SELECT reviews.*, users.name AS user_name
    FROM reviews
    JOIN users ON users.id = reviews.user_id
    WHERE reviews.item_id = ?
    ORDER BY reviews.created_at DESC
  `).all(req.params.id);

  res.json({ reviews: rows });
});

app.post("/api/items/:id/reviews", requireAuth, (req, res) => {
  const { rating, body } = req.body || {};
  const r = Number(rating);

  if (!r || r < 1 || r > 5) {
    return res.status(400).json({
      error: "Rating must be 1–5."
    });
  }

  const existing = db.prepare(`
    SELECT id FROM reviews
    WHERE user_id = ? AND item_id = ?
  `).get(req.user.id, req.params.id);

  if (existing) {
    db.prepare(`
      UPDATE reviews SET rating = ?, body = ?
      WHERE id = ?
    `).run(r, body || "", existing.id);
  } else {
    db.prepare(`
      INSERT INTO reviews (user_id, item_id, rating, body)
      VALUES (?, ?, ?, ?)
    `).run(req.user.id, req.params.id, r, body || "");
  }

  res.json({ ok: true });
});

/* ============================================================
   FAVOURITES
   ============================================================ */

app.post("/api/favourites/:itemId", requireAuth, (req, res) => {
  const exists = db.prepare(`
    SELECT id FROM favourites
    WHERE user_id = ? AND item_id = ?
  `).get(req.user.id, req.params.itemId);

  if (exists) {
    db.prepare(
      "DELETE FROM favourites WHERE id = ?"
    ).run(exists.id);

    return res.json({ ok: true, saved: false });
  }

  db.prepare(`
    INSERT INTO favourites (user_id, item_id)
    VALUES (?, ?)
  `).run(req.user.id, req.params.itemId);

  res.json({ ok: true, saved: true });
});

app.get("/api/favourites", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT items.*
    FROM favourites
    JOIN items ON items.id = favourites.item_id
    WHERE favourites.user_id = ?
    ORDER BY favourites.created_at DESC
  `).all(req.user.id);

  res.json({ items: rows });
});

/* ============================================================
   HISTORY
   ============================================================ */

app.get("/api/history", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT history.action, history.created_at,
           items.id AS item_id, items.title, items.author,
           items.cover, items.cover_url
    FROM history
    JOIN items ON items.id = history.item_id
    WHERE history.user_id = ?
    ORDER BY history.created_at DESC
    LIMIT 100
  `).all(req.user.id);

  res.json({ history: rows });
});

app.post("/api/history/:itemId", requireAuth, (req, res) => {
  const { action } = req.body || {};

  db.prepare(`
    INSERT INTO history (user_id, item_id, action)
    VALUES (?, ?, ?)
  `).run(req.user.id, req.params.itemId, action || "view");

  res.json({ ok: true });
});

/* ============================================================
   THE READER — VERIFIED DIGITAL ACCESS
   ============================================================ */

app.get("/api/read/:id", (req, res) => {
  const item = db.prepare(
    "SELECT * FROM items WHERE id = ?"
  ).get(req.params.id);

  if (!item) {
    return res.status(404).json({
      available: false,
      error: "Item not found."
    });
  }

  const accessType = item.digital_access_type || "unavailable";
  const digitalUrl = (item.digital_url || "").trim();

  if (accessType === "unavailable" || !digitalUrl) {
    return res.json({
      available: false,
      title: item.title,
      message: "A verified digital copy is not currently available for this item.",
      provider: item.digital_provider || "",
      notes: item.digital_access_notes || ""
    });
  }

  const checked = validateDigitalAccess(accessType, digitalUrl);

  if (!checked.valid) {
    console.error(
      `Invalid digital access information for item ${item.id}: ${checked.error}`
    );

    return res.json({
      available: false,
      title: item.title,
      message: "The digital access link has not been configured correctly."
    });
  }

  if (accessType === "external") {
    return res.json({
      available: true,
      mode: "external",
      title: item.title,
      provider: item.digital_provider || "External provider",
      url: checked.url,
      notes: item.digital_access_notes || ""
    });
  }

  if (accessType === "embedded") {
    return res.json({
      available: true,
      mode: "embedded",
      title: item.title,
      provider: item.digital_provider || "Digital library",
      url: checked.url,
      notes: item.digital_access_notes || ""
    });
  }

  if (accessType === "lendable") {
    return res.json({
      available: true,
      mode: "external",
      accessType: "lendable",
      title: item.title,
      provider: item.digital_provider || "Digital lending provider",
      url: checked.url,
      notes: item.digital_access_notes ||
        "Access may require an account or a borrowing request with the provider."
    });
  }

  res.json({
    available: false,
    title: item.title,
    message: "Digital access is not currently available."
  });
});

/* ============================================================
   READING PROGRESS & BOOKMARKS
   ============================================================ */

app.get("/api/progress/:itemId", requireAuth, (req, res) => {
  const row = db.prepare(`
    SELECT page, updated_at
    FROM reading_progress
    WHERE user_id = ? AND item_id = ?
  `).get(req.user.id, req.params.itemId);

  res.json({ progress: row || null });
});

app.post("/api/progress/:itemId", requireAuth, (req, res) => {
  const { page } = req.body || {};
  const p = Math.max(1, Number(page) || 1);

  const existing = db.prepare(`
    SELECT id FROM reading_progress
    WHERE user_id = ? AND item_id = ?
  `).get(req.user.id, req.params.itemId);

  if (existing) {
    db.prepare(`
      UPDATE reading_progress
      SET page = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(p, existing.id);
  } else {
    db.prepare(`
      INSERT INTO reading_progress (user_id, item_id, page)
      VALUES (?, ?, ?)
    `).run(req.user.id, req.params.itemId, p);
  }

  res.json({ ok: true });
});

app.get("/api/reading", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT reading_progress.*, items.title, items.author,
           items.cover, items.cover_url
    FROM reading_progress
    JOIN items ON items.id = reading_progress.item_id
    WHERE reading_progress.user_id = ?
    ORDER BY reading_progress.updated_at DESC
    LIMIT 20
  `).all(req.user.id);

  res.json({ reading: rows });
});

app.get("/api/bookmarks/:itemId", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT * FROM bookmarks
    WHERE user_id = ? AND item_id = ?
    ORDER BY page
  `).all(req.user.id, req.params.itemId);

  res.json({ bookmarks: rows });
});

app.post("/api/bookmarks/:itemId", requireAuth, (req, res) => {
  const { page, note } = req.body || {};

  db.prepare(`
    INSERT INTO bookmarks (user_id, item_id, page, note)
    VALUES (?, ?, ?, ?)
  `).run(
    req.user.id,
    req.params.itemId,
    Math.max(1, Number(page) || 1),
    note || ""
  );

  res.json({ ok: true });
});

app.delete("/api/bookmarks/:id", requireAuth, (req, res) => {
  db.prepare(`
    DELETE FROM bookmarks
    WHERE id = ? AND user_id = ?
  `).run(req.params.id, req.user.id);

  res.json({ ok: true });
});

/* ============================================================
   USER STATISTICS
   ============================================================ */

app.get("/api/stats", requireAuth, (req, res) => {
  const borrowed = db.prepare(`
    SELECT COUNT(*) AS n FROM loans WHERE user_id = ?
  `).get(req.user.id).n;

  const reviewed = db.prepare(`
    SELECT COUNT(*) AS n FROM reviews WHERE user_id = ?
  `).get(req.user.id).n;

  const favourites = db.prepare(`
    SELECT COUNT(*) AS n FROM favourites WHERE user_id = ?
  `).get(req.user.id).n;

  const reading = db.prepare(`
    SELECT COUNT(*) AS n FROM reading_progress WHERE user_id = ?
  `).get(req.user.id).n;

  res.json({ borrowed, reviewed, favourites, reading });
});

/* ============================================================
   ADMIN — ADD ITEMS
   ============================================================ */

app.post("/api/items", requireAdmin, (req, res) => {
  const {
    type, title, author, year, journal, cover, cover_url,
    description, location, call_number, subjects, page_count,
    total_copies, digital_access_type, digital_url,
    digital_provider, digital_access_notes
  } = req.body || {};

  if (!type || !title || !author) {
    return res.status(400).json({
      error: "type, title and author are required."
    });
  }

  const digital = validateDigitalAccess(
    digital_access_type || "unavailable",
    digital_url || ""
  );

  if (!digital.valid) {
    return res.status(400).json({ error: digital.error });
  }

  const copies = Math.max(1, Number(total_copies) || 1);

  const info = db.prepare(`
    INSERT INTO items (
      type, title, author, year, journal, cover, cover_url,
      description, location, call_number, subjects, page_count,
      total_copies, available_copies,
      digital_access_type, digital_url, digital_provider,
      digital_verified_at, digital_access_notes
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    type,
    title,
    author,
    year || null,
    journal || null,
    cover || "📘",
    cover_url || "",
    description || "",
    location || "",
    call_number || "",
    subjects || "",
    page_count || 0,
    copies,
    copies,
    digital.type,
    digital.url,
    digital_provider || "",
    digital.type === "unavailable" ? "" : new Date().toISOString(),
    digital_access_notes || ""
  );

  const item = db.prepare(
    "SELECT * FROM items WHERE id = ?"
  ).get(info.lastInsertRowid);

  res.json({ item });
});

/* ============================================================
   ADMIN — UPDATE ITEMS
   ============================================================ */

app.put("/api/items/:id", requireAdmin, (req, res) => {
  const existing = db.prepare(
    "SELECT * FROM items WHERE id = ?"
  ).get(req.params.id);

  if (!existing) {
    return res.status(404).json({ error: "Item not found." });
  }

  const f = { ...existing, ...req.body };

  const digital = validateDigitalAccess(
    f.digital_access_type || "unavailable",
    f.digital_url || ""
  );

  if (!digital.valid) {
    return res.status(400).json({ error: digital.error });
  }

  const digitalChanged =
    digital.type !== existing.digital_access_type ||
    digital.url !== (existing.digital_url || "");

  db.prepare(`
    UPDATE items SET
      type = ?, title = ?, author = ?, year = ?, journal = ?,
      cover = ?, cover_url = ?, description = ?, location = ?,
      call_number = ?, subjects = ?, page_count = ?, total_copies = ?,
      digital_access_type = ?, digital_url = ?, digital_provider = ?,
      digital_verified_at = ?, digital_access_notes = ?
    WHERE id = ?
  `).run(
    f.type,
    f.title,
    f.author,
    f.year || null,
    f.journal || null,
    f.cover || "📘",
    f.cover_url || "",
    f.description || "",
    f.location || "",
    f.call_number || "",
    f.subjects || "",
    f.page_count || 0,
    f.total_copies || 1,
    digital.type,
    digital.url,
    f.digital_provider || "",
    digitalChanged
      ? (digital.type === "unavailable" ? "" : new Date().toISOString())
      : (f.digital_verified_at || ""),
    f.digital_access_notes || "",
    existing.id
  );

  const item = db.prepare(
    "SELECT * FROM items WHERE id = ?"
  ).get(existing.id);

  res.json({ item });
});

/* ============================================================
   ADMIN — DELETE ITEMS
   ============================================================ */

app.delete("/api/items/:id", requireAdmin, (req, res) => {
  const info = db.prepare(
    "DELETE FROM items WHERE id = ?"
  ).run(req.params.id);

  if (info.changes === 0) {
    return res.status(404).json({ error: "Item not found." });
  }

  res.json({ ok: true });
});

/* ============================================================
   CATCH-ALL
   ============================================================ */

app.get("*", (req, res) => {
  res.sendFile(
    path.join(__dirname, "..", "public", "index.html")
  );
});

/* ============================================================
   SERVER START
   ============================================================ */
app.listen(PORT, "0.0.0.0", () => {
  console.log(`TUK Library server running on port ${PORT}`);
  console.log("Existing library features are enabled.");

  const total = db.prepare(
    "SELECT COUNT(*) AS n FROM items"
  ).get().n;

  console.log(`Total items in database: ${total}`);
});
