// ==========================================
// LUMINA - POSTGRESQL DATABASE
// ==========================================

const { Pool } = require("pg");
require("dotenv").config();

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL missing in .env file");
}

const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// ==========================================
// DATABASE INITIALIZATION
// ==========================================

async function initializeDatabase() {

    await db.query(`
        CREATE TABLE IF NOT EXISTS books (
            id SERIAL PRIMARY KEY,
            title TEXT NOT NULL,
            author TEXT NOT NULL,
            isbn TEXT UNIQUE NOT NULL,
            available INTEGER DEFAULT 1,
            total_copies INTEGER NOT NULL DEFAULT 1
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS members (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            phone TEXT NOT NULL,
            urn TEXT
        )
    `);

    await db.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_members_urn
        ON members(urn)
        WHERE urn IS NOT NULL AND urn != ''
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS admins (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS book_copies (
            id SERIAL PRIMARY KEY,
            book_id INTEGER NOT NULL REFERENCES books(id),
            status TEXT NOT NULL DEFAULT 'Available'
            CHECK(status IN ('Available', 'Issued'))
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS issued_books (
            id SERIAL PRIMARY KEY,
            book_id INTEGER NOT NULL REFERENCES books(id),
            member_id INTEGER NOT NULL REFERENCES members(id),
            issue_date TEXT NOT NULL,
            return_date TEXT,
            copy_id INTEGER REFERENCES book_copies(id)
        )
    `);

    console.log("LUMINA PostgreSQL Database Connected!");
}

db.ready = initializeDatabase();

module.exports = db;