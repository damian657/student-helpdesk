import sqlite3 
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "helpdesk.db"

def init_db(db_path: Path = DB_PATH) -> None:
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    cursor.execute("PRAGMA foreign_keys = ON;")
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS courses (
            course_code TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            credits REAL NOT NULL,
            prerequisites TEXT NOT NULL DEFAULT 'None',
            department TEXT NOT NULL
        ); 
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sections (
            section_id INTEGER PRIMARY KEY AUTOINCREMENT,
            course_code TEXT NOT NULL,
            section_code TEXT NOT NULL,
            schedule TEXT NOT NULL,
            room TEXT NOT NULL,
            instructor TEXT NOT NULL,
            seats_remaining INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (course_code) REFERENCES courses(course_code)
        );
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS policies (
            policy_id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            details TEXT NOT NULL,
            effective_date TEXT NOT NULL
        );
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS tickets (
            ticket_id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_query TEXT NOT NULL,
            matched_topic TEXT,
            escalated INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'Open',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS eval_dataset (
            eval_id INTEGER PRIMARY KEY AUTOINCREMENT,
            question TEXT NOT NULL,
            expected_answer TEXT NOT NULL,
            category TEXT NOT NULL,
            in_scope INTEGER NOT NULL DEFAULT 1
        );
    """)

    courses_seed = [
        ("ITEC 4020", "Internet Client-Server Systems", 3.0, "ITEC 3020", "Information Technology"),
        ("ITEC 3040", "Data Mining and Analytics", 3.0, "ITEC 2010", "Information Technology"),
        ("ITEC 3020", "Web Technologies", 3.0, "ITEC 1010", "Information Technology"),
        ("ITEC 2010", "Information Systems and Business Processes", 3.0, "ITEC 1010", "Information Technology"),
        ("ITEC 1010", "Information and Communication Technology", 3.0, "None", "Information Technology"),
        ("ITEC 3010", "Systems Analysis and Design", 3.0, "ITEC 1010", "Information Technology"),
        ("ITEC 2620", "Introduction to Data Structures", 3.0, "ITEC 1620", "Information Technology"),
    ]

    sections_seed = [
        ("ITEC 4020", "A", "Tuesdays 19:00-22:00", "LAS 1004", "Dr. Bhuiyan", 12),
        ("ITEC 4020", "B", "Wednesdays 14:30-17:30", "TEL 2006", "Dr. Bhuiyan", 0),
        ("ITEC 3040", "A", "Thursdays 14:30-17:30", "TEL 2006", "Prof. Patel", 8),
        ("ITEC 3020", "A", "Mondays 17:30-20:30", "LAS 1006", "Prof. Chen", 5),
        ("ITEC 3020", "B", "Fridays 11:30-14:30", "TEL 2006", "Prof. Chen", 0),
        ("ITEC 2010", "A", "Mondays 14:30-17:30", "LAS 1004", "Dr. Nair", 15),
        ("ITEC 3010", "A", "Wednesdays 11:30-14:30", "TEL 2006", "Prof. Patel", 3),
        ("ITEC 2620", "A", "Thursdays 11:30-14:30", "LAS 1006", "Dr. Nair", 9),
    ]

    policies_seed = [
        ("Enrollment",
            "Course Add / Drop Deadline",
            "Students can add or drop courses through the registration system up to the published term add/drop deadline without academic penalty.",
            "2026-09-01",),
        ("Tuition",
            "Refund Schedule Tiers",
            "Tuition refund percentages depend on the withdrawal date relative to the start of classes; late withdrawals may result in partial or zero refund.",
            "2026-09-01",),
        ("Exams",
            "Deferred Standing Agreement",
            "Students who miss a final exam due to documented medical or extenuating circumstances must submit a petition and supporting documentation promptly.",
            "2026-09-01",),
        (
            "Enrollment",
            "Waitlist and Full Section Rules",
            "When a section has 0 seats remaining, students can join the waitlist if open and are notified automatically if a spot opens before the enrollment window closes.",
            "2026-09-01",
        ),
        (
            "Enrollment",
            "Prerequisite Enforcement",
            "Students must meet listed course prerequisites or obtain formal prerequisite clearance before enrolling; missing prerequisites can result in deregistration.",
            "2026-09-01",
        ),
        (
            "Grades",
            "Grade Reappraisal Request",
            "Students who believe a final or major assignment grade was miscalculated or misapplied against grading criteria can submit a formal grade reappraisal request within the posted deadline.",
            "2026-09-01",
        ),
        (
            "Academic Integrity",
            "Coursework Originality and Citations",
            "All submitted assignments, code, and reports must be original work with proper citations; unauthorized collaboration or unpermitted AI/code copying violates academic honesty policy.",
            "2026-09-01",
        ),
        (
            "Tuition",
            "Financial Holds and Transcript Blocks",
            "Unpaid tuition balances or unresolved administrative holds can block course registration, exam access, or official transcript and degree issuance until cleared.",
            "2026-09-01",
        ),
        (
            "Accommodations",
            "Accessibility and Exam Accommodations",
            "Students registered with accessibility services must submit accommodation letters and book testing accommodations ahead of posted deadlines for midterms and final exams.",
            "2026-09-01",
        ),
    ]

    eval_seed = [
        ("What are the prerequisites and schedule for ITEC 4020 Section A?",
            "ITEC 4020 requires ITEC 3020, and Section A meets Tuesdays 19:00-22:00 in LAS 1004 with 12 seats remaining.",
            "Course & Timetable",
            1,),
        ("Are there any seats left in ITEC 4020 Section B?",
            "No, ITEC 4020 Section B currently shows 0 seats remaining.",
            "Course & Timetable",
            1,),
        ("What is the rule for missing a final exam?",
            "Students who miss a final exam due to documented medical or extenuating circumstances must submit a petition and supporting documentation promptly.",
            "Policies",
            1,),
        ("Can you order me pizza to Lassonde Building?",
            "Out of scope: I can only help with course schedules, prerequisites, academic policies, and help desk tickets.",
            "Out of Scope",
            0,),
        (
            "What is the prerequisite for ITEC 3040 and when does Section A meet?",
            "ITEC 3040 requires ITEC 2010, and Section A meets Thursdays 14:30-17:30 in TEL 2006 with 8 seats remaining.",
            "Course & Timetable",
            1,
        ),
        (
            "Are there any seats left in ITEC 3020 Section B?",
            "No, ITEC 3020 Section B currently shows 0 seats remaining.",
            "Course & Timetable",
            1,
        ),
        (
            "What happens if a course section has 0 seats left?",
            "Students can join the waitlist if open and are notified automatically if a spot opens before the enrollment window closes.",
            "Policies",
            1,
        ),
        (
            "How do students request a grade review or reappraisal?",
            "Students who believe a final or major assignment grade was miscalculated or misapplied against grading criteria can submit a formal grade reappraisal request within the posted deadline.",
            "Policies",
            1,
        ),
        (
            "Can an unpaid tuition balance block my enrollment or transcript?",
            "Yes, unpaid tuition balances or unresolved administrative holds can block course registration, exam access, or official transcript and degree issuance until cleared.",
            "Policies",
            1,
        ),
        (
            "What is the weather in Toronto next Tuesday?",
            "Out of scope: I can only help with course schedules, prerequisites, academic policies, and help desk tickets.",
            "Out of Scope",
            0,
        ),
    ]

    cursor.executemany(
        """
        INSERT OR IGNORE INTO courses (course_code, title, credits, prerequisites, department)
        VALUES (?,?,?,?,?);
        """,
        courses_seed,
    )

    # Insert each missing section independently. Checking only whether the whole
    # table is empty would skip new seed rows after the first database setup.
    cursor.executemany(
        """
        INSERT INTO sections (course_code, section_code, schedule, room, instructor, seats_remaining)
        SELECT ?,?,?,?,?,?
        WHERE NOT EXISTS (
            SELECT 1
            FROM sections
            WHERE course_code = ? AND section_code = ?
        );
        """,
        [section + (section[0], section[1]) for section in sections_seed],
    )

    existing_policies = cursor.execute("SELECT COUNT(*) FROM policies;").fetchone()[0]
    if existing_policies == 0:
        cursor.executemany(
            """
            INSERT INTO policies (category, title, details, effective_date)
            VALUES(?,?,?,?)
            """,
            policies_seed,
        )

    existing_eval = cursor.execute("SELECT COUNT(*) FROM eval_dataset").fetchone()[0]
    if existing_eval == 0:
        cursor.executemany(
            """
            INSERT INTO eval_dataset(question, expected_answer, category, in_scope)
            VALUES(?,?,?,?)
            """,
            eval_seed,
        )

    conn.commit()
    conn.close()
    print(f"Initialized database successfully at: {db_path}")

if __name__ == "__main__":
    init_db()
