// ==========================================
// LUMINA - SMART LIBRARY SYSTEM
// Secure Multi-Copy + URN Backend
// Render Deployment Ready
// ==========================================

const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");

// LOAD ENVIRONMENT VARIABLES
require("dotenv").config({
    path: path.join(__dirname, "../.env")
});

const db = require("./database");
const authRoutes = require("./auth");

const app = express();

// RENDER DYNAMIC PORT SUPPORT
const PORT = process.env.PORT || 3000;

const FRONTEND_PATH = path.join(__dirname, "../Frontend");

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(express.json());
app.use(cookieParser());

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

// ==========================================
// VERIFY ADMIN SESSION
// ==========================================

function getAuthenticatedAdmin(req) {

    try {

        const token = req.cookies.lumina_token;

        if (!token) return null;

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        return db.prepare(
            "SELECT id, name, email FROM admins WHERE id = ?"
        ).get(decoded.id) || null;

    } catch (error) {

        return null;

    }

}

// ==========================================
// PROTECT FRONTEND
// ==========================================

function authenticateAdminPage(req, res, next) {

    const admin = getAuthenticatedAdmin(req);

    if (!admin) {
        return res.redirect("/login.html");
    }

    req.admin = admin;
    next();

}

app.get("/", authenticateAdminPage, (req, res) => {
    res.sendFile(path.join(FRONTEND_PATH, "index.html"));
});

app.get("/index.html", authenticateAdminPage, (req, res) => {
    res.sendFile(path.join(FRONTEND_PATH, "index.html"));
});

app.use(express.static(FRONTEND_PATH));

// ==========================================
// ADMIN API AUTHENTICATION
// ==========================================

function authenticateAdmin(req, res, next) {

    const admin = getAuthenticatedAdmin(req);

    if (!admin) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    req.admin = admin;
    next();

}

app.use("/api", authenticateAdmin);

// ==========================================
// BOOKS - GET ALL
// ==========================================

app.get("/api/books", (req, res) => {

    const books = db.prepare(
        "SELECT books.id, books.title, books.author, books.isbn, " +
        "books.total_copies AS totalCopies, " +
        "COUNT(CASE WHEN book_copies.status = 'Available' THEN 1 END) AS availableCopies, " +
        "COUNT(CASE WHEN book_copies.status = 'Issued' THEN 1 END) AS issuedCopies, " +
        "CASE WHEN COUNT(CASE WHEN book_copies.status = 'Available' THEN 1 END) > 0 " +
        "THEN 1 ELSE 0 END AS available " +
        "FROM books LEFT JOIN book_copies ON books.id = book_copies.book_id " +
        "GROUP BY books.id ORDER BY books.id DESC"
    ).all();

    res.json(books);

});

// ==========================================
// ADD BOOK / MULTIPLE COPIES
// ==========================================

app.post("/api/books", (req, res) => {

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

    try {

        const addBook = db.transaction(() => {

            const existingBook = db.prepare(
                "SELECT * FROM books WHERE isbn = ?"
            ).get(isbn.trim());

            let bookId;

            if (existingBook) {

                if (
                    existingBook.title.toLowerCase() !== title.trim().toLowerCase() ||
                    existingBook.author.toLowerCase() !== author.trim().toLowerCase()
                ) {
                    throw new Error("ISBN already belongs to another book");
                }

                bookId = existingBook.id;

            } else {

                const result = db.prepare(
                    "INSERT INTO books (title, author, isbn, total_copies, available) " +
                    "VALUES (?, ?, ?, 0, 1)"
                ).run(
                    title.trim(),
                    author.trim(),
                    isbn.trim()
                );

                bookId = result.lastInsertRowid;

            }

            const insertCopy = db.prepare(
                "INSERT INTO book_copies (book_id, status) VALUES (?, 'Available')"
            );

            for (let i = 0; i < quantity; i++) {
                insertCopy.run(bookId);
            }

            db.prepare(
                "UPDATE books SET total_copies = " +
                "(SELECT COUNT(*) FROM book_copies WHERE book_id = ?), " +
                "available = 1 WHERE id = ?"
            ).run(bookId, bookId);

            return bookId;

        });

        const bookId = addBook();

        res.status(201).json({
            message: quantity + " book copies added successfully",
            id: bookId,
            quantity
        });

    } catch (error) {

        res.status(400).json({
            message: error.message === "ISBN already belongs to another book"
                ? error.message
                : "Unable to add book. Please check ISBN."
        });

    }

});

// ==========================================
// DELETE BOOK
// ==========================================

app.delete("/api/books/:id", (req, res) => {

    const bookId = Number(req.params.id);

    const book = db.prepare(
        "SELECT * FROM books WHERE id = ?"
    ).get(bookId);

    if (!book) {
        return res.status(404).json({
            message: "Book not found"
        });
    }

    const activeIssues = db.prepare(
        "SELECT COUNT(*) AS count FROM issued_books " +
        "WHERE book_id = ? AND return_date IS NULL"
    ).get(bookId).count;

    const historyCount = db.prepare(
        "SELECT COUNT(*) AS count FROM issued_books WHERE book_id = ?"
    ).get(bookId).count;

    if (activeIssues > 0 || historyCount > 0) {
        return res.status(400).json({
            message: "Cannot delete book while issue records exist"
        });
    }

    const deleteBook = db.transaction(() => {

        db.prepare(
            "DELETE FROM book_copies WHERE book_id = ?"
        ).run(bookId);

        db.prepare(
            "DELETE FROM books WHERE id = ?"
        ).run(bookId);

    });

    deleteBook();

    res.json({
        message: "Book deleted successfully"
    });

});

// ==========================================
// MEMBERS - GET ALL
// ==========================================

app.get("/api/members", (req, res) => {

    const members = db.prepare(
        "SELECT members.id, members.name, members.phone, members.urn, " +
        "(SELECT COUNT(*) FROM issued_books " +
        "WHERE issued_books.member_id = members.id " +
        "AND issued_books.return_date IS NULL) AS issuedBooks " +
        "FROM members ORDER BY members.id DESC"
    ).all();

    res.json(members);

});

// ==========================================
// REGISTER MEMBER WITH URN
// ==========================================

app.post("/api/members", (req, res) => {

    const name = String(req.body.name || "").trim();
    const phone = String(req.body.phone || "").trim();
    const urn = String(req.body.urn || "").trim();

    if (!name || !phone || !urn) {
        return res.status(400).json({
            message: "Name, Phone and URN are required"
        });
    }

    const existingMember = db.prepare(
        "SELECT id FROM members WHERE urn = ?"
    ).get(urn);

    if (existingMember) {
        return res.status(409).json({
            message: "This URN is already registered"
        });
    }

    try {

        const result = db.prepare(
            "INSERT INTO members (name, phone, urn) VALUES (?, ?, ?)"
        ).run(name, phone, urn);

        res.status(201).json({
            message: "Student registered successfully",
            id: result.lastInsertRowid,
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

app.get("/api/members/urn/:urn", (req, res) => {

    const urn = String(req.params.urn || "").trim();

    const member = db.prepare(
        "SELECT id, name, phone, urn FROM members WHERE urn = ?"
    ).get(urn);

    if (!member) {
        return res.status(404).json({
            message: "Student not found. Please check URN."
        });
    }

    const issuedBooks = db.prepare(
        "SELECT issued_books.id AS issueId, " +
        "issued_books.copy_id AS copyId, " +
        "books.id AS bookId, books.title, books.author, books.isbn, " +
        "issued_books.issue_date AS issueDate " +
        "FROM issued_books " +
        "JOIN books ON books.id = issued_books.book_id " +
        "WHERE issued_books.member_id = ? " +
        "AND issued_books.return_date IS NULL " +
        "ORDER BY issued_books.id DESC"
    ).all(member.id);

    const history = db.prepare(
        "SELECT issued_books.id AS issueId, " +
        "issued_books.copy_id AS copyId, " +
        "books.title, books.author, " +
        "issued_books.issue_date AS issueDate, " +
        "issued_books.return_date AS returnDate, " +
        "CASE WHEN issued_books.return_date IS NULL " +
        "THEN 'Issued' ELSE 'Returned' END AS status " +
        "FROM issued_books " +
        "JOIN books ON books.id = issued_books.book_id " +
        "WHERE issued_books.member_id = ? " +
        "ORDER BY issued_books.id DESC"
    ).all(member.id);

    res.json({
        member: member,
        totalIssued: issuedBooks.length,
        issuedBooks: issuedBooks,
        history: history
    });

});

// ==========================================
// ISSUE BOOK - URN + MULTI COPY
// ==========================================

app.post("/api/issue", (req, res) => {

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

    let member;

    if (urn) {

        member = db.prepare(
            "SELECT * FROM members WHERE urn = ?"
        ).get(urn);

    } else if (memberId) {

        member = db.prepare(
            "SELECT * FROM members WHERE id = ?"
        ).get(memberId);

    }

    if (!member) {
        return res.status(404).json({
            message: "Student not found. Please check URN."
        });
    }

    const book = db.prepare(
        "SELECT * FROM books WHERE id = ?"
    ).get(bookId);

    if (!book) {
        return res.status(404).json({
            message: "Book not found"
        });
    }

    try {

        const issueBook = db.transaction(() => {

            const copy = db.prepare(
                "SELECT id FROM book_copies " +
                "WHERE book_id = ? AND status = 'Available' " +
                "ORDER BY id ASC LIMIT 1"
            ).get(bookId);

            if (!copy) {
                throw new Error("NO_COPIES_AVAILABLE");
            }

            db.prepare(
                "UPDATE book_copies SET status = 'Issued' WHERE id = ?"
            ).run(copy.id);

            db.prepare(
                "INSERT INTO issued_books " +
                "(book_id, member_id, issue_date, copy_id) " +
                "VALUES (?, ?, ?, ?)"
            ).run(
                bookId,
                member.id,
                new Date().toISOString(),
                copy.id
            );

            const remaining = db.prepare(
                "SELECT COUNT(*) AS count FROM book_copies " +
                "WHERE book_id = ? AND status = 'Available'"
            ).get(bookId).count;

            db.prepare(
                "UPDATE books SET available = ? WHERE id = ?"
            ).run(remaining > 0 ? 1 : 0, bookId);

            return copy.id;

        });

        const copyId = issueBook();

        const activeCount = db.prepare(
            "SELECT COUNT(*) AS count FROM issued_books " +
            "WHERE member_id = ? AND return_date IS NULL"
        ).get(member.id).count;

        res.json({
            message: "Book issued successfully",
            copyId: copyId,
            studentName: member.name,
            urn: member.urn,
            totalIssued: activeCount
        });

    } catch (error) {

        if (error.message === "NO_COPIES_AVAILABLE") {
            return res.status(400).json({
                message: "No available copies of this book"
            });
        }

        console.error(error);

        res.status(500).json({
            message: "Unable to issue book"
        });

    }

});

// ==========================================
// RETURN BOOK - URN + COPY ID
// ==========================================

app.post("/api/return", (req, res) => {

    const urn = String(req.body.urn || "").trim();

    const bookId = req.body.bookId
        ? Number(req.body.bookId)
        : null;

    const copyId = req.body.copyId
        ? Number(req.body.copyId)
        : null;

    let member = null;

    if (urn) {

        member = db.prepare(
            "SELECT * FROM members WHERE urn = ?"
        ).get(urn);

        if (!member) {
            return res.status(404).json({
                message: "Student not found"
            });
        }

    }

    if (
        !urn &&
        (!Number.isInteger(bookId) || bookId <= 0)
    ) {
        return res.status(400).json({
            message: "URN or valid Book ID is required"
        });
    }

    let issue;

    if (member && copyId) {

        issue = db.prepare(
            "SELECT * FROM issued_books " +
            "WHERE member_id = ? AND copy_id = ? " +
            "AND return_date IS NULL LIMIT 1"
        ).get(member.id, copyId);

    } else if (member && bookId) {

        issue = db.prepare(
            "SELECT * FROM issued_books " +
            "WHERE member_id = ? AND book_id = ? " +
            "AND return_date IS NULL ORDER BY id ASC LIMIT 1"
        ).get(member.id, bookId);

    } else if (member) {

        const activeIssues = db.prepare(
            "SELECT * FROM issued_books " +
            "WHERE member_id = ? AND return_date IS NULL"
        ).all(member.id);

        if (activeIssues.length > 1) {
            return res.status(400).json({
                message: "Multiple books issued. Please provide Copy ID or Book ID."
            });
        }

        issue = activeIssues[0];

    } else if (copyId) {

        issue = db.prepare(
            "SELECT * FROM issued_books " +
            "WHERE book_id = ? AND copy_id = ? " +
            "AND return_date IS NULL LIMIT 1"
        ).get(bookId, copyId);

    } else {

        issue = db.prepare(
            "SELECT * FROM issued_books " +
            "WHERE book_id = ? AND return_date IS NULL " +
            "ORDER BY id ASC LIMIT 1"
        ).get(bookId);

    }

    if (!issue) {
        return res.status(404).json({
            message: "No active issue found for this student/book"
        });
    }

    try {

        const returnBook = db.transaction(() => {

            db.prepare(
                "UPDATE issued_books SET return_date = ? WHERE id = ?"
            ).run(
                new Date().toISOString(),
                issue.id
            );

            if (issue.copy_id) {
                db.prepare(
                    "UPDATE book_copies SET status = 'Available' WHERE id = ?"
                ).run(issue.copy_id);
            }

            const availableCount = db.prepare(
                "SELECT COUNT(*) AS count FROM book_copies " +
                "WHERE book_id = ? AND status = 'Available'"
            ).get(issue.book_id).count;

            db.prepare(
                "UPDATE books SET available = ? WHERE id = ?"
            ).run(
                availableCount > 0 ? 1 : 0,
                issue.book_id
            );

        });

        returnBook();

        const remaining = member
            ? db.prepare(
                "SELECT COUNT(*) AS count FROM issued_books " +
                "WHERE member_id = ? AND return_date IS NULL"
            ).get(member.id).count
            : null;

        res.json({
            message: "Book returned successfully",
            copyId: issue.copy_id,
            urn: member ? member.urn : null,
            totalIssued: remaining
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: "Unable to return book"
        });

    }

});

// ==========================================
// ISSUE HISTORY
// ==========================================

app.get("/api/issues", (req, res) => {

    const history = db.prepare(
        "SELECT issued_books.id, issued_books.copy_id, " +
        "books.id AS book_id, books.title AS book_title, " +
        "books.author AS book_author, books.isbn, " +
        "members.id AS member_id, members.name AS member_name, " +
        "members.phone AS member_phone, members.urn AS member_urn, " +
        "issued_books.issue_date, issued_books.return_date, " +
        "CASE WHEN issued_books.return_date IS NULL " +
        "THEN 'Issued' ELSE 'Returned' END AS status " +
        "FROM issued_books " +
        "JOIN books ON issued_books.book_id = books.id " +
        "JOIN members ON issued_books.member_id = members.id " +
        "ORDER BY issued_books.id DESC"
    ).all();

    res.json(history);

});

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

app.get("/api/dashboard", (req, res) => {

    const totalBooks = db.prepare(
        "SELECT COUNT(*) AS count FROM book_copies"
    ).get().count;

    const totalMembers = db.prepare(
        "SELECT COUNT(*) AS count FROM members"
    ).get().count;

    const totalIssued = db.prepare(
        "SELECT COUNT(*) AS count FROM book_copies WHERE status = 'Issued'"
    ).get().count;

    const availableBooks = db.prepare(
        "SELECT COUNT(*) AS count FROM book_copies WHERE status = 'Available'"
    ).get().count;

    res.json({
        totalBooks,
        totalMembers,
        totalIssued,
        availableBooks
    });

});

// ==========================================
// START SERVER
// ==========================================

const server = app.listen(PORT, "0.0.0.0", () => {

    console.log("================================");
    console.log("LUMINA Database Connected!");
    console.log("URN-Based Student System Ready!");
    console.log("Multi-Copy System Ready!");
    console.log("LUMINA Server running on port " + PORT);
    console.log("================================");

});

server.on("error", (error) => {
    console.error("SERVER ERROR:", error);
});