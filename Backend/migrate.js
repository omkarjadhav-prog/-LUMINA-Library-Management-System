// ==========================================
// LUMINA - SQLITE TO NEON POSTGRESQL
// SAFE DATA MIGRATION
// ==========================================

const Database = require("better-sqlite3");
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, "../.env")
});

// PostgreSQL connection and table initialization
const db = require("./database");

// Old SQLite database - READ ONLY
const sqlite = new Database(
    path.join(__dirname, "../library.db"),
    { readonly: true }
);

async function migrate() {
    let client;

    try {
        // Wait until PostgreSQL tables are ready
        await db.ready;

        client = await db.connect();

        console.log("Reading old SQLite database...");

        const books = sqlite.prepare("SELECT * FROM books").all();
        const members = sqlite.prepare("SELECT * FROM members").all();
        const admins = sqlite.prepare("SELECT * FROM admins").all();
        const copies = sqlite.prepare("SELECT * FROM book_copies").all();
        const issues = sqlite.prepare("SELECT * FROM issued_books").all();

        console.log("SQLite records:", {
            books: books.length,
            members: members.length,
            admins: admins.length,
            copies: copies.length,
            issues: issues.length
        });

        await client.query("BEGIN");

        // Protect existing Neon data
        const check = await client.query(`
            SELECT
                (SELECT COUNT(*) FROM books) AS books,
                (SELECT COUNT(*) FROM members) AS members,
                (SELECT COUNT(*) FROM admins) AS admins,
                (SELECT COUNT(*) FROM book_copies) AS copies,
                (SELECT COUNT(*) FROM issued_books) AS issues
        `);

        const counts = Object.values(check.rows[0]);

        if (counts.some(count => Number(count) > 0)) {
            throw new Error(
                "Neon database is not empty. Migration stopped to protect data."
            );
        }

        // ======================================
        // MIGRATE BOOKS
        // ======================================

        for (const b of books) {
            await client.query(
                `INSERT INTO books
                (id, title, author, isbn, available, total_copies)
                VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    b.id,
                    b.title,
                    b.author,
                    b.isbn,
                    b.available,
                    b.total_copies
                ]
            );
        }

        // ======================================
        // MIGRATE MEMBERS
        // ======================================

        for (const m of members) {
            await client.query(
                `INSERT INTO members
                (id, name, phone, urn)
                VALUES ($1, $2, $3, $4)`,
                [m.id, m.name, m.phone, m.urn]
            );
        }

        // ======================================
        // MIGRATE ADMINS
        // ======================================

        for (const a of admins) {
            await client.query(
                `INSERT INTO admins
                (id, name, email, password_hash, created_at)
                VALUES ($1, $2, $3, $4, $5)`,
                [
                    a.id,
                    a.name,
                    a.email,
                    a.password_hash,
                    a.created_at
                ]
            );
        }

        // ======================================
        // MIGRATE BOOK COPIES
        // ======================================

        for (const c of copies) {
            await client.query(
                `INSERT INTO book_copies
                (id, book_id, status)
                VALUES ($1, $2, $3)`,
                [c.id, c.book_id, c.status]
            );
        }

        // ======================================
        // MIGRATE ISSUE HISTORY
        // ======================================

        for (const i of issues) {
            await client.query(
                `INSERT INTO issued_books
                (id, book_id, member_id, issue_date, return_date, copy_id)
                VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    i.id,
                    i.book_id,
                    i.member_id,
                    i.issue_date,
                    i.return_date,
                    i.copy_id
                ]
            );
        }

        // ======================================
        // RESET AUTO-INCREMENT SEQUENCES
        // ======================================

        const tables = [
            "books",
            "members",
            "admins",
            "book_copies",
            "issued_books"
        ];

        for (const table of tables) {
            await client.query(`
                SELECT setval(
                    pg_get_serial_sequence('${table}', 'id'),
                    COALESCE((SELECT MAX(id) FROM ${table}), 1),
                    EXISTS(SELECT 1 FROM ${table})
                )
            `);
        }

        // ======================================
        // VERIFY MIGRATED RECORDS
        // ======================================

        const verify = await client.query(`
            SELECT
                (SELECT COUNT(*) FROM books) AS books,
                (SELECT COUNT(*) FROM members) AS members,
                (SELECT COUNT(*) FROM admins) AS admins,
                (SELECT COUNT(*) FROM book_copies) AS copies,
                (SELECT COUNT(*) FROM issued_books) AS issues
        `);

        const expected = {
            books: books.length,
            members: members.length,
            admins: admins.length,
            copies: copies.length,
            issues: issues.length
        };

        const actual = verify.rows[0];

        for (const key of Object.keys(expected)) {
            if (Number(actual[key]) !== expected[key]) {
                throw new Error(`Verification failed for ${key}`);
            }
        }

        await client.query("COMMIT");

        console.log("\n================================");
        console.log("MIGRATION SUCCESSFUL!");
        console.log("================================");
        console.log("Neon PostgreSQL records:", actual);

        const statuses = await db.query(`
            SELECT status, COUNT(*)::INTEGER AS count
            FROM book_copies
            GROUP BY status
        `);

        console.log("Copy status verification:", statuses.rows);

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK");
        }

        console.error("\nMIGRATION FAILED:", error.message);
        process.exitCode = 1;

    } finally {
        if (client) client.release();

        sqlite.close();
        await db.end();
    }
}

migrate();