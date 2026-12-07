/* Shared API helper used by the plain JavaScript pages. */
window.CampusConnect = window.CampusConnect || {};

window.CampusConnect.fetchJSON = async function fetchJSON(url, options = {}) {
    const response = await fetch(url, options);

    if (!response.ok) {
        const error = new Error(`Request failed (${response.status})`);
        error.status = response.status;

        try {
            const body = await response.json();
            error.message = body.detail || body.message || error.message;
        } catch {
            /* The status-based message is enough when the response is not JSON. */
        }

        throw error;
    }

    return response.status === 204 ? null : response.json();
};

/* Shared student and staff behaviour. */
document.addEventListener("DOMContentLoaded", () => {
    const page = document.body.dataset.page;
    const ticketKey = "campusConnectTickets";

    function loadTickets() {
        try {
            return JSON.parse(localStorage.getItem(ticketKey)) || [];
        } catch {
            return [];
        }
    }

    function saveTickets(tickets) {
        localStorage.setItem(ticketKey, JSON.stringify(tickets));
    }

    function node(tag, className, text) {
        const item = document.createElement(tag);
        if (className) item.className = className;
        if (text !== undefined) item.textContent = String(text);
        return item;
    }

    function statusClass(status) {
        return `status-${String(status).toLowerCase().replaceAll(" ", "-")}`;
    }

    function ticketHeader(ticket) {
        const top = node("div", "ticket-top");
        top.append(
            node("h3", "", ticket.subject),
            node("span", `status-badge ${statusClass(ticket.status)}`, ticket.status)
        );
        return top;
    }

    function emptyTickets(message) {
        return node("div", "empty-tickets", message);
    }

    function renderStudentTickets() {
        const list = document.getElementById("student-ticket-list");
        if (!list) return;
        const tickets = loadTickets();
        if (!tickets.length) {
            list.replaceChildren(emptyTickets("You have not submitted any tickets yet."));
            return;
        }

        list.replaceChildren(...tickets.map((ticket) => {
            const card = node("article", "ticket-card card");
            card.append(ticketHeader(ticket), node("p", "", ticket.details));
            if (ticket.reply) {
                const reply = node("p", "ticket-reply");
                reply.append(node("strong", "", "Staff reply: "), document.createTextNode(ticket.reply));
                card.append(reply);
            }
            card.append(node("p", "ticket-meta", `Ticket #${ticket.id} · ${ticket.createdAt}`));
            return card;
        }));
    }

    function initializeStudentPage() {
        document.querySelectorAll("[data-student-panel]").forEach((button) => {
            button.addEventListener("click", () => {
                document.querySelectorAll("[data-student-panel]").forEach((item) => item.classList.remove("active"));
                document.querySelectorAll(".student-panel").forEach((panel) => panel.classList.add("hidden"));
                button.classList.add("active");
                document.getElementById(button.dataset.studentPanel).classList.remove("hidden");
                renderStudentTickets();
            });
        });

        document.getElementById("chat-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const input = document.getElementById("chat-input");
            const question = input.value.trim();
            if (!question) return;
            const button = event.target.querySelector("button");
            const messages = document.getElementById("chat-messages");
            messages.append(node("p", "chat-message student", question));
            input.value = "";
            input.disabled = true;
            button.disabled = true;
            button.textContent = "Thinking…";
            const pending = node("p", "chat-message assistant", "Checking the university information…");
            messages.append(pending);

            try {
                const response = await window.CampusConnect.fetchJSON("/api/chat", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ question })
                });
                const confidence = Math.round(Number(response.confidence || 0) * 100);
                pending.textContent = `${response.answer} Confidence: ${confidence}%.`;
            } catch (error) {
                pending.textContent = error.status === 503
                    ? "The AI service is unavailable right now. Please try again or create a ticket."
                    : "Your question could not be sent. Please try again.";
            } finally {
                input.disabled = false;
                button.disabled = false;
                button.textContent = "Send";
                input.focus();
                messages.scrollTop = messages.scrollHeight;
            }
        });

        document.getElementById("ticket-form").addEventListener("submit", (event) => {
            event.preventDefault();
            const subject = document.getElementById("ticket-subject");
            const details = document.getElementById("ticket-details");
            const tickets = loadTickets();
            tickets.unshift({
                id: Date.now(),
                subject: subject.value.trim(),
                details: details.value.trim(),
                status: "Open",
                reply: "",
                createdAt: new Date().toLocaleString()
            });
            saveTickets(tickets);
            event.target.reset();
            renderStudentTickets();
        });

        renderStudentTickets();
    }

    function renderStaffTickets() {
        const list = document.getElementById("staff-ticket-list");
        const tickets = loadTickets();
        if (!tickets.length) {
            list.replaceChildren(emptyTickets("There are no student tickets to review."));
            return;
        }

        list.replaceChildren(...tickets.map((ticket) => {
            const card = node("article", "ticket-card card");
            const controls = node("div", "staff-controls");
            const statusLabel = node("label", "field", "Status");
            const status = document.createElement("select");
            ["Open", "In Progress", "Resolved"].forEach((value) => {
                const option = node("option", "", value);
                option.value = value;
                option.selected = ticket.status === value;
                status.append(option);
            });
            statusLabel.append(status);

            const replyLabel = node("label", "field", "Reply");
            const reply = document.createElement("textarea");
            reply.rows = 2;
            reply.placeholder = "Write a reply to the student";
            reply.value = ticket.reply || "";
            replyLabel.append(reply);

            const save = node("button", "primary-button", "Save");
            save.type = "button";
            save.addEventListener("click", () => {
                const current = loadTickets();
                const changed = current.find((item) => item.id === ticket.id);
                if (!changed) return;
                changed.status = status.value;
                changed.reply = reply.value.trim();
                saveTickets(current);
                renderStaffTickets();
            });

            controls.append(statusLabel, replyLabel, save);
            card.append(
                ticketHeader(ticket),
                node("p", "", ticket.details),
                node("p", "ticket-meta", `Ticket #${ticket.id} · ${ticket.createdAt}`),
                controls
            );
            return card;
        }));
    }

    function initializeStaffPage() {
        const login = document.getElementById("staff-login");
        const dashboard = document.getElementById("staff-dashboard");
        document.getElementById("passcode-form").addEventListener("submit", (event) => {
            event.preventDefault();
            const passcode = document.getElementById("staff-passcode");
            const error = document.getElementById("passcode-error");
            if (passcode.value === "1234") {
                login.classList.add("hidden");
                dashboard.classList.remove("hidden");
                error.textContent = "";
                passcode.value = "";
                renderStaffTickets();
            } else {
                error.textContent = "Incorrect passcode. Please try again.";
                passcode.select();
            }
        });

        document.getElementById("lock-dashboard").addEventListener("click", () => {
            dashboard.classList.add("hidden");
            login.classList.remove("hidden");
        });
    }

    if (page === "student") initializeStudentPage();
    if (page === "staff") initializeStaffPage();
});
