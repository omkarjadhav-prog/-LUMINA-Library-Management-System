// ==========================================
// LUMINA - SMART LIBRARY SYSTEM
// Multi-Copy + URN Database Management
// Render Persistent Database Support
// ==========================================

const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

// ==========================================
// DATABASE PATH
// ==========================================

const DB_PATH = process.env.DB_PATH ||
    path.join(__dirname, "../library.db");

// Ensure database directory exists
const DB_DIRECTORY = path.dirname(DB_PATH);

if (!fs.existsSync(DB_DIRECTORY)) {
    fs.mkdirSync(DB_DIRECTORY, { recursive: true });
}

const db = new Database(DB_PATH);

db.pragma("foreign_keys = ON");

// ==========================================
// DATABASE INITIALIZATION
// ==========================================

const initializeDatabase = db.transaction(() => {

    // BOOKS TABLE
    db.prepare(
        "CREATE TABLE IF NOT EXISTS books (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "title TEXT NOT NULL, " +
        "author TEXT NOT NULL, " +
        "isbn TEXT UNIQUE NOT NULL, " +
        "available INTEGER DEFAULT 1)"
    ).run();

    // MEMBERS TABLE
    db.prepare(
        "CREATE TABLE IF NOT EXISTS members (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "name TEXT NOT NULL, " +
        "phone TEXT NOT NULL)"
    ).run();

    // ADD URN COLUMN
    const memberColumns = db.prepare(
        "PRAGMA table_info(members)"
    ).all();

    if (!memberColumns.some(col => col.name === "urn")) {
        db.prepare(
            "ALTER TABLE members ADD COLUMN urn TEXT"
        ).run();
    }

    // UNIQUE URN INDEX
    db.prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_members_urn " +
        "ON members(urn) " +
        "WHERE urn IS NOT NULL AND urn != ''"
    ).run();

    // ADMINS TABLE
    db.prepare(
        "CREATE TABLE IF NOT EXISTS admins (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "name TEXT NOT NULL, " +
        "email TEXT UNIQUE NOT NULL, " +
        "password_hash TEXT NOT NULL, " +
        "created_at TEXT DEFAULT CURRENT_TIMESTAMP)"
    ).run();

    // ISSUED BOOKS TABLE
    db.prepare(
        "CREATE TABLE IF NOT EXISTS issued_books (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "book_id INTEGER NOT NULL, " +
        "member_id INTEGER NOT NULL, " +
        "issue_date TEXT NOT NULL, " +
        "return_date TEXT, " +
        "FOREIGN KEY (book_id) REFERENCES books(id), " +
        "FOREIGN KEY (member_id) REFERENCES members(id))"
    ).run();

    // ADD TOTAL COPIES COLUMN
    const bookColumns = db.prepare(
        "PRAGMA table_info(books)"
    ).all();

    if (!bookColumns.some(col => col.name === "total_copies")) {
        db.prepare(
            "ALTER TABLE books " +
            "ADD COLUMN total_copies INTEGER NOT NULL DEFAULT 1"
        ).run();
    }

    // BOOK COPIES TABLE
    db.prepare(
        "CREATE TABLE IF NOT EXISTS book_copies (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
        "book_id INTEGER NOT NULL, " +
        "status TEXT NOT NULL DEFAULT 'Available' " +
        "CHECK(status IN ('Available', 'Issued')), " +
        "FOREIGN KEY (book_id) REFERENCES books(id))"
    ).run();

    // ADD COPY ID COLUMN
    const issueColumns = db.prepare(
        "PRAGMA table_info(issued_books)"
    ).all();

    if (!issueColumns.some(col => col.name === "copy_id")) {
        db.prepare(
            "ALTER TABLE issued_books " +
            "ADD COLUMN copy_id INTEGER REFERENCES book_copies(id)"
        ).run();
    }

    // MIGRATE EXISTING BOOKS
    const existingBooks = db.prepare(
        "SELECT * FROM books"
    ).all();

    const insertCopy = db.prepare(
        "INSERT INTO book_copies (book_id, status) VALUES (?, ?)"
    );

    const getCopies = db.prepare(
        "SELECT id FROM book_copies WHERE book_id = ? ORDER BY id ASC"
    );

    const updateIssueCopy = db.prepare(
        "UPDATE issued_books SET copy_id = ? " +
        "WHERE book_id = ? AND copy_id IS NULL"
    );

    const updateTotalCopies = db.prepare(
        "UPDATE books SET total_copies = " +
        "(SELECT COUNT(*) FROM book_copies WHERE book_id = ?) " +
        "WHERE id = ?"
    );

    const updateAvailability = db.prepare(
        "UPDATE books SET available = CASE " +
        "WHEN EXISTS (SELECT 1 FROM book_copies " +
        "WHERE book_id = ? AND status = 'Available') " +
        "THEN 1 ELSE 0 END WHERE id = ?"
    );

    for (const book of existingBooks) {

        const copies = getCopies.all(book.id);

        if (copies.length === 0) {
            const status = book.available === 0
                ? "Issued"
                : "Available";

            insertCopy.run(book.id, status);
        }

        const updatedCopies = getCopies.all(book.id);

        if (updatedCopies.length > 0) {
            updateIssueCopy.run(
                updatedCopies[0].id,
                book.id
            );
        }

        updateTotalCopies.run(book.id, book.id);
        updateAvailability.run(book.id, book.id);
    }

});

// ==========================================
// RUN INITIALIZATION
// ==========================================

initializeDatabase();

console.log("================================");
console.log("LUMINA Database Connected!");
console.log("Database Location:", DB_PATH);
console.log("Multi-Copy System Initialized!");
console.log("URN System Initialized!");
console.log("================================");

module.exports = db;