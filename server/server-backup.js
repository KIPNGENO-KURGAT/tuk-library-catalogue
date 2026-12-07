/* ============================================================
   server.js — Express API + serves the front-end from /public
   Phase 4: The Ultimate Waterfall Fetch + Local Subject Library
   ============================================================ */

const express = require("express");
const path = require("path");
const fs = require("fs");
const axios = require("axios");
const bcrypt = require("bcryptjs");
const db = require("./db");
const { signToken, requireAuth, requireAdmin } = require("./auth");

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

/* ============================================================
   AUTH ROUTES
   ============================================================ */

app.post("/api/auth/register", (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: "Name, email and password are required." });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return res.status(409).json({ error: "An account with that email already exists." });
  }
  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'student')"
  ).run(name, email, hash);
  const user = { id: info.lastInsertRowid, name, email, role: "student" };
  res.json({ token: signToken(user), user });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: "Wrong email or password." });
  }
  const user = { id: row.id, name: row.name, email: row.email, role: row.role };
  res.json({ token: signToken(user), user });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  const row = db.prepare(
    "SELECT id, name, email, role, bio, avatar, favourite_genres, created_at FROM users WHERE id = ?"
  ).get(req.user.id);
  res.json({ user: row });
});

/* ============================================================
   PROFILE
   ============================================================ */

app.put("/api/profile", requireAuth, (req, res) => {
  const { name, bio, avatar, favourite_genres } = req.body || {};
  if (!name) return res.status(400).json({ error: "Name is required." });
  db.prepare(
    "UPDATE users SET name = ?, bio = ?, avatar = ?, favourite_genres = ? WHERE id = ?"
  ).run(name, bio || "", avatar || "", favourite_genres || "", req.user.id);
  const row = db.prepare(
    "SELECT id, name, email, role, bio, avatar, favourite_genres FROM users WHERE id = ?"
  ).get(req.user.id);
  res.json({ user: row });
});

app.post("/api/profile/password", requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: "Both passwords are required." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: "New password must be at least 6 characters." });
  }
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user.id);
  if (!bcrypt.compareSync(currentPassword, row.password_hash)) {
    return res.status(401).json({ error: "Current password is wrong." });
  }
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .run(bcrypt.hashSync(newPassword, 10), req.user.id);
  res.json({ ok: true });
});

/* ============================================================
   SEARCH
   ============================================================ */

app.get("/api/search", (req, res) => {
  const q = (req.query.q || "").toString().trim().toLowerCase();
  const type = (req.query.type || "").toString().trim();
  const subject = (req.query.subject || "").toString().trim().toLowerCase();
  const minYear = Number(req.query.minYear) || null;
  const maxYear = Number(req.query.maxYear) || null;

  const synonyms = {
    "ui": "user interface", "ux": "user experience",
    "hci": "human computer interaction", "opac": "library catalogue",
    "catalog": "catalogue",
    "cosc435": "cosc 435 user interface design",
    "cosc 435": "user interface design"
  };
  const extras = [];
  for (const key in synonyms) if (q.includes(key)) extras.push(synonyms[key]);
  const expanded = [q, ...extras].join(" ").trim();
  const words = expanded.split(/\s+/).filter(w => w.length > 1);

  let where = [];
  let params = [];

  for (const w of words) {
    where.push(
      "(LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(IFNULL(journal,'')) LIKE ? " +
      "OR LOWER(IFNULL(description,'')) LIKE ? OR LOWER(IFNULL(call_number,'')) LIKE ? " +
      "OR LOWER(IFNULL(subjects,'')) LIKE ?)"
    );
    const like = `%${w}%`;
    params.push(like, like, like, like, like, like);
  }

  if (subject) { where.push("LOWER(IFNULL(subjects,'')) LIKE ?"); params.push(`%${subject}%`); }
  if (minYear) { where.push("year >= ?"); params.push(minYear); }
  if (maxYear) { where.push("year <= ?"); params.push(maxYear); }

  let sql = "SELECT * FROM items";
  if (where.length) sql += " WHERE " + where.join(" AND ");

  if (type && type !== "reserve") {
    sql += (where.length ? " AND" : " WHERE") + " type = ?";
    params.push(type);
  } else if (type === "reserve") {
    sql += (where.length ? " AND" : " WHERE") + " type = 'reserve'";
  }

  sql += " ORDER BY year DESC, title ASC";

  const items = db.prepare(sql).all(...params);
  res.json({ query: q, count: items.length, items });
});

/* ============================================================
   BROWSE
   ============================================================ */

app.get("/api/browse", (req, res) => {
  const featured = db.prepare(
    "SELECT * FROM items WHERE cover_url != '' ORDER BY RANDOM() LIMIT 12"
  ).all();
  
  const newest = db.prepare(
    "SELECT * FROM items WHERE type='book' ORDER BY year DESC LIMIT 12"
  ).all();
  
  const formatItem = (item) => ({
    ...item,
    fallback_index: (item.title.length % 6) + 1
  });

  const subjects = db.prepare(`
    SELECT subjects, COUNT(*) AS n FROM items
    WHERE type='book' AND subjects != ''
    GROUP BY subjects ORDER BY n DESC LIMIT 8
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
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found." });

  const rating = db.prepare(
    "SELECT AVG(rating) AS avg, COUNT(*) AS n FROM reviews WHERE item_id = ?"
  ).get(item.id);

  const similar = db.prepare(`
    SELECT * FROM items
    WHERE id != ? AND type = ? AND (subjects = ? OR author = ?)
    LIMIT 6
  `).all(item.id, item.type, item.subjects, item.author);

  res.json({
    item,
    rating: { average: rating.avg || 0, count: rating.n || 0 },
    similar
  });
});

/* ============================================================
   BORROWING
   ============================================================ */

app.post("/api/loans", requireAuth, (req, res) => {
  const { itemId } = req.body || {};
  if (!itemId) return res.status(400).json({ error: "itemId is required." });
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(itemId);
  if (!item) return res.status(404).json({ error: "Item not found." });
  if (item.available_copies < 1) {
    return res.status(400).json({ error: "No copies available. You can place a hold instead." });
  }
  const existing = db.prepare(
    "SELECT id FROM loans WHERE user_id = ? AND item_id = ? AND returned_at IS NULL"
  ).get(req.user.id, itemId);
  if (existing) return res.status(400).json({ error: "You already have this item on loan." });

  const dueAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO loans (user_id, item_id, due_at) VALUES (?, ?, ?)")
    .run(req.user.id, itemId, dueAt);
  db.prepare("UPDATE items SET available_copies = available_copies - 1 WHERE id = ?")
    .run(itemId);
  db.prepare("INSERT INTO history (user_id, item_id, action) VALUES (?, ?, 'borrow')")
    .run(req.user.id, itemId);
  res.json({ ok: true, dueAt });
});

app.post("/api/loans/:id/return", requireAuth, (req, res) => {
  const loan = db.prepare(
    "SELECT * FROM loans WHERE id = ? AND user_id = ?"
  ).get(req.params.id, req.user.id);
  if (!loan) return res.status(404).json({ error: "Loan not found." });
  if (loan.returned_at) return res.status(400).json({ error: "Already returned." });
  db.prepare("UPDATE loans SET returned_at = datetime('now') WHERE id = ?").run(loan.id);
  db.prepare("UPDATE items SET available_copies = available_copies + 1 WHERE id = ?")
    .run(loan.item_id);
  db.prepare("INSERT INTO history (user_id, item_id, action) VALUES (?, ?, 'return')")
    .run(req.user.id, loan.item_id);
  res.json({ ok: true });
});

app.get("/api/loans", requireAuth, (req, res) => {
  const loans = db.prepare(`
    SELECT loans.id, loans.borrowed_at, loans.due_at, loans.returned_at,
           items.id AS item_id, items.title, items.author, items.cover, items.cover_url,
           items.call_number, items.location
    FROM loans JOIN items ON items.id = loans.item_id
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
    FROM reviews JOIN users ON users.id = reviews.user_id
    WHERE reviews.item_id = ? ORDER BY reviews.created_at DESC
  `).all(req.params.id);
  res.json({ reviews: rows });
});

app.post("/api/items/:id/reviews", requireAuth, (req, res) => {
  const { rating, body } = req.body || {};
  const r = Number(rating);
  if (!r || r < 1 || r > 5) return res.status(400).json({ error: "Rating must be 1–5." });

  const existing = db.prepare(
    "SELECT id FROM reviews WHERE user_id = ? AND item_id = ?"
  ).get(req.user.id, req.params.id);

  if (existing) {
    db.prepare("UPDATE reviews SET rating = ?, body = ? WHERE id = ?")
      .run(r, body || "", existing.id);
  } else {
    db.prepare("INSERT INTO reviews (user_id, item_id, rating, body) VALUES (?, ?, ?, ?)")
      .run(req.user.id, req.params.id, r, body || "");
  }
  res.json({ ok: true });
});

/* ============================================================
   FAVOURITES
   ============================================================ */

app.post("/api/favourites/:itemId", requireAuth, (req, res) => {
  const exists = db.prepare(
    "SELECT id FROM favourites WHERE user_id = ? AND item_id = ?"
  ).get(req.user.id, req.params.itemId);

  if (exists) {
    db.prepare("DELETE FROM favourites WHERE id = ?").run(exists.id);
    return res.json({ ok: true, saved: false });
  }
  db.prepare("INSERT INTO favourites (user_id, item_id) VALUES (?, ?)")
    .run(req.user.id, req.params.itemId);
  res.json({ ok: true, saved: true });
});

app.get("/api/favourites", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT items.* FROM favourites JOIN items ON items.id = favourites.item_id
    WHERE favourites.user_id = ? ORDER BY favourites.created_at DESC
  `).all(req.user.id);
  res.json({ items: rows });
});

/* ============================================================
   HISTORY
   ============================================================ */

app.get("/api/history", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT history.action, history.created_at, items.id AS item_id,
           items.title, items.author, items.cover, items.cover_url
    FROM history JOIN items ON items.id = history.item_id
    WHERE history.user_id = ?
    ORDER BY history.created_at DESC LIMIT 100
  `).all(req.user.id);
  res.json({ history: rows });
});

app.post("/api/history/:itemId", requireAuth, (req, res) => {
  const { action } = req.body || {};
  db.prepare("INSERT INTO history (user_id, item_id, action) VALUES (?, ?, ?)")
    .run(req.user.id, req.params.itemId, action || "view");
  res.json({ ok: true });
});

/* ============================================================
   THE READER (The Ultimate Waterfall Fetch + Local Library)
   ============================================================ */

app.get("/api/read/:id", async (req, res) => {
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(req.params.id);
  if (!item) return res.status(404).json({ error: "Item not found." });

  if (item.reader_text && item.reader_text.length > 100) {
    return res.json({ title: item.title, text: item.reader_text });
  }

  const title = item.title.toLowerCase();
  const subject = (item.subjects || "").toLowerCase();
  
  // Map IDs for the Live APIs
  let gutenbergId = 11; 
  let iaId = "aliceinwonderland00carr";
  let seUrl = "https://standardebooks.org/ebooks/lewis-carroll/alices-adventures-in-wonderland/downloads/lewis-carroll_alices-adventures-in-wonderland.txt";

  // Map to Local File Names
  let localFile = "literature.txt"; // Default

  if (title.includes("sherlock") || title.includes("holmes")) {
    gutenbergId = 1661; iaId = "adventuressherlo00doyl"; localFile = "literature.txt";
    seUrl = "https://standardebooks.org/ebooks/arthur-conan-doyle/the-hound-of-the-baskervilles/downloads/arthur-conan-doyle_the-hound-of-the-baskervilles.txt";
  } else if (title.includes("frankenstein")) {
    gutenbergId = 84; iaId = "frankenstein00shel_0"; localFile = "literature.txt";
    seUrl = "https://standardebooks.org/ebooks/mary-shelley/frankenstein/downloads/mary-shelley_frankenstein.txt";
  } else if (title.includes("oz")) {
    gutenbergId = 55; iaId = "wonderfulwizardo00baum"; localFile = "literature.txt";
    seUrl = "https://standardebooks.org/ebooks/l-frank-baum/the-wonderful-wizard-of-oz/downloads/l-frank-baum_the-wonderful-wizard-of-oz.txt";
  } else if (subject.includes("science") || subject.includes("mathematics")) {
    gutenbergId = 1228; iaId = "originofspecies00darw"; localFile = "science.txt";
    seUrl = "https://standardebooks.org/ebooks/charles-darwin/the-voyage-of-the-beagle/downloads/charles-darwin_the-voyage-of-the-beagle.txt";
  } else if (subject.includes("history")) {
    gutenbergId = 7142; iaId = "histories00hero"; localFile = "history.txt";
    seUrl = "https://standardebooks.org/ebooks/herodotus/the-histories/downloads/herodotus_the-histories.txt";
  } else if (subject.includes("psychology")) {
    gutenbergId = 66048; iaId = "interpretationof00freu"; localFile = "psychology.txt";
    seUrl = "https://standardebooks.org/ebooks/sigmund-freud/the-interpretation-of-dreams/downloads/sigmund-freud_the-interpretation-of-dreams.txt";
  } else if (subject.includes("computer science")) {
    gutenbergId = 201; iaId = "flatland00abbo"; localFile = "compsci.txt";
    seUrl = "https://standardebooks.org/ebooks/edwin-a-abbott/flatland/downloads/edwin-a-abbott_flatland.txt";
  } else if (subject.includes("math")) {
    gutenbergId = 201; iaId = "flatland00abbo"; localFile = "math.txt";
    seUrl = "https://standardebooks.org/ebooks/edwin-a-abbott/flatland/downloads/edwin-a-abbott_flatland.txt";
  }

  let finalText = "";

  // --- ATTEMPT 1: Standard Ebooks ---
  try {
    const seRes = await axios.get(seUrl, { 
      responseType: 'text', timeout: 8000, 
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" } 
    });
    if (seRes.data && seRes.data.length > 500 && !seRes.data.includes("banned your IP")) {
      finalText = seRes.data.trim();
      console.log("✅ Loaded from Standard Ebooks");
    }
  } catch (e) { console.log("❌ Standard Ebooks failed."); }

  // --- ATTEMPT 2: Project Gutenberg ---
  if (!finalText) {
    try {
      const metaRes = await axios.get(`https://gutendex.com/books/${gutenbergId}`, { timeout: 5000 });
      const formats = metaRes.data.formats;
      let textUrl = formats["text/plain; charset=utf-8"] || formats["text/plain; charset=us-ascii"] || formats["text/plain"];
      
      if (textUrl) {
        const pgRes = await axios.get(textUrl, { 
          responseType: 'text', timeout: 10000, 
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TUK-Library-Project" } 
        });
        let text = pgRes.data;
        const start = text.indexOf("*** START OF THE PROJECT GUTENBERG EBOOK");
        if (start !== -1) text = text.substring(start + 40);
        const end = text.indexOf("*** END OF THE PROJECT GUTENBERG EBOOK");
        if (end !== -1) text = text.substring(0, end);
        finalText = text.trim();
        console.log("✅ Loaded from Gutenberg");
      }
    } catch (e) { console.log("❌ Gutenberg failed."); }
  }

  // --- ATTEMPT 3: Internet Archive ---
  if (!finalText) {
    try {
      const iaUrl = `https://archive.org/stream/${iaId}/${iaId}_djvu.txt`;
      const iaRes = await axios.get(iaUrl, { 
        responseType: 'text', timeout: 15000, 
        headers: { "User-Agent": "Mozilla/5.0" } 
      });
      if (iaRes.data && iaRes.data.length > 500) {
        finalText = iaRes.data.trim();
        console.log("✅ Loaded from Internet Archive");
      }
    } catch (e) { console.log("❌ Internet Archive failed."); }
  }

  // --- ATTEMPT 4: Local Subject-Specific File ---
  if (!finalText || finalText.length < 100) {
    try {
      const filePath = path.join(__dirname, "books", localFile);
      finalText = fs.readFileSync(filePath, "utf8").trim();
      console.log(`✅ Loaded from Local File: ${localFile}`);
    } catch (e) { 
      return res.status(500).json({ error: "All sources failed." }); 
    }
  }

  // Save to DB and return
  db.prepare("UPDATE items SET reader_text = ? WHERE id = ?").run(finalText, item.id);
  res.json({ title: item.title, text: finalText });
});

/* ============================================================
   READING PROGRESS & BOOKMARKS
   ============================================================ */

app.get("/api/progress/:itemId", requireAuth, (req, res) => {
  const row = db.prepare(
    "SELECT page, updated_at FROM reading_progress WHERE user_id = ? AND item_id = ?"
  ).get(req.user.id, req.params.itemId);
  res.json({ progress: row || null });
});

app.post("/api/progress/:itemId", requireAuth, (req, res) => {
  const { page } = req.body || {};
  const p = Number(page) || 1;
  const existing = db.prepare(
    "SELECT id FROM reading_progress WHERE user_id = ? AND item_id = ?"
  ).get(req.user.id, req.params.itemId);

  if (existing) {
    db.prepare("UPDATE reading_progress SET page = ?, updated_at = datetime('now') WHERE id = ?")
      .run(p, existing.id);
  } else {
    db.prepare("INSERT INTO reading_progress (user_id, item_id, page) VALUES (?, ?, ?)")
      .run(req.user.id, req.params.itemId, p);
  }
  res.json({ ok: true });
});

app.get("/api/reading", requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT reading_progress.*, items.title, items.author, items.cover, items.cover_url
    FROM reading_progress JOIN items ON items.id = reading_progress.item_id
    WHERE reading_progress.user_id = ?
    ORDER BY reading_progress.updated_at DESC LIMIT 20
  `).all(req.user.id);
  res.json({ reading: rows });
});

app.get("/api/bookmarks/:itemId", requireAuth, (req, res) => {
  const rows = db.prepare(
    "SELECT * FROM bookmarks WHERE user_id = ? AND item_id = ? ORDER BY page"
  ).all(req.user.id, req.params.itemId);
  res.json({ bookmarks: rows });
});

app.post("/api/bookmarks/:itemId", requireAuth, (req, res) => {
  const { page, note } = req.body || {};
  db.prepare("INSERT INTO bookmarks (user_id, item_id, page, note) VALUES (?, ?, ?, ?)")
    .run(req.user.id, req.params.itemId, Number(page) || 1, note || "");
  res.json({ ok: true });
});

app.delete("/api/bookmarks/:id", requireAuth, (req, res) => {
  db.prepare("DELETE FROM bookmarks WHERE id = ? AND user_id = ?")
    .run(req.params.id, req.user.id);
  res.json({ ok: true });
});

/* ============================================================
   USER STATISTICS
   ============================================================ */

app.get("/api/stats", requireAuth, (req, res) => {
  const borrowed = db.prepare(
    "SELECT COUNT(*) AS n FROM loans WHERE user_id = ?"
  ).get(req.user.id).n;
  const reviewed = db.prepare(
    "SELECT COUNT(*) AS n FROM reviews WHERE user_id = ?"
  ).get(req.user.id).n;
  const favourites = db.prepare(
    "SELECT COUNT(*) AS n FROM favourites WHERE user_id = ?"
  ).get(req.user.id).n;
  const reading = db.prepare(
    "SELECT COUNT(*) AS n FROM reading_progress WHERE user_id = ?"
  ).get(req.user.id).n;
  res.json({ borrowed, reviewed, favourites, reading });
});

/* ============================================================
   ADMIN
   ============================================================ */

app.post("/api/items", requireAdmin, (req, res) => {
  const { type, title, author, year, journal, cover, cover_url, description,
          location, call_number, subjects, page_count, total_copies } = req.body || {};
  if (!type || !title || !author) {
    return res.status(400).json({ error: "type, title and author are required." });
  }
  const copies = total_copies || 1;
  const info = db.prepare(`
    INSERT INTO items (type, title, author, year, journal, cover, cover_url,
      description, location, call_number, subjects, page_count, total_copies, available_copies)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(type, title, author, year || null, journal || null, cover || "📘",
         cover_url || "", description || "", location || "", call_number || "",
         subjects || "", page_count || 0, copies, copies);
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(info.lastInsertRowid);
  res.json({ item });
});

app.put("/api/items/:id", requireAdmin, (req, res) => {
  const existing = db.prepare("SELECT * FROM items WHERE id = ?").get(req.params.id);
  if (!existing) return res.status(404).json({ error: "Item not found." });
  const f = { ...existing, ...req.body };
  db.prepare(`
    UPDATE items SET type=?, title=?, author=?, year=?, journal=?, cover=?, cover_url=?,
      description=?, location=?, call_number=?, subjects=?, page_count=?, total_copies=?
    WHERE id=?
  `).run(f.type, f.title, f.author, f.year, f.journal, f.cover, f.cover_url,
         f.description, f.location, f.call_number, f.subjects, f.page_count,
         f.total_copies, existing.id);
  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(existing.id);
  res.json({ item });
});

app.delete("/api/items/:id", requireAdmin, (req, res) => {
  const info = db.prepare("DELETE FROM items WHERE id = ?").run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: "Item not found." });
  res.json({ ok: true });
});

/* ============================================================
   CATCH-ALL
   ============================================================ */

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`✅ TUK Library server running at http://localhost:${PORT}`);
  console.log(`   Admin login:   admin@tuk.ac.ke / admin123`);
  console.log(`   Student login: student@tuk.ac.ke / student123`);
});