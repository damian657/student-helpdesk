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
    const evaluationKey = "campusConnectLiveEvaluation";
    const chatHistoryKey = "campusConnectChatHistory";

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

    function loadEvaluationResults() {
        try {
            return JSON.parse(localStorage.getItem(evaluationKey)) || [];
        } catch {
            return [];
        }
    }

    function recordEvaluationResult(result) {
        const results = loadEvaluationResults();
        results.push(result);
        localStorage.setItem(evaluationKey, JSON.stringify(results.slice(-100)));
    }

    function loadChatHistory() {
        try {
            return JSON.parse(localStorage.getItem(chatHistoryKey)) || [];
        } catch {
            return [];
        }
    }

    function saveChatMessage(type, text) {
        const history = loadChatHistory();
        history.push({ type, text, recorded_at: new Date().toISOString() });
        localStorage.setItem(chatHistoryKey, JSON.stringify(history.slice(-100)));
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
        const messages = document.getElementById("chat-messages");
        const savedHistory = loadChatHistory();
        if (savedHistory.length) {
            messages.replaceChildren(...savedHistory.map((message) =>
                node("p", `chat-message ${message.type}`, message.text)
            ));
            messages.scrollTop = messages.scrollHeight;
        }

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
            messages.append(node("p", "chat-message student", question));
            saveChatMessage("student", question);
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
                saveChatMessage("assistant", pending.textContent);
                recordEvaluationResult({
                    id: Date.now(),
                    question,
                    answer: response.answer,
                    confidence: Number(response.confidence || 0),
                    outcome: response.outcome,
                    latency_ms: Number(response.latency_ms || 0),
                    tokens: Number(response.tokens || 0),
                    cost_usd: Number(response.cost_usd || 0),
                    recorded_at: new Date().toISOString()
                });
            } catch (error) {
                pending.textContent = error.status === 503
                    ? "The AI service is unavailable right now. Please try again or create a ticket."
                    : "Your question could not be sent. Please try again.";
                saveChatMessage("assistant", pending.textContent);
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

    function renderLiveLineChart(results) {
        const namespace = "http://www.w3.org/2000/svg";
        const svgNode = (tag, attributes, text) => {
            const item = document.createElementNS(namespace, tag);
            Object.entries(attributes || {}).forEach(([key, value]) => item.setAttribute(key, String(value)));
            if (text !== undefined) item.textContent = String(text);
            return item;
        };
        const recent = results.slice(-10);
        const width = 900;
        const height = 350;
        const left = 75;
        const right = 850;
        const top = 45;
        const bottom = 285;
        const plotHeight = bottom - top;
        const maxLatency = Math.max(1, ...recent.map((item) => item.latency_ms));
        const maxCost = Math.max(0.000001, ...recent.map((item) => item.cost_usd));
        const xFor = (index) => recent.length === 1 ? (left + right) / 2 : left + index * ((right - left) / (recent.length - 1));
        const latencyY = (value) => bottom - (value / maxLatency) * plotHeight;
        const costY = (value) => bottom - (value / maxCost) * plotHeight;
        const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Live latency and cost per query" });

        for (let step = 0; step <= 4; step += 1) {
            const y = bottom - step * (plotHeight / 4);
            svg.append(
                svgNode("line", { x1: left, y1: y, x2: right, y2: y, class: step === 0 ? "chart-axis" : "chart-grid" }),
                svgNode("text", { x: left - 12, y: y + 4, "text-anchor": "end", class: "chart-label" }, `${Math.round(maxLatency * step / 4)} ms`),
                svgNode("text", { x: right + 12, y: y + 4, class: "chart-label" }, `$${(maxCost * step / 4).toFixed(6)}`)
            );
        }
        svg.append(
            svgNode("line", { x1: left, y1: top, x2: left, y2: bottom, class: "chart-axis" }),
            svgNode("line", { x1: right, y1: top, x2: right, y2: bottom, class: "chart-axis" })
        );

        const latencyPoints = recent.map((item, index) => `${xFor(index)},${latencyY(item.latency_ms)}`).join(" ");
        const costPoints = recent.map((item, index) => `${xFor(index)},${costY(item.cost_usd)}`).join(" ");
        svg.append(
            svgNode("polyline", { points: latencyPoints, fill: "none", stroke: "#2867a8", "stroke-width": 4, "stroke-linejoin": "round" }),
            svgNode("polyline", { points: costPoints, fill: "none", stroke: "#d7a72e", "stroke-width": 4, "stroke-linejoin": "round" })
        );

        recent.forEach((item, index) => {
            const x = xFor(index);
            svg.append(
                svgNode("circle", { cx: x, cy: latencyY(item.latency_ms), r: 5, fill: "#2867a8" }),
                svgNode("circle", { cx: x, cy: costY(item.cost_usd), r: 5, fill: "#d7a72e" }),
                svgNode("text", { x, y: 315, "text-anchor": "middle", class: "chart-label" }, `Q${results.length - recent.length + index + 1}`)
            );
        });
        document.getElementById("line-chart").replaceChildren(svg);
    }

    function renderLiveEvaluation() {
        const results = loadEvaluationResults();
        if (!results.length) return;

        const averageConfidence = results.reduce((sum, item) => sum + item.confidence, 0) / results.length;
        const hallucinationRisk = 1 - averageConfidence;
        document.getElementById("accuracy-value").textContent = `${(averageConfidence * 100).toFixed(1)}%`;
        document.getElementById("hallucination-value").textContent = `${(hallucinationRisk * 100).toFixed(1)}%`;
        document.getElementById("accuracy-fill").style.width = `${averageConfidence * 100}%`;
        document.getElementById("hallucination-fill").style.width = `${hallucinationRisk * 100}%`;
        document.getElementById("chart-empty-message").textContent = `${results.length} live chat queries recorded in this browser. These percentages are confidence-based estimates.`;
        renderLiveLineChart(results);

        const body = document.getElementById("live-evaluation-results");
        body.replaceChildren(...results.slice().reverse().map((result, reverseIndex) => {
            const row = document.createElement("tr");
            const cell = (value) => {
                const item = document.createElement("td");
                item.textContent = String(value);
                return item;
            };
            const queryNumber = results.length - reverseIndex;
            row.append(
                cell(`Q${queryNumber}`),
                cell(result.question),
                cell("Live question — no labelled expected answer"),
                cell(result.answer),
                cell(`${(result.confidence * 100).toFixed(1)}% estimated`),
                cell(`${((1 - result.confidence) * 100).toFixed(1)}% risk`),
                cell(Math.round(result.latency_ms)),
                cell(`$${result.cost_usd.toFixed(6)}`)
            );
            return row;
        }));
    }

    if (page === "student") initializeStudentPage();
    if (page === "staff") initializeStaffPage();
    if (page === "evaluation") {
        renderLiveEvaluation();
        window.addEventListener("storage", (event) => {
            if (event.key === evaluationKey) renderLiveEvaluation();
        });
    }
});
