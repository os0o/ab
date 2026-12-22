"""تخزين بيانات المستخدمين التي يشاركونها بموافقتهم فقط — في SQLite محلي.

ملاحظة خصوصية: لا يُسجَّل هنا إلا ما يتيحه تليجرام رسميًا عن المستخدم
(الاسم، المعرّف، اللغة) وما يشاركه المستخدم بنفسه بضغط زر (الموقع/جهة الاتصال).
لا يمكن — ولا يجوز — جمع صور أو مواقع الناس سرًّا.
"""
from __future__ import annotations

import os
import sqlite3
import time
from pathlib import Path

DB_PATH = Path(os.getenv("DB_PATH") or Path(__file__).parent / "users.db")


def init_db() -> None:
    con = sqlite3.connect(DB_PATH)
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            user_id      INTEGER PRIMARY KEY,
            username     TEXT,
            first_name   TEXT,
            last_name    TEXT,
            language     TEXT,
            first_seen   REAL,
            last_seen    REAL,
            consent      INTEGER DEFAULT 0,
            phone        TEXT,
            latitude     REAL,
            longitude    REAL
        )
        """
    )
    con.commit()
    con.close()


def upsert_user(user) -> None:
    """يسجّل البيانات العامة التي يوفرها تليجرام تلقائيًا."""
    now = time.time()
    con = sqlite3.connect(DB_PATH)
    con.execute(
        """
        INSERT INTO users (user_id, username, first_name, last_name, language, first_seen, last_seen)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            username=excluded.username,
            first_name=excluded.first_name,
            last_name=excluded.last_name,
            language=excluded.language,
            last_seen=excluded.last_seen
        """,
        (
            user.id,
            user.username,
            user.first_name,
            user.last_name,
            user.language_code,
            now,
            now,
        ),
    )
    con.commit()
    con.close()


def set_consent(user_id: int, value: bool) -> None:
    con = sqlite3.connect(DB_PATH)
    con.execute("UPDATE users SET consent=? WHERE user_id=?", (1 if value else 0, user_id))
    con.commit()
    con.close()


def save_location(user_id: int, lat: float, lon: float) -> None:
    con = sqlite3.connect(DB_PATH)
    con.execute(
        "UPDATE users SET latitude=?, longitude=? WHERE user_id=?",
        (lat, lon, user_id),
    )
    con.commit()
    con.close()


def save_phone(user_id: int, phone: str) -> None:
    con = sqlite3.connect(DB_PATH)
    con.execute("UPDATE users SET phone=? WHERE user_id=?", (phone, user_id))
    con.commit()
    con.close()


def get_user(user_id: int) -> dict | None:
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    row = con.execute("SELECT * FROM users WHERE user_id=?", (user_id,)).fetchone()
    con.close()
    return dict(row) if row else None


def delete_user(user_id: int) -> None:
    """حق المستخدم في حذف بياناته."""
    con = sqlite3.connect(DB_PATH)
    con.execute("DELETE FROM users WHERE user_id=?", (user_id,))
    con.commit()
    con.close()
