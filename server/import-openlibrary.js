
/* ============================================================
   TUK LIBRARY — OPEN LIBRARY IMPORT PREVIEW
   Version 3: Read-only duplicate detection

   IMPORTANT:
   - Does NOT insert books.
   - Does NOT update books.
   - Does NOT delete books.
   - Only previews potential new catalogue records.
   ============================================================ */

const Database = require("better-sqlite3");
const path = require("path");
const https = require("https");

const db = new Database(
  path.join(__dirname, "library.db"),
  { readonly: true }
);

db.pragma("busy_timeout = 10000");

/* ---------- SETTINGS ---------- */

const subjects = [
  "computer_science",
  "science_fiction",
  "history",
  "science",
  "literature",
  "philosophy",
  "psychology",
  "business",
  "mathematics",
  "art",
  "music",
  "medicine"
];

const BOOKS_PER_SUBJECT = 15;
const DELAY_BETWEEN_SUBJECTS = 400;
const MAX_PREVIEW_TITLES = 10;

/* ---------- NORMALIZE TEXT ---------- */

function normalizeText(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/* ---------- LOAD EXISTING CATALOGUE ---------- */

// Load existing records once for read-only comparison.

const existingBooks = db.prepare(`
  SELECT id, title, author, openlibrary_id
  FROM items
`).all();

const existingIds = new Set();
const existingTitleAuthorPairs = new Set();
const existingTitlesWithUnknownAuthors = new Set();

function makePair(title, author) {
  return `${title}|||${author}`;
}

for (const book of existingBooks) {
  const olid = normalizeText(book.openlibrary_id);

  if (olid) {
    existingIds.add(olid);
  }

  const title = normalizeText(book.title);
  const author = normalizeText(book.author);

  if (!title) continue;

  if (!author || author === "unknown") {
    existingTitlesWithUnknownAuthors.add(title);
  } else {
    existingTitleAuthorPairs.add(
      makePair(title, author)
    );
  }
}

/* ---------- TRACK PREVIEW CANDIDATES ---------- */

// These sets prevent the same candidate being previewed
// repeatedly across different subjects.

const previewIds = new Set();
const previewTitleAuthorPairs = new Set();
const previewTitlesWithUnknownAuthors = new Set();

const previewBooks = [];

/* ---------- FETCH OPEN LIBRARY DATA ---------- */

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: {
          "User-Agent": "TUK-Library-Catalogue-Preview/3.0"
        }
      },
      response => {
        let raw = "";

        if (response.statusCode !== 200) {
          response.resume();
          reject(
            new Error(`HTTP status ${response.statusCode}`)
          );
          return;
        }

        response.setEncoding("utf8");

        response.on("data", chunk => {
          raw += chunk;
        });

        response.on("end", () => {
          try {
            resolve(JSON.parse(raw));
          } catch {
            reject(new Error("Invalid JSON response"));
          }
        });
      }
    );

    request.setTimeout(15000, () => {
      request.destroy(new Error("Request timed out"));
    });

    request.on("error", reject);
  });
}

/* ---------- DELAY ---------- */

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* ---------- CHECK DUPLICATES ---------- */

function isDuplicate(olid, title, author) {
  if (existingIds.has(olid) || previewIds.has(olid)) {
    return true;
  }

  const pair = makePair(title, author);

  if (
    existingTitleAuthorPairs.has(pair) ||
    previewTitleAuthorPairs.has(pair)
  ) {
    return true;
  }

  // Be cautious when the author is unknown.
  // A matching title is treated as a possible duplicate.
  if (author === "unknown" || !author) {
    if (
      existingTitlesWithUnknownAuthors.has(title) ||
      previewTitlesWithUnknownAuthors.has(title)
    ) {
      return true;
    }

    const knownExistingTitle = [...existingTitleAuthorPairs]
      .some(existingPair =>
        existingPair.startsWith(`${title}|||`)
      );

    const knownPreviewTitle = [...previewTitleAuthorPairs]
      .some(previewPair =>
        previewPair.startsWith(`${title}|||`)
      );

    if (knownExistingTitle || knownPreviewTitle) {
      return true;
    }
  }

  // Avoid uncertain matches against existing records
  // whose author is unknown.
  if (existingTitlesWithUnknownAuthors.has(title)) {
    return true;
  }

  if (previewTitlesWithUnknownAuthors.has(title)) {
    return true;
  }

  return false;
}

/* ---------- PREVIEW SUBJECT ---------- */

async function previewSubject(subject) {
  const url =
    `https://openlibrary.org/subjects/${encodeURIComponent(subject)}.json?limit=${BOOKS_PER_SUBJECT}`;

  console.log(`\nChecking subject: ${subject}`);

  let wouldAdd = 0;
  let skipped = 0;

  try {
    const data = await httpGetJson(url);
    const works = data.works || [];

    for (const work of works) {
      if (!work.title || !work.key) {
        skipped++;
        continue;
      }

      if (!work.key.startsWith("/works/")) {
        skipped++;
        continue;
      }

      const olid = normalizeText(
        work.key.replace("/works/", "")
      );

      if (!olid) {
        skipped++;
        continue;
      }

      const authors = (work.authors || [])
        .map(author => author.name)
        .filter(Boolean)
        .join(", ") || "Unknown";

      const title = normalizeText(work.title);
      const author = normalizeText(authors);

      if (isDuplicate(olid, title, author)) {
        skipped++;
        continue;
      }

      // Record candidate in memory only.
      previewIds.add(olid);

      if (author === "unknown" || !author) {
        previewTitlesWithUnknownAuthors.add(title);
      } else {
        previewTitleAuthorPairs.add(
          makePair(title, author)
        );
      }

      previewBooks.push({
        title: work.title,
        author: authors,
        olid,
        subject
      });

      wouldAdd++;
    }

    console.log(`  Books found: ${works.length}`);
    console.log(`  Potential new books: ${wouldAdd}`);
    console.log(`  Existing/invalid/possible duplicates: ${skipped}`);

  } catch (error) {
    console.log(`  Preview failed: ${error.message}`);
  }

  return { wouldAdd, skipped };
}

/* ---------- MAIN PREVIEW ---------- */

async function main() {
  console.log("\n======================================");
  console.log(" TUK LIBRARY — READ-ONLY PREVIEW");
  console.log("======================================");

  const before = db.prepare(
    "SELECT COUNT(*) AS n FROM items"
  ).get().n;

  console.log(`Current catalogue records: ${before}`);
  console.log("Database mode: READ ONLY");
  console.log("Database changes: DISABLED");

  let totalWouldAdd = 0;
  let totalSkipped = 0;

  try {
    for (let i = 0; i < subjects.length; i++) {
      const result = await previewSubject(subjects[i]);

      totalWouldAdd += result.wouldAdd;
      totalSkipped += result.skipped;

      if (i < subjects.length - 1) {
        await sleep(DELAY_BETWEEN_SUBJECTS);
      }
    }

    console.log("\n======================================");
    console.log(" PREVIEW RESULTS");
    console.log("======================================");

    console.log(`Existing catalogue records: ${before}`);
    console.log(`Potential new books: ${totalWouldAdd}`);
    console.log(`Skipped records: ${totalSkipped}`);

    console.log("\nBOOKS THAT WOULD BE ADDED:");
    console.log("--------------------------------------");

    if (previewBooks.length === 0) {
      console.log("No new books found.");
    } else {
      previewBooks
        .slice(0, MAX_PREVIEW_TITLES)
        .forEach((book, index) => {
          console.log(`\n${index + 1}. ${book.title}`);
          console.log(`   Author: ${book.author}`);
          console.log(`   Open Library ID: ${book.olid}`);
          console.log(`   Subject: ${book.subject}`);
        });
    }

    if (previewBooks.length > MAX_PREVIEW_TITLES) {
      console.log(
        `\n...and ${previewBooks.length - MAX_PREVIEW_TITLES} more potential books.`
      );
    }

    const after = db.prepare(
      "SELECT COUNT(*) AS n FROM items"
    ).get().n;

    console.log("\n======================================");
    console.log(" PREVIEW COMPLETE");
    console.log("======================================");

    console.log(`Records before: ${before}`);
    console.log(`Records after: ${after}`);
    console.log(`Actual database increase: ${after - before}`);

    if (before === after) {
      console.log("CONFIRMED: No catalogue records were changed.");
    } else {
      console.log("WARNING: Catalogue count changed unexpectedly.");
    }

    console.log("======================================");

  } finally {
    db.close();
  }
}

main().catch(error => {
  console.error("\nPREVIEW ERROR:", error.message);

  if (db.open) {
    db.close();
  }

  process.exitCode = 1;
});
