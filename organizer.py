import base64
import hmac
import io
import os
from contextlib import closing
from datetime import date
from html import escape
from urllib.parse import parse_qs

CLASSES = tuple(date.fromisoformat(day) for day in (
    "2026-12-10", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17",
    "2026-12-28", "2026-12-29", "2026-12-30", "2027-01-04", "2027-01-05",
    "2027-01-06", "2027-01-07",
))
MARKS = {"P": "Present", "F": "Absent"}


def handle(environ, start_response, database, page, respond, fields):
    credentials = os.environ.get("BRIGHTPATH_STAFF_PASSCODE", "")
    if len(credentials) < 12:
        return page(start_response, '<h2 id="inscricao">Staff access is closed</h2>', "503 Service Unavailable")
    try:
        scheme, token = environ.get("HTTP_AUTHORIZATION", "").split(" ", 1)
        account, passcode = base64.b64decode(token, validate=True).decode().split(":", 1)
    except ValueError:
        scheme = account = passcode = ""
    if scheme.lower() != "basic" or account != "staff" or not hmac.compare_digest(passcode.encode(), credentials.encode()):
        return respond(start_response, "401 Unauthorized", b"Staff access only.", "text/plain",
                       [("WWW-Authenticate", 'Basic realm="Bright Path Staff", charset="UTF-8"')])

    path = environ["PATH_INFO"]
    method = environ["REQUEST_METHOD"]
    with closing(database()) as db, db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS attendance (
                student INTEGER NOT NULL REFERENCES registrations(id),
                lesson TEXT NOT NULL,
                mark TEXT NOT NULL CHECK (mark IN ('P', 'F')),
                PRIMARY KEY (student, lesson)
            )
        """)
        if method == "POST" and path == "/staff":
            host = environ.get("HTTP_HOST", "")
            origin = os.environ.get("BRIGHTPATH_ORIGIN") or f'{environ["wsgi.url_scheme"]}://{host}'
            if environ.get("HTTP_ORIGIN") != origin:
                return respond(start_response, "403 Forbidden")
            try:
                size = int(environ.get("CONTENT_LENGTH", "0"))
                if not 0 < size <= 2000:
                    raise ValueError
                form = parse_qs(environ["wsgi.input"].read(size).decode(), max_num_fields=3)
                student = int(form["student"][0])
                lesson = date.fromisoformat(form["lesson"][0])
                mark = form["mark"][0]
                if lesson not in CLASSES or mark not in ("P", "F", "clear"):
                    raise ValueError
            except (ValueError, KeyError):
                return respond(start_response, "400 Bad Request")
            if not db.execute("SELECT 1 FROM registrations WHERE id=?", (student,)).fetchone():
                return respond(start_response, "404 Not Found")
            if mark == "clear":
                db.execute("DELETE FROM attendance WHERE student=? AND lesson=?", (student, lesson.isoformat()))
            else:
                db.execute("""
                    INSERT INTO attendance VALUES (?, ?, ?)
                    ON CONFLICT(student, lesson) DO UPDATE SET mark=excluded.mark
                """, (student, lesson.isoformat(), mark))
            return respond(start_response, "303 See Other", headers=[("Location", f"/staff?lesson={lesson}#student-{student}")])
        if method != "GET":
            return respond(start_response, "405 Method Not Allowed")
        rows = db.execute("SELECT id, name, whatsapp, email, location, occupation, level, business, goals FROM registrations ORDER BY id").fetchall()
        attendance = {(student, lesson): mark for student, lesson, mark in db.execute("SELECT * FROM attendance")}

    if path == "/staff/workbook.xlsx":
        workbook = excel_workbook(rows, attendance, fields)
        return respond(start_response, "200 OK", workbook,
                       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                       [("Content-Disposition", 'attachment; filename="Bright-Path-2026.xlsx"')])
    if path != "/staff":
        return respond(start_response, "404 Not Found")

    lessons = [lesson.isoformat() for lesson in CLASSES]
    selected = parse_qs(environ.get("QUERY_STRING", "")).get("lesson", [lessons[0]])[0]
    if selected not in lessons:
        selected = lessons[0]
    options = "".join(
        f'<option value="{lesson}"{" selected" if lesson == selected else ""}>{date.fromisoformat(lesson):%d %b %Y}</option>'
        for lesson in lessons
    )
    cards = []
    for student, name, *details in rows:
        present = sum(attendance.get((student, lesson)) == "P" for lesson in lessons)
        current = attendance.get((student, selected), "")
        data = "".join(f"<dt>{escape(label)}</dt><dd>{escape(value) or '—'}</dd>"
                       for (label, _), value in zip(list(fields.values())[1:], details))
        cards.append(f"""
        <article class="student" id="student-{student}">
          <h3>{escape(name)}</h3>
          <p>{present} / {len(CLASSES)} present · {MARKS.get(current, 'Unmarked')} for this class</p>
          <details><summary>Registration details</summary><dl>{data}</dl></details>
          <form method="post" action="/staff">
            <input type="hidden" name="student" value="{student}">
            <input type="hidden" name="lesson" value="{selected}">
            <button name="mark" value="P">Present</button>
            <button name="mark" value="F">Absent</button>
            <button name="mark" value="clear">Clear</button>
          </form>
        </article>""")
    return page(start_response, f"""
      <h2 id="inscricao">Staff dashboard</h2>
      <p class="subheading" lang="pt-MZ">(Área da equipa)</p>
      <p>{len(rows)} registered</p>
      <a class="button" href="/staff/workbook.xlsx">Download Excel</a>
      <form class="lesson-picker" method="get" action="/staff">
        <label for="lesson">Class date (Data da aula)</label>
        <select id="lesson" name="lesson">{options}</select>
        <button type="submit">View class</button>
      </form>
      {''.join(cards) or '<p>No registrations yet.</p>'}
    """, staff=True)


def excel_workbook(rows, attendance, fields):
    import xlsxwriter

    output = io.BytesIO()
    with xlsxwriter.Workbook(output, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False}) as workbook:
        signup = workbook.add_worksheet("Inscrições")
        roll = workbook.add_worksheet("Presenças")
        heading = workbook.add_format({"bold": True, "font_color": "#FFFFFF", "bg_color": "#302219", "text_wrap": True, "valign": "vcenter"})
        percent = workbook.add_format({"num_format": "0%"})
        signup.write_row(0, 0, ["Nº", *(label for label, _ in fields.values())], heading)
        roll.write_row(0, 0, ["Nº", "Nome", *(lesson.strftime("%d/%m") for lesson in CLASSES), "Presenças", "% de presença"], heading)
        for sheet in (signup, roll):
            sheet.freeze_panes(1, 2)
            sheet.set_row(0, 34)
            sheet.set_column("A:A", 7)
            sheet.set_column("B:B", 32)
        signup.set_column("C:H", 24)
        signup.set_column("I:I", 48)
        roll.set_column("C:N", 9)
        roll.set_column("O:P", 15)
        for index, row in enumerate(rows, start=1):
            student, name, *_ = row
            signup.write_row(index, 0, row)
            marks = [attendance.get((student, lesson.isoformat()), "") for lesson in CLASSES]
            roll.write_row(index, 0, [student, name, *marks])
            excel_row = index + 1
            present = marks.count("P")
            roll.write_formula(index, 14, f'=COUNTIF(C{excel_row}:N{excel_row},"P")', None, present)
            roll.write_formula(index, 15, f"=O{excel_row}/{len(CLASSES)}", percent, present / len(CLASSES))
        signup.autofilter(0, 0, len(rows), 8)
        roll.autofilter(0, 0, len(rows), 15)
    return output.getvalue()
