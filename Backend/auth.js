// ==========================================
// LUMINA - AUTHENTICATION
// PostgreSQL Version
// ==========================================

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./database");

const router = express.Router();

const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 8 * 60 * 60 * 1000
};

// ==========================================
// ADMIN REGISTRATION
// ==========================================

router.post("/register", async (req, res) => {
    try {
        await db.ready;

        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters"
            });
        }

        const adminCount = await db.query(
            "SELECT COUNT(*) FROM admins"
        );

        if (Number(adminCount.rows[0].count) > 0) {
            return res.status(403).json({
                message: "Admin registration is disabled"
            });
        }

        const existingAdmin = await db.query(
            "SELECT id FROM admins WHERE email = $1",
            [email]
        );

        if (existingAdmin.rows.length > 0) {
            return res.status(409).json({
                message: "Email already registered"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await db.query(
            `INSERT INTO admins (name, email, password_hash)
             VALUES ($1, $2, $3)`,
            [name, email, passwordHash]
        );

        res.status(201).json({
            message: "Admin registered successfully"
        });

    } catch (error) {
        console.error("Registration Error:", error.message);

        res.status(500).json({
            message: "Registration failed"
        });
    }
});

// ==========================================
// ADMIN LOGIN
// ==========================================

router.post("/login", async (req, res) => {
    try {
        await db.ready;

        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        const result = await db.query(
            "SELECT * FROM admins WHERE email = $1",
            [email]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const admin = result.rows[0];

        const isMatch = await bcrypt.compare(
            password,
            admin.password_hash
        );

        if (!isMatch) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const token = jwt.sign(
            {
                id: admin.id,
                email: admin.email
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "8h"
            }
        );

        res.cookie("token", token, cookieOptions);

        res.json({
            message: "Login successful",
            admin: {
                id: admin.id,
                name: admin.name,
                email: admin.email
            }
        });

    } catch (error) {
        console.error("Login Error:", error.message);

        res.status(500).json({
            message: "Login failed"
        });
    }
});

// ==========================================
// CHECK ADMIN SESSION
// ==========================================

router.get("/me", async (req, res) => {
    try {
        await db.ready;

        const token = req.cookies.token;

        if (!token) {
            return res.status(401).json({
                message: "Not authenticated"
            });
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const result = await db.query(
            "SELECT id, name, email FROM admins WHERE id = $1",
            [decoded.id]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: "Admin not found"
            });
        }

        res.json({
            authenticated: true,
            admin: result.rows[0]
        });

    } catch (error) {
        res.status(401).json({
            message: "Invalid or expired session"
        });
    }
});

// ==========================================
// ADMIN LOGOUT
// ==========================================

router.post("/logout", (req, res) => {
    res.clearCookie("token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict"
    });

    res.json({
        message: "Logout successful"
    });
});

module.exports = router;