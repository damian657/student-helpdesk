"""Campus Connect FastAPI server and Anthropic chat integration."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import time
from pathlib import Path
from typing import Any

from anthropic import Anthropic
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from mangum import Mangum
from pydantic import BaseModel, Field

from repository import DB_PATH


PROJECT_DIR = Path(__file__).resolve().parent

# Accept .env beside this file or in the parent folder where it currently lives.
load_dotenv(PROJECT_DIR.parent / ".env")
load_dotenv(PROJECT_DIR / ".env", override=True)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "").strip()
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-haiku-5-5").strip()
CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.8"))
INPUT_COST_PER_MILLION = float(os.getenv("CLAUDE_INPUT_COST_PER_MILLION", "0.10"))
OUTPUT_COST_PER_MILLION = float(os.getenv("CLAUDE_OUTPUT_COST_PER_MILLION", "0.50"))

app = FastAPI(title="Campus Connect", version="1.0.0")


class ChatRequest(BaseModel):
    """Validated browser request for the AI help desk."""

    question: str = Field(min_length=2, max_length=2_000)


class ChatResponse(BaseModel):
    """Stable response contract consumed by app.js."""

    answer: str
    confidence: float
    outcome: str
    ticket_id: int | None = None
    latency_ms: int = 0
    tokens: int = 0
    cost_usd: float = 0.0


def greeting_response(question: str) -> str | None:
    """Handle simple greetings locally without spending an AI request."""

    normalized = re.sub(r"[^a-z\s]", "", question.lower()).strip()
    greetings = {
        "hello",
        "hi",
        "hey",
        "good morning",
        "good afternoon",
        "good evening",
    }
    if normalized in greetings:
        return "Hello! How can I help you today?"
    return None


def course_catalog_response(question: str) -> str | None:
    """Answer common course-count and course-list questions directly from SQLite."""

    normalized = re.sub(r"[^a-z0-9\s]", "", question.lower())
    asks_about_courses = "course" in normalized or "courses" in normalized
    asks_for_count = "how many" in normalized or "number of" in normalized
    asks_for_list = any(phrase in normalized for phrase in ("what courses", "which courses", "list courses", "courses available", "courses provided"))
    if not asks_about_courses or not (asks_for_count or asks_for_list):
        return None

    with sqlite3.connect(DB_PATH) as connection:
        rows = connection.execute(
            "SELECT course_code, title FROM courses ORDER BY course_code"
        ).fetchall()

    course_list = ", ".join(f"{code} ({title})" for code, title in rows)
    return f"There are {len(rows)} courses in the help-desk database: {course_list}."


def get_knowledge_context() -> str:
    """Read trusted course, section, and policy facts from SQLite."""

    with sqlite3.connect(DB_PATH) as connection:
        connection.row_factory = sqlite3.Row
        courses = connection.execute(
            "SELECT course_code, title, credits, prerequisites, department FROM courses ORDER BY course_code"
        ).fetchall()
        sections = connection.execute(
            """
            SELECT course_code, section_code, schedule, room, instructor, seats_remaining
            FROM sections ORDER BY course_code, section_code
            """
        ).fetchall()
        policies = connection.execute(
            "SELECT category, title, details, effective_date FROM policies ORDER BY category, title"
        ).fetchall()
        reference_questions = connection.execute(
            """
            SELECT question, expected_answer, category
            FROM eval_dataset
            WHERE in_scope = 1
            ORDER BY eval_id
            """
        ).fetchall()

    context = {
        "courses": [dict(row) for row in courses],
        "sections": [dict(row) for row in sections],
        "policies": [dict(row) for row in policies],
        "reference_questions": [dict(row) for row in reference_questions],
    }
    return json.dumps(context, ensure_ascii=False)


def extract_json(text: str) -> dict[str, Any]:
    """Parse Claude's JSON response even if it is wrapped in a code fence."""

    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1]
        cleaned = cleaned.rsplit("```", 1)[0].strip()
    try:
        payload = json.loads(cleaned)
    except json.JSONDecodeError as error:
        raise HTTPException(status_code=502, detail="The AI returned an invalid response.") from error
    if not isinstance(payload, dict):
        raise HTTPException(status_code=502, detail="The AI returned an invalid response.")
    return payload


@app.get("/api/health")
def health() -> dict[str, Any]:
    """Expose configuration state without revealing secrets."""

    return {
        "ai_model": CLAUDE_MODEL,
        "threshold": CONFIDENCE_THRESHOLD,
        "ai_key_configured": bool(ANTHROPIC_API_KEY),
    }


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    """Answer from trusted campus data or create a ticket when confidence is low."""

    started = time.perf_counter()
    greeting = greeting_response(request.question)
    if greeting:
        return ChatResponse(
            answer=greeting,
            confidence=1.0,
            outcome="answer",
            latency_ms=round((time.perf_counter() - started) * 1000),
        )

    catalog_answer = course_catalog_response(request.question)
    if catalog_answer:
        return ChatResponse(
            answer=catalog_answer,
            confidence=1.0,
            outcome="answer",
            latency_ms=round((time.perf_counter() - started) * 1000),
        )

    if not ANTHROPIC_API_KEY:
        raise HTTPException(status_code=503, detail="The Anthropic API key is not configured.")

    client = Anthropic(api_key=ANTHROPIC_API_KEY)
    system_prompt = f"""
You are Campus Connect, a university student help-desk assistant.
Answer only from the TRUSTED CAMPUS DATA below. Never invent a fact.
If the data does not fully answer the question, say that staff assistance is needed.

Interpret the student's meaning instead of looking for an exact wording match.
- Treat variations such as "4020", "ITEC4020", and "ITEC 4020" as the same course when context is clear.
- Connect related records across courses, sections, policies, and reference questions.
- A reference question is an example, not a required phrase; answer paraphrased questions using its facts.
- When a question is ambiguous, use only the facts that are clearly supported and explain what detail is needed.
- Do not treat the course meeting schedule as an exam date.

Return only a JSON object with exactly these fields:
- "answer": a concise, student-friendly string
- "confidence": a number from 0 to 1 indicating whether the trusted data supports the answer

Use confidence below {CONFIDENCE_THRESHOLD} whenever the question cannot be fully answered from the data.

TRUSTED CAMPUS DATA:
{get_knowledge_context()}
""".strip()

    try:
        message = client.messages.create(
            model=CLAUDE_MODEL,
            max_tokens=500,
            system=system_prompt,
            messages=[{"role": "user", "content": request.question.strip()}],
        )
    except Exception as error:
        # Keep provider details and secrets out of the browser response.
        raise HTTPException(status_code=503, detail="The AI service is currently unavailable.") from error

    text = "".join(block.text for block in message.content if getattr(block, "type", "") == "text")
    payload = extract_json(text)
    answer = str(payload.get("answer", "")).strip()
    try:
        confidence = max(0.0, min(1.0, float(payload.get("confidence", 0))))
    except (TypeError, ValueError):
        confidence = 0.0

    if not answer:
        answer = "I could not confirm an answer from the available university information."
        confidence = 0.0

    usage = getattr(message, "usage", None)
    input_tokens = int(getattr(usage, "input_tokens", 0) or 0)
    output_tokens = int(getattr(usage, "output_tokens", 0) or 0)
    tokens = input_tokens + output_tokens
    cost_usd = (
        input_tokens * INPUT_COST_PER_MILLION
        + output_tokens * OUTPUT_COST_PER_MILLION
    ) / 1_000_000
    latency_ms = round((time.perf_counter() - started) * 1000)

    if confidence < CONFIDENCE_THRESHOLD:
        return ChatResponse(
            answer=(
                "I’m not confident enough to give you a reliable answer. "
                "Please open the Tickets tab and submit a ticket for staff assistance."
            ),
            confidence=confidence,
            outcome="ticket",
            latency_ms=latency_ms,
            tokens=tokens,
            cost_usd=cost_usd,
        )

    return ChatResponse(
        answer=answer,
        confidence=confidence,
        outcome="answer",
        latency_ms=latency_ms,
        tokens=tokens,
        cost_usd=cost_usd,
    )


# Keep this mount last so /api routes take priority. It serves index.html at `/`.
app.mount("/", StaticFiles(directory=PROJECT_DIR, html=True), name="frontend")

# AWS Lambda entry point. API Gateway events are translated into ASGI requests.
handler = Mangum(app, lifespan="off")
