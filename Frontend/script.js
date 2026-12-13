// ==========================================
// LUMINA - SMART LIBRARY SYSTEM
// URN + MULTI-COPY MANAGEMENT
// BOOK SEARCH ISSUE SYSTEM
// ==========================================

const API = "/api";

let issueHistoryData = [];
let booksData = [];
let membersData = [];

let selectedIssueBookId = null;
let verifiedIssueURN = null;
let verifiedIssueStudent = null;


// ==========================================
// AUTHENTICATION
// ==========================================

async function checkAdminSession() {
    try {
        const response = await fetch("/api/auth/me", {
            method: "GET",
            credentials: "same-origin"
        });

        if (!response.ok) {
            window.location.href = "login.html";
            return false;
        }

        const data = await response.json();

        const adminName =
            data.admin?.username ||
            data.username ||
            data.admin?.name ||
            "Administrator";

        document.getElementById("adminName").textContent = adminName;

        document.getElementById("welcomeAdmin").textContent =
            `Welcome, ${adminName}!`;

        return true;

    } catch (error) {
        console.error("Session Error:", error);
        window.location.href = "login.html";
        return false;
    }
}


async function logoutAdmin() {
    try {
        await fetch("/api/auth/logout", {
            method: "POST",
            credentials: "same-origin"
        });
    } catch (error) {
        console.error(error);
    }

    window.location.href = "login.html";
}


// ==========================================
// API HELPER
// ==========================================

async function apiRequest(endpoint, options = {}) {

    const response = await fetch(`${API}${endpoint}`, {
        credentials: "same-origin",
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    if (response.status === 401) {
        window.location.href = "login.html";
        throw new Error("Session expired. Please login again.");
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.message ||
            data.error ||
            "Something went wrong."
        );
    }

    return data;
}


// ==========================================
// COMMON HELPERS
// ==========================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, character => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}


function formatDate(date) {

    if (!date) return "—";

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) {
        return escapeHTML(date);
    }

    return parsedDate.toLocaleDateString("en-IN");
}


function getList(data, key) {

    if (Array.isArray(data)) return data;

    if (Array.isArray(data[key])) return data[key];

    return [];
}


function getBookTitle(item) {

    return item.title ||
        item.book_title ||
        item.bookName ||
        item.book_name ||
        "—";
}


function getBookAuthor(item) {

    return item.author ||
        item.book_author ||
        item.bookAuthor ||
        "—";
}


function getStudentName(item) {

    return item.member_name ||
        item.memberName ||
        item.student_name ||
        item.name ||
        "—";
}


function getStudentURN(item) {

    return item.member_urn ||
        item.memberUrn ||
        item.urn ||
        item.student_urn ||
        "—";
}


function getPhone(item) {

    return item.phone ||
        item.member_phone ||
        item.phone_number ||
        "—";
}


// Supports both PostgreSQL camelCase and snake_case fields
function getCopyId(item) {
    return item.copyId ?? item.copy_id ?? null;
}


function getBookId(item) {
    return item.bookId ?? item.book_id ?? null;
}


function getIssueDate(item) {
    return item.issueDate ?? item.issue_date ?? null;
}


function getReturnDate(item) {
    return item.returnDate ?? item.return_date ?? null;
}


function getAvailableCopies(book) {

    return Number(
        book.availableCopies ??
        book.available ??
        0
    );
}


function showMessage(message) {
    alert(message);
}


// ==========================================
// PAGE NAVIGATION
// ==========================================

function showPage(page, element = null) {

    document.querySelectorAll(".page").forEach(section => {
        section.classList.add("hidden");
    });

    const selectedPage = document.getElementById(page);

    if (selectedPage) {
        selectedPage.classList.remove("hidden");
    }

    document.querySelectorAll(".navigation li").forEach(item => {
        item.classList.remove("active");
    });

    if (element) {
        element.classList.add("active");
    } else {

        const pages = [
            "dashboard",
            "books",
            "members",
            "issue",
            "return",
            "history"
        ];

        const index = pages.indexOf(page);

        if (index >= 0) {
            document.querySelectorAll(".navigation li")[index]
                ?.classList.add("active");
        }
    }

    const titles = {
        dashboard: "Dashboard",
        books: "Books Management",
        members: "Student Management",
        issue: "Issue Books",
        return: "Return Books",
        history: "Issue History"
    };

    document.getElementById("pageTitle").textContent =
        titles[page] || "Dashboard";

    if (page === "books") loadBooks();

    if (page === "members") loadMembers();

    if (page === "issue") loadBooks();

    if (page === "history") displayIssueHistory();

    if (page === "dashboard") updateDashboard();
}


// ==========================================
// BOOK QUANTITY
// ==========================================

function changeQuantity(amount) {

    const input = document.getElementById("bookQuantity");

    let quantity = parseInt(input.value) || 1;

    quantity += amount;

    if (quantity < 1) quantity = 1;

    if (quantity > 1000) quantity = 1000;

    input.value = quantity;
}


// ==========================================
// LOAD BOOKS
// ==========================================

async function loadBooks() {

    try {

        const data = await apiRequest("/books");

        booksData = getList(data, "books");

        displayBooks();

        if (document.getElementById("issueBookSearch")) {
            searchIssueBooks();
        }

    } catch (error) {
        console.error("Load Books:", error);
    }
}


// ==========================================
// ADD BOOK
// ==========================================

async function addBook() {

    const title = document.getElementById("bookTitle").value.trim();

    const author = document.getElementById("bookAuthor").value.trim();

    const isbn = document.getElementById("bookISBN").value.trim();

    const quantity = parseInt(
        document.getElementById("bookQuantity").value
    );

    if (!title || !author || !isbn) {
        return showMessage("Please fill all book details.");
    }

    if (!quantity || quantity < 1) {
        return showMessage("Please enter a valid quantity.");
    }

    try {

        const result = await apiRequest("/books", {
            method: "POST",

            body: JSON.stringify({
                title,
                author,
                isbn,
                quantity
            })
        });

        showMessage(result.message || "Book added successfully!");

        document.getElementById("bookTitle").value = "";

        document.getElementById("bookAuthor").value = "";

        document.getElementById("bookISBN").value = "";

        document.getElementById("bookQuantity").value = 1;

        await loadBooks();

        await updateDashboard();

    } catch (error) {
        showMessage(error.message);
    }
}


// ==========================================
// DISPLAY BOOKS
// ==========================================

function displayBooks() {

    const tbody = document.getElementById("bookList");

    if (!tbody) return;

    const search = document.getElementById("searchBook")
        ?.value.toLowerCase().trim() || "";

    const filteredBooks = booksData.filter(book => {

        return (
            String(book.title || "").toLowerCase().includes(search) ||
            String(book.author || "").toLowerCase().includes(search) ||
            String(book.isbn || "").toLowerCase().includes(search) ||
            String(book.id || "").includes(search)
        );
    });

    if (filteredBooks.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="8">No books found.</td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = filteredBooks.map(book => {

        const total = Number(book.totalCopies ?? book.quantity ?? 0);

        const available = getAvailableCopies(book);

        const issued = Number(
            book.issuedCopies ?? (total - available)
        );

        return `
            <tr>
                <td>${escapeHTML(book.id)}</td>

                <td>${escapeHTML(book.title)}</td>

                <td>${escapeHTML(book.author)}</td>

                <td>${escapeHTML(book.isbn)}</td>

                <td>${total}</td>

                <td>${available}</td>

                <td>${issued}</td>

                <td>
                    <button onclick="deleteBook(${Number(book.id)})">
                        Delete
                    </button>
                </td>
            </tr>
        `;

    }).join("");
}


// ==========================================
// DELETE BOOK
// ==========================================

async function deleteBook(id) {

    if (!confirm("Are you sure you want to delete this book?")) {
        return;
    }

    try {

        const result = await apiRequest(`/books/${id}`, {
            method: "DELETE"
        });

        showMessage(result.message || "Book deleted successfully.");

        await loadBooks();

        await updateDashboard();

    } catch (error) {
        showMessage(error.message);
    }
}


// ==========================================
// LOAD STUDENTS
// ==========================================

async function loadMembers() {

    try {

        const data = await apiRequest("/members");

        membersData = getList(data, "members");

        displayMembers();

    } catch (error) {
        console.error("Load Students:", error);
    }
}


// ==========================================
// REGISTER STUDENT
// ==========================================

async function addMember() {

    const name = document.getElementById("memberName").value.trim();

    const urn = document.getElementById("memberURN").value.trim();

    const phone = document.getElementById("memberPhone").value.trim();

    if (!name || !urn || !phone) {
        return showMessage("Please fill all student details.");
    }

    try {

        const result = await apiRequest("/members", {
            method: "POST",

            body: JSON.stringify({
                name,
                phone,
                urn
            })
        });

        showMessage(result.message || "Student registered successfully!");

        document.getElementById("memberName").value = "";

        document.getElementById("memberURN").value = "";

        document.getElementById("memberPhone").value = "";

        await loadMembers();

        await updateDashboard();

    } catch (error) {
        showMessage(error.message);
    }
}


// ==========================================
// DISPLAY STUDENTS
// ==========================================

function displayMembers() {

    const tbody = document.getElementById("memberList");

    if (!tbody) return;

    const search = document.getElementById("searchMember")
        ?.value.toLowerCase().trim() || "";

    const filtered = membersData.filter(member => {

        return (
            String(member.name || "").toLowerCase().includes(search) ||
            String(member.urn || "").toLowerCase().includes(search) ||
            String(member.phone || "").toLowerCase().includes(search) ||
            String(member.id || "").includes(search)
        );
    });

    if (filtered.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="5">No students found.</td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = filtered.map(member => `

        <tr>
            <td>${escapeHTML(member.id)}</td>

            <td>${escapeHTML(member.name)}</td>

            <td>${escapeHTML(member.urn || "Not Assigned")}</td>

            <td>${escapeHTML(member.phone)}</td>

            <td>${Number(member.issuedBooks || 0)}</td>
        </tr>

    `).join("");
}


function searchMembers() {
    displayMembers();
}


// ==========================================
// SEARCH STUDENT BY URN
// ==========================================

async function searchStudentByURN() {

    const urn = document.getElementById("studentSearchURN")
        .value.trim();

    if (!urn) {
        return showMessage("Please enter student URN.");
    }

    try {

        const data = await apiRequest(
            `/members/urn/${encodeURIComponent(urn)}`
        );

        const member = data.member;

        const issuedBooks = data.issuedBooks || [];

        const history = data.history || [];

        if (!member) {
            throw new Error("Student not found.");
        }

        document.getElementById("studentSearchResult").style.display = "block";

        document.getElementById("studentProfileName").textContent =
            member.name || "—";

        document.getElementById("studentProfileURN").textContent =
            member.urn || urn;

        document.getElementById("studentProfilePhone").textContent =
            member.phone || "—";

        document.getElementById("studentIssuedCount").textContent =
            data.totalIssued ?? issuedBooks.length;

        const issuedBody = document.getElementById("studentIssuedBooks");

        if (issuedBooks.length === 0) {

            issuedBody.innerHTML = `
                <tr>
                    <td colspan="5">No active books issued.</td>
                </tr>
            `;

        } else {

            issuedBody.innerHTML = issuedBooks.map(book => `

                <tr>
                    <td>${escapeHTML(getBookId(book) ?? "—")}</td>

                    <td>${escapeHTML(getCopyId(book) ?? "—")}</td>

                    <td>${escapeHTML(getBookTitle(book))}</td>

                    <td>${escapeHTML(getBookAuthor(book))}</td>

                    <td>${formatDate(getIssueDate(book))}</td>
                </tr>

            `).join("");
        }

        const historyBody = document.getElementById("studentHistoryList");

        if (history.length === 0) {

            historyBody.innerHTML = `
                <tr>
                    <td colspan="5">No transaction history found.</td>
                </tr>
            `;

        } else {

            historyBody.innerHTML = history.map(item => `

                <tr>
                    <td>${escapeHTML(getBookTitle(item))}</td>

                    <td>${escapeHTML(getCopyId(item) ?? "—")}</td>

                    <td>${formatDate(getIssueDate(item))}</td>

                    <td>${formatDate(getReturnDate(item))}</td>

                    <td>${escapeHTML(item.status)}</td>
                </tr>

            `).join("");
        }

    } catch (error) {

        document.getElementById("studentSearchResult").style.display = "none";

        showMessage(error.message);
    }
}


// ==========================================
// NEW ISSUE SYSTEM - STUDENT SEARCH
// ==========================================

async function searchStudentForIssue() {

    const urn = document.getElementById("issueURN")
        .value.trim();

    if (!urn) {
        return showMessage("Please enter student URN.");
    }

    try {

        const data = await apiRequest(
            `/members/urn/${encodeURIComponent(urn)}`
        );

        const member = data.member;

        if (!member) {
            throw new Error("Student not found.");
        }

        verifiedIssueURN = urn;

        verifiedIssueStudent = member;

        selectedIssueBookId = null;

        document.getElementById("issueStudentResult").style.display = "block";

        document.getElementById("issueStudentName").textContent =
            member.name || "—";

        document.getElementById("issueStudentURN").textContent =
            member.urn || urn;

        document.getElementById("issueStudentPhone").textContent =
            member.phone || "—";

        document.getElementById("issueStudentCount").textContent =
            data.totalIssued ?? 0;

        document.getElementById("selectedIssueBook").style.display = "none";

        document.getElementById("issueSelectionMessage").textContent =
            "Student verified successfully. Now search and select a book.";

        document.getElementById("confirmIssueBtn").disabled = true;

        showMessage(`Student verified successfully!\nName: ${member.name}`);

    } catch (error) {

        verifiedIssueURN = null;

        verifiedIssueStudent = null;

        selectedIssueBookId = null;

        document.getElementById("issueStudentResult").style.display = "none";

        document.getElementById("confirmIssueBtn").disabled = true;

        showMessage(error.message);
    }
}


// ==========================================
// NEW ISSUE SYSTEM - BOOK SEARCH
// ==========================================

function searchIssueBooks() {

    const tbody = document.getElementById("issueBookResults");

    if (!tbody) return;

    const search = document.getElementById("issueBookSearch")
        .value.toLowerCase().trim();

    if (!search) {

        tbody.innerHTML = `
            <tr>
                <td colspan="6">
                    Enter a book title, author or ISBN to search.
                </td>
            </tr>
        `;

        return;
    }

    const filteredBooks = booksData.filter(book => {

        return (
            String(book.title || "").toLowerCase().includes(search) ||
            String(book.author || "").toLowerCase().includes(search) ||
            String(book.isbn || "").toLowerCase().includes(search)
        );
    });

    if (filteredBooks.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="6">No matching books found.</td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = filteredBooks.map(book => {

        const available = getAvailableCopies(book);

        const total = Number(
            book.totalCopies ?? book.quantity ?? 0
        );

        const disabled = available <= 0;

        return `

            <tr>

                <td>${escapeHTML(getBookTitle(book))}</td>

                <td>${escapeHTML(getBookAuthor(book))}</td>

                <td>${escapeHTML(book.isbn)}</td>

                <td>${total}</td>

                <td>${available}</td>

                <td>

                    <button
                        onclick="selectIssueBook(${Number(book.id)})"
                        ${disabled ? "disabled" : ""}>

                        ${disabled ? "Unavailable" : "Select"}

                    </button>

                </td>

            </tr>

        `;

    }).join("");
}


// ==========================================
// SELECT BOOK
// ==========================================

function selectIssueBook(bookId) {

    const book = booksData.find(
        item => Number(item.id) === Number(bookId)
    );

    if (!book) {
        return showMessage("Book not found.");
    }

    const available = getAvailableCopies(book);

    if (available <= 0) {
        return showMessage("This book is currently unavailable.");
    }

    selectedIssueBookId = Number(book.id);

    document.getElementById("selectedIssueBook").style.display = "block";

    document.getElementById("selectedIssueBookTitle").textContent =
        getBookTitle(book);

    document.getElementById("selectedIssueBookAuthor").textContent =
        getBookAuthor(book);

    document.getElementById("selectedIssueBookISBN").textContent =
        book.isbn || "—";

    document.getElementById("selectedIssueBookAvailable").textContent =
        available;

    document.getElementById("issueSelectionMessage").textContent =
        verifiedIssueStudent
            ? `Selected for ${verifiedIssueStudent.name}. Ready to issue.`
            : "Book selected. Please verify the student first.";

    document.getElementById("confirmIssueBtn").disabled =
        !verifiedIssueURN ||
        verifiedIssueURN !== document.getElementById("issueURN").value.trim();

    showMessage(`Selected Book: ${getBookTitle(book)}`);
}


// ==========================================
// ISSUE BOOK - FINAL CONFIRMATION
// ==========================================

async function issueBook() {

    const urn = document.getElementById("issueURN")
        .value.trim();

    if (!urn) {
        return showMessage("Please enter student URN.");
    }

    if (!verifiedIssueURN || verifiedIssueURN !== urn) {
        return showMessage("Please verify the student using Find Student first.");
    }

    if (!selectedIssueBookId) {
        return showMessage("Please search and select a book first.");
    }

    const selectedBook = booksData.find(
        book => Number(book.id) === Number(selectedIssueBookId)
    );

    if (!selectedBook || getAvailableCopies(selectedBook) <= 0) {
        return showMessage("This book is no longer available. Please refresh book search.");
    }

    try {

        const result = await apiRequest("/issue", {

            method: "POST",

            body: JSON.stringify({
                bookId: selectedIssueBookId,
                urn
            })

        });

        showMessage(
            result.message ||
            `Book issued successfully!\nStudent: ${result.studentName || verifiedIssueStudent?.name || ""}\nCopy ID: ${result.copyId || ""}`
        );

        document.getElementById("issueURN").value = "";

        document.getElementById("issueBookSearch").value = "";

        document.getElementById("issueStudentResult").style.display = "none";

        document.getElementById("selectedIssueBook").style.display = "none";

        document.getElementById("issueSelectionMessage").textContent =
            "First find a student and then select a book.";

        document.getElementById("confirmIssueBtn").disabled = true;

        document.getElementById("issueBookResults").innerHTML = `
            <tr>
                <td colspan="6">Search for a book to see available books.</td>
            </tr>
        `;

        selectedIssueBookId = null;

        verifiedIssueURN = null;

        verifiedIssueStudent = null;

        await loadBooks();

        await loadMembers();

        await updateDashboard();

        await displayIssueHistory();

    } catch (error) {

        showMessage(error.message);

        await loadBooks();
    }
}


// ==========================================
// FIND STUDENT FOR RETURN
// ==========================================

async function searchStudentForReturn() {

    const urn = document.getElementById("returnURN")
        .value.trim();

    if (!urn) {
        return showMessage("Please enter student URN.");
    }

    try {

        const data = await apiRequest(
            `/members/urn/${encodeURIComponent(urn)}`
        );

        const member = data.member;

        const issuedBooks = data.issuedBooks || [];

        if (!member) {
            throw new Error("Student not found.");
        }

        document.getElementById("returnStudentResult").style.display = "block";

        document.getElementById("returnStudentName").textContent =
            member.name || "—";

        document.getElementById("returnStudentURN").textContent =
            member.urn || urn;

        document.getElementById("returnStudentCount").textContent =
            data.totalIssued ?? issuedBooks.length;

        const tbody = document.getElementById("returnIssuedBooks");

        if (issuedBooks.length === 0) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="5">This student has no active issued books.</td>
                </tr>
            `;

            return;
        }

        tbody.innerHTML = issuedBooks.map(book => {

            const copyId = getCopyId(book);
            const bookId = getBookId(book);

            return `

                <tr>

                    <td>${escapeHTML(getBookTitle(book))}</td>

                    <td>${escapeHTML(getBookAuthor(book))}</td>

                    <td>${escapeHTML(copyId ?? "—")}</td>

                    <td>${formatDate(getIssueDate(book))}</td>

                    <td>
                        <button
                            onclick="returnSpecificCopy(${Number(copyId)}, ${Number(bookId)})"
                            ${copyId == null || bookId == null ? "disabled" : ""}>
                            Return
                        </button>
                    </td>

                </tr>

            `;

        }).join("");

    } catch (error) {

        document.getElementById("returnStudentResult").style.display = "none";

        showMessage(error.message);
    }
}


// ==========================================
// RETURN SPECIFIC COPY
// ==========================================

async function returnSpecificCopy(copyId, bookId) {

    const urn = document.getElementById("returnURN")
        .value.trim();

    if (!urn) {
        return showMessage("Student URN is missing.");
    }

    if (!Number.isInteger(Number(copyId)) || !Number.isInteger(Number(bookId))) {
        return showMessage("Invalid Copy ID or Book ID.");
    }

    if (!confirm(`Confirm return of Copy ID ${copyId}?`)) {
        return;
    }

    try {

        const result = await apiRequest("/return", {

            method: "POST",

            body: JSON.stringify({
                urn,
                copyId: Number(copyId),
                bookId: Number(bookId)
            })

        });

        showMessage(result.message || "Book returned successfully!");

        await searchStudentForReturn();

        await loadBooks();

        await loadMembers();

        await updateDashboard();

        await displayIssueHistory();

    } catch (error) {

        showMessage(error.message);
    }
}


async function returnBook() {
    return searchStudentForReturn();
}


// ==========================================
// ISSUE HISTORY
// ==========================================

async function displayIssueHistory() {

    const tbody = document.getElementById("historyList");

    if (!tbody) return;

    try {

        const data = await apiRequest("/issues");

        issueHistoryData = getList(data, "issues");

        const search = document.getElementById("searchHistory")
            ?.value.toLowerCase().trim() || "";

        const filtered = issueHistoryData.filter(item => {

            return (
                String(getBookTitle(item)).toLowerCase().includes(search) ||
                String(getBookAuthor(item)).toLowerCase().includes(search) ||
                String(getStudentName(item)).toLowerCase().includes(search) ||
                String(getStudentURN(item)).toLowerCase().includes(search) ||
                String(getPhone(item)).toLowerCase().includes(search) ||
                String(getCopyId(item) ?? "").includes(search) ||
                String(item.status || "").toLowerCase().includes(search)
            );

        });

        const total = issueHistoryData.length;

        const issued = issueHistoryData.filter(item =>
            String(item.status).toLowerCase() === "issued"
        ).length;

        const returned = issueHistoryData.filter(item =>
            String(item.status).toLowerCase() === "returned"
        ).length;

        document.getElementById("historyTotal").textContent = total;

        document.getElementById("historyIssued").textContent = issued;

        document.getElementById("historyReturned").textContent = returned;

        if (filtered.length === 0) {

            tbody.innerHTML = `
                <tr>
                    <td colspan="10">No transaction records found.</td>
                </tr>
            `;

            return;
        }

        tbody.innerHTML = filtered.map(item => `

            <tr>

                <td>${escapeHTML(item.id)}</td>

                <td>${escapeHTML(getCopyId(item) ?? "—")}</td>

                <td>${escapeHTML(getBookTitle(item))}</td>

                <td>${escapeHTML(getBookAuthor(item))}</td>

                <td>${escapeHTML(getStudentName(item))}</td>

                <td>${escapeHTML(getStudentURN(item))}</td>

                <td>${escapeHTML(getPhone(item))}</td>

                <td>${formatDate(getIssueDate(item))}</td>

                <td>${formatDate(getReturnDate(item))}</td>

                <td>${escapeHTML(item.status)}</td>

            </tr>

        `).join("");

    } catch (error) {

        console.error("History Error:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="10">Unable to load history.</td>
            </tr>
        `;
    }
}


// ==========================================
// DASHBOARD
// ==========================================

async function updateDashboard() {

    try {

        const data = await apiRequest("/dashboard");

        document.getElementById("totalBooks").textContent =
            data.totalBooks ?? 0;

        document.getElementById("totalMembers").textContent =
            data.totalMembers ?? 0;

        document.getElementById("totalIssued").textContent =
            data.totalIssued ?? 0;

        document.getElementById("availableBooks").textContent =
            data.availableBooks ?? 0;

    } catch (error) {

        console.error("Dashboard Error:", error);
    }
}


// ==========================================
// INITIALIZE APPLICATION
// ==========================================

async function initializeApp() {

    const authenticated = await checkAdminSession();

    if (!authenticated) return;

    console.log("LUMINA URN Multi-Copy System Initialized!");

    await loadBooks();

    await loadMembers();

    await updateDashboard();

    await displayIssueHistory();
}


// ==========================================
// START APPLICATION
// ==========================================

document.addEventListener("DOMContentLoaded", initializeApp);