const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./database");

const router = express.Router();

// COOKIE SETTINGS
const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 8 * 60 * 60 * 1000
};

// ADMIN REGISTRATION
router.post("/register", async (req, res) => {

    try {

        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must contain at least 8 characters"
            });
        }

        const adminCount = db.prepare(
            "SELECT COUNT(*) AS count FROM admins"
        ).get().count;

        if (adminCount > 0) {
            return res.status(403).json({
                message: "Admin registration is already closed"
            });
        }

        const existingAdmin = db.prepare(
            "SELECT id FROM admins WHERE email = ?"
        ).get(email.toLowerCase());

        if (existingAdmin) {
            return res.status(409).json({
                message: "Email already registered"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        db.prepare(`
            INSERT INTO admins (name, email, password_hash)
            VALUES (?, ?, ?)
        `).run(name.trim(), email.trim().toLowerCase(), passwordHash);

        res.status(201).json({
            message: "Admin registered successfully! Please login."
        });

    } catch (error) {

        console.error("Registration Error:", error);

        res.status(500).json({
            message: "Registration failed"
        });
    }
});

// ADMIN LOGIN
router.post("/login", async (req, res) => {

    try {

        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        const admin = db.prepare(
            "SELECT * FROM admins WHERE email = ?"
        ).get(email.trim().toLowerCase());

        if (!admin) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const passwordMatch = await bcrypt.compare(
            password,
            admin.password_hash
        );

        if (!passwordMatch) {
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

        res.cookie("lumina_token", token, cookieOptions);

        res.json({
            message: "Login successful!",
            admin: {
                id: admin.id,
                name: admin.name,
                email: admin.email
            }
        });

    } catch (error) {

        console.error("Login Error:", error);

        res.status(500).json({
            message: "Login failed"
        });
    }
});

// CHECK LOGIN STATUS
router.get("/me", (req, res) => {

    try {

        const token = req.cookies.lumina_token;

        if (!token) {
            return res.status(401).json({
                message: "Not logged in"
            });
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const admin = db.prepare(
            "SELECT id, name, email FROM admins WHERE id = ?"
        ).get(decoded.id);

        if (!admin) {
            return res.status(401).json({
                message: "Admin not found"
            });
        }

        res.json({ admin });

    } catch (error) {

        res.status(401).json({
            message: "Session expired. Please login again."
        });
    }
});

// ADMIN LOGOUT
router.post("/logout", (req, res) => {

    res.clearCookie("lumina_token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict"
    });

    res.json({
        message: "Logged out successfully"
    });
});

module.exports = router;