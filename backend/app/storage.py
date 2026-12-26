import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from .config import DATA_ROOT

DB = DATA_ROOT / "data" / "jarvis.sqlite"


@contextmanager
def connection():
    DB.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB, timeout=3)
    con.row_factory = sqlite3.Row
    try:
        con.executescript("""
        CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL, created TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY, text TEXT NOT NULL, due TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, name TEXT NOT NULL, created TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, session TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL);
        """)
        yield con
        con.commit()
    finally:
        con.close()


def preferences():
    with connection() as con:
        return {r["key"]: json.loads(r["value"]) for r in con.execute("SELECT * FROM preferences")}


def set_preferences(values):
    with connection() as con:
        con.executemany("INSERT OR REPLACE INTO preferences VALUES (?,?)",
                        [(k, json.dumps(v)) for k, v in values.items()])


def records(table):
    if table not in {"notes", "reminders", "actions"}:
        raise ValueError("Invalid table")
    with connection() as con:
        return [dict(r) for r in con.execute(f"SELECT * FROM {table} ORDER BY id DESC LIMIT 100")]


def now():
    return datetime.now(timezone.utc).isoformat()


def write_record(table, text, due=None):
    with connection() as con:
        if table == "notes":
            cur = con.execute("INSERT INTO notes(text,created) VALUES (?,?)", (text, now()))
        elif table == "reminders":
            cur = con.execute("INSERT INTO reminders(text,due) VALUES (?,?)", (text, due))
        else:
            raise ValueError("Invalid table")
        return cur.lastrowid


def audit(name):
    with connection() as con:
        con.execute("INSERT INTO actions(name,created) VALUES (?,?)", (name, now()))


def history(session):
    with connection() as con:
        rows = con.execute("SELECT role,text FROM history WHERE session=? ORDER BY id DESC LIMIT 24", (session,)).fetchall()
        return [dict(r) for r in reversed(rows)]


def remember(session, role, text):
    with connection() as con:
        con.execute("INSERT INTO history(session,role,text) VALUES (?,?,?)", (session, role, text))


def clear_history():
    with connection() as con:
        con.execute("DELETE FROM history")

def recent_history():
    with connection() as con:
        rows=con.execute("SELECT role,text FROM history ORDER BY id DESC LIMIT 24").fetchall()
        return [dict(r) for r in reversed(rows)]
