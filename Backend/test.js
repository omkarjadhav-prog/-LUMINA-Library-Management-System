const db = require("better-sqlite3")(":memory:");

db.exec(`
    CREATE TABLE IF NOT EXISTS test (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT
    )
`);

console.log("BACKTICK TEST SUCCESSFUL!");