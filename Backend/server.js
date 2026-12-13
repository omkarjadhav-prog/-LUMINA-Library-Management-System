// ==========================================
// LUMINA - SMART LIBRARY SYSTEM
// PostgreSQL Backend
// Secure Multi-Copy + URN System
// ==========================================

const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");

require("dotenv").config({
    path: path.join(__dirname, "../.env")
});

const db = require("./database");
const authRoutes = require("./auth");

const app = express();

const PORT = process.env.PORT || 3000;
const FRONTEND_PATH = path.join(__dirname, "../Frontend");

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(express.json());
app.use(cookieParser());

app.use("/api/auth", authRoutes);

// ==========================================
// AUTHENTICATION
// ==========================================

async function getAuthenticatedAdmin(req) {
    try {
        const token = req.cookies.token;

        if (!token) return null;

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const result = await db.query(
            "SELECT id, name, email FROM admins WHERE id = $1",
            [decoded.id]
        );

        return result.rows[0] || null;

    } catch {
        return null;
    }
}

async function authenticateAdminPage(req, res, next) {
    await db.ready;

    const admin = await getAuthenticatedAdmin(req);

    if (!admin) {
        return res.redirect("/login.html");
    }

    req.admin = admin;
    next();
}

async function authenticateAdmin(req, res, next) {
    await db.ready;

    const admin = await getAuthenticatedAdmin(req);

    if (!admin) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    req.admin = admin;
    next();
}

// ==========================================
// FRONTEND
// ==========================================

app.get("/", authenticateAdminPage, (req, res) => {
    res.sendFile(path.join(FRONTEND_PATH, "index.html"));
});

app.get("/index.html", authenticateAdminPage, (req, res) => {
    res.sendFile(path.join(FRONTEND_PATH, "index.html"));
});

app.use(express.static(FRONTEND_PATH));

app.use("/api", authenticateAdmin);

// ==========================================
// BOOKS - GET ALL
// ==========================================

app.get("/api/books", async (req, res) => {
    try {
        const result = await db.query(`
            SELECT
                books.id,
                books.title,
                books.author,
                books.isbn,
                books.total_copies AS "totalCopies",
                COUNT(*) FILTER (
                    WHERE book_copies.status = 'Available'
                )::INTEGER AS "availableCopies",
                COUNT(*) FILTER (
                    WHERE book_copies.status = 'Issued'
                )::INTEGER AS "issuedCopies",
                CASE
                    WHEN COUNT(*) FILTER (
                        WHERE book_copies.status = 'Available'
                    ) > 0 THEN 1
                    ELSE 0
                END AS available
            FROM books
            LEFT JOIN book_copies
                ON books.id = book_copies.book_id
            GROUP BY books.id
            ORDER BY books.id DESC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Unable to fetch books" });
    }
});

// ==========================================
// ADD BOOK / MULTIPLE COPIES
// ==========================================

app.post("/api/books", async (req, res) => {
    const { title, author, isbn } = req.body;
    const quantity = Number(req.body.quantity || 1);

    if (!title || !author || !isbn) {
        return res.status(400).json({
            message: "All book details are required"
        });
    }

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        return res.status(400).json({
            message: "Quantity must be between 1 and 1000"
        });
    }

    const client = await db.connect();

    try {
        await client.query("BEGIN");

        const existing = await client.query(
            "SELECT * FROM books WHERE isbn = $1 FOR UPDATE",
            [isbn.trim()]
        );

        let bookId;

        if (existing.rows.length > 0) {
            const book = existing.rows[0];

            if (
                book.title.toLowerCase() !== title.trim().toLowerCase() ||
                book.author.toLowerCase() !== author.trim().toLowerCase()
            ) {
                throw new Error("ISBN already belongs to another book");
            }

            bookId = book.id;

        } else {
            const result = await client.query(
                `INSERT INTO books
                 (title, author, isbn, total_copies, available)
                 VALUES ($1, $2, $3, 0, 1)
                 RETURNING id`,
                [title.trim(), author.trim(), isbn.trim()]
            );

            bookId = result.rows[0].id;
        }

        for (let i = 0; i < quantity; i++) {
            await client.query(
                `INSERT INTO book_copies (book_id, status)
                 VALUES ($1, 'Available')`,
                [bookId]
            );
        }

        await client.query(
            `UPDATE books
             SET total_copies = (
                 SELECT COUNT(*) FROM book_copies WHERE book_id = $1
             ),
             available = 1
             WHERE id = $1`,
            [bookId]
        );

        await client.query("COMMIT");

        res.status(201).json({
            message: quantity + " book copies added successfully",
            id: bookId,
            quantity
        });

    } catch (error) {
        await client.query("ROLLBACK");

        res.status(400).json({
            message: error.message === "ISBN already belongs to another book"
                ? error.message
                : "Unable to add book. Please check ISBN."
        });

    } finally {
        client.release();
    }
});

// ==========================================
// DELETE BOOK
// ==========================================

app.delete("/api/books/:id", async (req, res) => {
    const bookId = Number(req.params.id);

    if (!Number.isInteger(bookId) || bookId <= 0) {
        return res.status(400).json({ message: "Invalid Book ID" });
    }

    const client = await db.connect();

    try {
        await client.query("BEGIN");

        const book = await client.query(
            "SELECT * FROM books WHERE id = $1 FOR UPDATE",
            [bookId]
        );

        if (book.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Book not found" });
        }

        const history = await client.query(
            "SELECT COUNT(*) FROM issued_books WHERE book_id = $1",
            [bookId]
        );

        if (Number(history.rows[0].count) > 0) {
            await client.query("ROLLBACK");
            return res.status(400).json({
                message: "Cannot delete book while issue records exist"
            });
        }

        await client.query(
            "DELETE FROM book_copies WHERE book_id = $1",
            [bookId]
        );

        await client.query(
            "DELETE FROM books WHERE id = $1",
            [bookId]
        );

        await client.query("COMMIT");

        res.json({ message: "Book deleted successfully" });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error);
        res.status(500).json({ message: "Unable to delete book" });

    } finally {
        client.release();
    }
});

// ==========================================
// MEMBERS - GET ALL
// ==========================================

app.get("/api/members", async (req, res) => {
    try {
        const result = await db.query(`
            SELECT
                members.id,
                members.name,
                members.phone,
                members.urn,
                (
                    SELECT COUNT(*)
                    FROM issued_books
                    WHERE issued_books.member_id = members.id
                    AND issued_books.return_date IS NULL
                )::INTEGER AS "issuedBooks"
            FROM members
            ORDER BY members.id DESC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Unable to fetch members" });
    }
});

// ==========================================
// REGISTER MEMBER WITH URN
// ==========================================

app.post("/api/members", async (req, res) => {
    const name = String(req.body.name || "").trim();
    const phone = String(req.body.phone || "").trim();
    const urn = String(req.body.urn || "").trim();

    if (!name || !phone || !urn) {
        return res.status(400).json({
            message: "Name, Phone and URN are required"
        });
    }

    try {
        const result = await db.query(
            `INSERT INTO members (name, phone, urn)
             VALUES ($1, $2, $3)
             ON CONFLICT (urn) WHERE urn IS NOT NULL AND urn != ''
             DO NOTHING
             RETURNING id`,
            [name, phone, urn]
        );

        if (result.rows.length === 0) {
            return res.status(409).json({
                message: "This URN is already registered"
            });
        }

        res.status(201).json({
            message: "Student registered successfully",
            id: result.rows[0].id,
            urn
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Unable to register student"
        });
    }
});

// ==========================================
// SEARCH STUDENT BY URN
// ==========================================

app.get("/api/members/urn/:urn", async (req, res) => {
    try {
        const urn = String(req.params.urn || "").trim();

        const memberResult = await db.query(
            "SELECT id, name, phone, urn FROM members WHERE urn = $1",
            [urn]
        );

        if (memberResult.rows.length === 0) {
            return res.status(404).json({
                message: "Student not found. Please check URN."
            });
        }

        const member = memberResult.rows[0];

        const issuedResult = await db.query(`
            SELECT
                issued_books.id AS "issueId",
                issued_books.copy_id AS "copyId",
                books.id AS "bookId",
                books.title,
                books.author,
                books.isbn,
                issued_books.issue_date AS "issueDate"
            FROM issued_books
            JOIN books ON books.id = issued_books.book_id
            WHERE issued_books.member_id = $1
            AND issued_books.return_date IS NULL
            ORDER BY issued_books.id DESC
        `, [member.id]);

        const historyResult = await db.query(`
            SELECT
                issued_books.id AS "issueId",
                issued_books.copy_id AS "copyId",
                books.title,
                books.author,
                issued_books.issue_date AS "issueDate",
                issued_books.return_date AS "returnDate",
                CASE
                    WHEN issued_books.return_date IS NULL
                    THEN 'Issued'
                    ELSE 'Returned'
                END AS status
            FROM issued_books
            JOIN books ON books.id = issued_books.book_id
            WHERE issued_books.member_id = $1
            ORDER BY issued_books.id DESC
        `, [member.id]);

        res.json({
            member,
            totalIssued: issuedResult.rows.length,
            issuedBooks: issuedResult.rows,
            history: historyResult.rows
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Unable to search student" });
    }
});

// ==========================================
// ISSUE BOOK - URN + MULTI COPY
// ==========================================

app.post("/api/issue", async (req, res) => {
    const bookId = Number(req.body.bookId);
    const urn = String(req.body.urn || "").trim();

    const memberId = req.body.memberId
        ? Number(req.body.memberId)
        : null;

    if (!Number.isInteger(bookId) || bookId <= 0) {
        return res.status(400).json({
            message: "Valid Book ID is required"
        });
    }

    const client = await db.connect();

    try {
        await client.query("BEGIN");

        let memberResult;

        if (urn) {
            memberResult = await client.query(
                "SELECT * FROM members WHERE urn = $1",
                [urn]
            );
        } else if (memberId) {
            memberResult = await client.query(
                "SELECT * FROM members WHERE id = $1",
                [memberId]
            );
        } else {
            await client.query("ROLLBACK");
            return res.status(400).json({
                message: "Student URN or Member ID is required"
            });
        }

        if (memberResult.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({
                message: "Student not found. Please check URN."
            });
        }

        const member = memberResult.rows[0];

        const bookResult = await client.query(
            "SELECT * FROM books WHERE id = $1",
            [bookId]
        );

        if (bookResult.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Book not found" });
        }

        const copyResult = await client.query(
            `SELECT id FROM book_copies
             WHERE book_id = $1 AND status = 'Available'
             ORDER BY id ASC
             LIMIT 1 FOR UPDATE`,
            [bookId]
        );

        if (copyResult.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(400).json({
                message: "No available copies of this book"
            });
        }

        const copyId = copyResult.rows[0].id;

        await client.query(
            "UPDATE book_copies SET status = 'Issued' WHERE id = $1",
            [copyId]
        );

        await client.query(
            `INSERT INTO issued_books
             (book_id, member_id, issue_date, copy_id)
             VALUES ($1, $2, $3, $4)`,
            [bookId, member.id, new Date().toISOString(), copyId]
        );

        const remaining = await client.query(
            `SELECT COUNT(*) FROM book_copies
             WHERE book_id = $1 AND status = 'Available'`,
            [bookId]
        );

        await client.query(
            "UPDATE books SET available = $1 WHERE id = $2",
            [Number(remaining.rows[0].count) > 0 ? 1 : 0, bookId]
        );

        const activeCount = await client.query(
            `SELECT COUNT(*) FROM issued_books
             WHERE member_id = $1 AND return_date IS NULL`,
            [member.id]
        );

        await client.query("COMMIT");

        res.json({
            message: "Book issued successfully",
            copyId,
            studentName: member.name,
            urn: member.urn,
            totalIssued: Number(activeCount.rows[0].count)
        });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error);
        res.status(500).json({ message: "Unable to issue book" });

    } finally {
        client.release();
    }
});

// ==========================================
// RETURN BOOK - URN + COPY ID
// ==========================================

app.post("/api/return", async (req, res) => {
    const urn = String(req.body.urn || "").trim();

    const bookId = req.body.bookId
        ? Number(req.body.bookId)
        : null;

    const copyId = req.body.copyId
        ? Number(req.body.copyId)
        : null;

    const client = await db.connect();

    try {
        await client.query("BEGIN");

        let member = null;

        if (urn) {
            const result = await client.query(
                "SELECT * FROM members WHERE urn = $1",
                [urn]
            );

            if (result.rows.length === 0) {
                await client.query("ROLLBACK");
                return res.status(404).json({
                    message: "Student not found"
                });
            }

            member = result.rows[0];
        }

        if (
            !urn &&
            (!Number.isInteger(bookId) || bookId <= 0)
        ) {
            await client.query("ROLLBACK");
            return res.status(400).json({
                message: "URN or valid Book ID is required"
            });
        }

        let issueResult;

        if (member && copyId) {
            issueResult = await client.query(
                `SELECT * FROM issued_books
                 WHERE member_id = $1 AND copy_id = $2
                 AND return_date IS NULL
                 LIMIT 1 FOR UPDATE`,
                [member.id, copyId]
            );

        } else if (member && bookId) {
            issueResult = await client.query(
                `SELECT * FROM issued_books
                 WHERE member_id = $1 AND book_id = $2
                 AND return_date IS NULL
                 ORDER BY id ASC LIMIT 1 FOR UPDATE`,
                [member.id, bookId]
            );

        } else if (member) {
            issueResult = await client.query(
                `SELECT * FROM issued_books
                 WHERE member_id = $1 AND return_date IS NULL
                 ORDER BY id ASC FOR UPDATE`,
                [member.id]
            );

            if (issueResult.rows.length > 1) {
                await client.query("ROLLBACK");
                return res.status(400).json({
                    message: "Multiple books issued. Please provide Copy ID or Book ID."
                });
            }

        } else if (copyId) {
            issueResult = await client.query(
                `SELECT * FROM issued_books
                 WHERE book_id = $1 AND copy_id = $2
                 AND return_date IS NULL
                 LIMIT 1 FOR UPDATE`,
                [bookId, copyId]
            );

        } else {
            issueResult = await client.query(
                `SELECT * FROM issued_books
                 WHERE book_id = $1 AND return_date IS NULL
                 ORDER BY id ASC LIMIT 1 FOR UPDATE`,
                [bookId]
            );
        }

        const issue = issueResult.rows[0];

        if (!issue) {
            await client.query("ROLLBACK");
            return res.status(404).json({
                message: "No active issue found for this student/book"
            });
        }

        await client.query(
            "UPDATE issued_books SET return_date = $1 WHERE id = $2",
            [new Date().toISOString(), issue.id]
        );

        if (issue.copy_id) {
            await client.query(
                "UPDATE book_copies SET status = 'Available' WHERE id = $1",
                [issue.copy_id]
            );
        }

        const availableCount = await client.query(
            `SELECT COUNT(*) FROM book_copies
             WHERE book_id = $1 AND status = 'Available'`,
            [issue.book_id]
        );

        await client.query(
            "UPDATE books SET available = $1 WHERE id = $2",
            [Number(availableCount.rows[0].count) > 0 ? 1 : 0, issue.book_id]
        );

        let remaining = null;

        if (member) {
            const result = await client.query(
                `SELECT COUNT(*) FROM issued_books
                 WHERE member_id = $1 AND return_date IS NULL`,
                [member.id]
            );

            remaining = Number(result.rows[0].count);
        }

        await client.query("COMMIT");

        res.json({
            message: "Book returned successfully",
            copyId: issue.copy_id,
            urn: member ? member.urn : null,
            totalIssued: remaining
        });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error);
        res.status(500).json({ message: "Unable to return book" });

    } finally {
        client.release();
    }
});

// ==========================================
// ISSUE HISTORY
// ==========================================

app.get("/api/issues", async (req, res) => {
    try {
        const result = await db.query(`
            SELECT
                issued_books.id,
                issued_books.copy_id,
                books.id AS book_id,
                books.title AS book_title,
                books.author AS book_author,
                books.isbn,
                members.id AS member_id,
                members.name AS member_name,
                members.phone AS member_phone,
                members.urn AS member_urn,
                issued_books.issue_date,
                issued_books.return_date,
                CASE
                    WHEN issued_books.return_date IS NULL
                    THEN 'Issued'
                    ELSE 'Returned'
                END AS status
            FROM issued_books
            JOIN books ON issued_books.book_id = books.id
            JOIN members ON issued_books.member_id = members.id
            ORDER BY issued_books.id DESC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Unable to fetch history" });
    }
});

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

app.get("/api/dashboard", async (req, res) => {
    try {
        const result = await db.query(`
            SELECT
                (SELECT COUNT(*) FROM book_copies)::INTEGER AS "totalBooks",
                (SELECT COUNT(*) FROM members)::INTEGER AS "totalMembers",
                (SELECT COUNT(*) FROM book_copies
                 WHERE status = 'Issued')::INTEGER AS "totalIssued",
                (SELECT COUNT(*) FROM book_copies
                 WHERE status = 'Available')::INTEGER AS "availableBooks"
        `);

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Unable to fetch dashboard" });
    }
});

// ==========================================
// START SERVER AFTER DATABASE INITIALIZATION
// ==========================================

db.ready.then(() => {
    const server = app.listen(PORT, "0.0.0.0", () => {
        console.log("================================");
        console.log("LUMINA PostgreSQL Connected!");
        console.log("URN-Based Student System Ready!");
        console.log("Multi-Copy System Ready!");
        console.log("LUMINA Server running on port " + PORT);
        console.log("================================");
    });

    server.on("error", (error) => {
        console.error("SERVER ERROR:", error);
    });

}).catch((error) => {
    console.error("DATABASE INITIALIZATION FAILED:", error.message);
    process.exit(1);
});