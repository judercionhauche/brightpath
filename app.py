import argparse
import csv
from contextlib import closing
from html import escape
import os
from pathlib import Path
import re
import sqlite3
import sys
from string import Template
from urllib.parse import parse_qs
from uuid import UUID, uuid4
from wsgiref.simple_server import make_server

import organizer

ROOT = Path(__file__).resolve().parent
DATABASE = Path(os.environ.get("BRIGHTPATH_DB", ROOT / "data" / "registrations.sqlite3"))
PAGE = Template((ROOT / "page.html").read_text(encoding="utf-8"))
FIELDS = {
    "name": ("Nome completo para o certificado", 120),
    "whatsapp": ("Número de WhatsApp", 32),
    "email": ("Email", 254),
    "location": ("Cidade / Província", 120),
    "occupation": ("Ocupação", 40),
    "level": ("Nível de inglês", 40),
    "business": ("Tens uma ideia de negócio?", 40),
    "goals": ("O que esperas aprender nestas aulas?", 1000),
}
OPTIONS = {
    "occupation": ("Estudante", "Empregado(a)", "Empreendedor(a)", "À procura de emprego", "Outro"),
    "level": ("Básico", "Intermédio", "Avançado"),
    "business": ("Sim", "Não", "Ainda a pensar"),
}
ENGLISH_LABELS = {
    "name": "Full name for your certificate",
    "whatsapp": "WhatsApp number",
    "email": "Email",
    "location": "City or province",
    "occupation": "Occupation",
    "level": "English level",
    "business": "Do you have a business idea?",
    "goals": "What do you hope to learn?",
}
ENGLISH_OPTIONS = {
    "occupation": ("Student", "Employed", "Business owner", "Looking for work", "Other"),
    "level": ("Beginner", "Intermediate", "Advanced"),
    "business": ("Yes", "No", "Still thinking"),
}

ASSETS = {
    "/static/site.css": ("site.css", "text/css; charset=utf-8"),
    "/static/graduation.webp": ("graduation.webp", "image/webp"),
    "/static/bright-path.webp": ("bright-path.webp", "image/webp"),
}


def database():
    DATABASE.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    connection = sqlite3.connect(DATABASE)
    connection.execute("""
        CREATE TABLE IF NOT EXISTS registrations (
            id INTEGER PRIMARY KEY,
            submission TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            whatsapp TEXT NOT NULL,
            email TEXT NOT NULL,
            location TEXT NOT NULL,
            occupation TEXT NOT NULL,
            level TEXT NOT NULL,
            business TEXT NOT NULL,
            goals TEXT NOT NULL
        )
    """)
    return connection


def field(key, values, errors):
    label, limit = FIELDS[key]
    value = escape(values.get(key, ""))
    optional = key in ("email", "goals")
    required = "" if optional else " required"
    hint = {
        "name": "Write it exactly as it should appear on your certificate.",
        "whatsapp": "Include your country code, e.g. +258.",
    }.get(key)
    descriptions = []
    if hint:
        descriptions.append(f"{key}-hint")
    if key in errors:
        descriptions.append(f"{key}-error")
    attrs = f'id="{key}" name="{key}"{required}'
    if descriptions:
        attrs += f' aria-describedby="{" ".join(descriptions)}"'
    if key in errors:
        attrs += ' aria-invalid="true"'
    if key in OPTIONS:
        options = ['<option value="">Choose… (Escolhe…)</option>']
        for option, english in zip(OPTIONS[key], ENGLISH_OPTIONS[key]):
            selected = " selected" if values.get(key) == option else ""
            options.append(f'<option value="{escape(option)}"{selected}>{escape(english)} ({escape(option)})</option>')
        control = f'<select {attrs}>{"".join(options)}</select>'
    elif key == "goals":
        control = f'<textarea {attrs} maxlength="{limit}" placeholder="Example: I want to practise for job interviews.">{value}</textarea>'
    else:
        kind = {"whatsapp": "tel", "email": "email"}.get(key, "text")
        autocomplete = {"name": "name", "whatsapp": "tel", "email": "email", "location": "address-level2"}[key]
        control = f'<input {attrs} type="{kind}" autocomplete="{autocomplete}" maxlength="{limit}" value="{value}">'
    marker = ' <span>· Optional</span>' if optional else ""
    portuguese = label.strip()
    if optional:
        portuguese += ", opcional"
    translation = f'<span class="translation" lang="pt-MZ">({portuguese})</span>'
    layout = "wide" if key in ("name", "goals") else ""
    hint_html = f'<p class="hint" id="{key}-hint">{hint}</p>' if hint else ""
    error_html = f'<p class="error" id="{key}-error">{escape(errors[key])}</p>' if key in errors else ""
    return f'<div class="{layout}"><label for="{key}">{ENGLISH_LABELS[key]}{marker}{translation}</label>{control}{hint_html}{error_html}</div>'


def form(values=None, errors=None, submission=None, notice=""):
    values = values or {}
    errors = errors or {}
    submission = submission or str(uuid4())
    keys = list(FIELDS)
    about = "".join(field(key, values, errors) for key in keys[:4])
    learning = "".join(field(key, values, errors) for key in keys[4:])
    if errors and not notice:
        notice = "Check the marked fields and try again. (Revê os campos assinalados e envia novamente.)"
    feedback = f'<p class="notice" role="alert">{escape(notice)}</p>' if notice else ""
    return f"""
    <h2 id="inscricao">Sign up for free</h2>
    <p class="subheading" lang="pt-MZ">(Inscreve-te grátis)</p>
    <p class="intro">Fill in the form to join the classes. <span class="translation" lang="pt-MZ">(Preenche o formulário para participar.)</span></p>
    {feedback}
    <form action="/inscrever#inscricao" method="post">
      <input type="hidden" name="submission" value="{escape(submission)}">
      <fieldset><legend><b>1</b> About you <span lang="pt-MZ">(Sobre ti)</span></legend>
        <div class="fields">{about}</div></fieldset>
      <fieldset><legend><b>2</b> Your learning <span lang="pt-MZ">(A tua aprendizagem)</span></legend>
        <div class="fields">{learning}</div></fieldset>
      <div class="actions">
        <p class="hint">We use your details for registration, class updates and your certificate. <span class="translation" lang="pt-MZ">(Usamos os teus dados para a inscrição, avisos e certificado.)</span></p>
        <button type="submit">Sign up <small lang="pt-MZ">(Inscrever-me)</small></button>
      </div>
    </form>"""


def validate(values):
    errors = {}
    for key, (_, limit) in FIELDS.items():
        value = values[key]
        if not value and key not in ("email", "goals"):
            errors[key] = "Fill in this field. (Preenche este campo.)"
        elif len(value) > limit or "\x00" in value:
            errors[key] = "Check the text in this field. (Revê o texto deste campo.)"
        elif key in OPTIONS and value not in OPTIONS[key]:
            errors[key] = "Choose one of the options. (Seleciona uma das opções.)"
    phone = re.sub(r"[\s().-]", "", values["whatsapp"])
    if phone and not re.fullmatch(r"\+?[0-9]{7,15}", phone):
        errors["whatsapp"] = "Enter a valid WhatsApp number. (Indica um número de WhatsApp válido.)"
    if values["email"] and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", values["email"]):
        errors["email"] = "Enter a valid email address. (Indica um endereço de email válido.)"
    return errors


def respond(start_response, status, body=b"", content_type="text/html; charset=utf-8", headers=()):
    start_response(status, [
        ("Content-Type", content_type),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
        ("Referrer-Policy", "no-referrer"),
        ("Content-Security-Policy", "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"),
        *headers,
    ])
    return [body]


def page(start_response, content, status="200 OK", staff=False):
    layout = "layout staff-layout" if staff else "layout"
    return respond(start_response, status, PAGE.substitute(content=content, layout=layout).encode("utf-8"))


def register(environ, start_response):
    try:
        size = int(environ.get("CONTENT_LENGTH") or 0)
        if not 0 < size <= 24000 or environ.get("CONTENT_TYPE", "").split(";")[0] != "application/x-www-form-urlencoded":
            raise ValueError
        fields = parse_qs(environ["wsgi.input"].read(size).decode("utf-8"), max_num_fields=20)
        submission = str(UUID(fields.get("submission", [""])[0]))
    except ValueError:
        return page(start_response, form(notice="We could not read the form. Try again. (Não foi possível ler o formulário. Tenta novamente.)"), "400 Bad Request")
    values = {key: fields.get(key, [""])[0].strip() for key in FIELDS}
    errors = validate(values)
    if errors:
        return page(start_response, form(values, errors, submission), "422 Unprocessable Content")
    try:
        with closing(database()) as connection, connection:
            connection.execute("""
                INSERT INTO registrations (submission, name, whatsapp, email, location, occupation, level, business, goals)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(submission) DO NOTHING
            """, (submission, *values.values()))
    except sqlite3.Error:
        print("Could not save Bright Path registration", file=sys.stderr)
        return page(start_response, form(values, submission=submission, notice="We could not save your signup. Try again. (Não foi possível guardar a inscrição. Tenta novamente.)"), "503 Service Unavailable")
    return respond(start_response, "303 See Other", headers=[("Location", "/confirmacao#inscricao")])


def application(environ, start_response):
    path = environ["PATH_INFO"]
    method = environ["REQUEST_METHOD"]
    if path in ("/staff", "/staff/workbook.xlsx"):
        return organizer.handle(environ, start_response, database, page, respond, FIELDS)
    if path == "/inscrever" and method == "POST":
        return register(environ, start_response)
    if method == "GET":
        if path == "/":
            return page(start_response, form())
        if path == "/confirmacao":
            return page(start_response, """
                <div class="done">
                  <span class="check" aria-hidden="true">✓</span>
                  <h2 id="inscricao">You’re signed up!</h2>
                  <p class="subheading" lang="pt-MZ">(Inscrição recebida)</p>
                </div>
                <ol class="next">
                  <li><span>Save the date: the first class is on <strong>Thursday, 10 December</strong>. <span class="translation" lang="pt-MZ">(Guarda a data: a primeira aula é na quinta-feira, 10 de dezembro.)</span></span></li>
                  <li><span>Watch your WhatsApp for the Google Meet link. <span class="translation" lang="pt-MZ">(Fica atento ao WhatsApp para receberes o link do Google Meet.)</span></span></li>
                  <li><span>Your certificate will use the name you entered. <span class="translation" lang="pt-MZ">(O teu certificado terá o nome que indicaste.)</span></span></li>
                </ol>
                <a class="button" href="/">Back to home <small lang="pt-MZ">(Voltar ao início)</small></a>
            """)

        if path in ASSETS:
            filename, content_type = ASSETS[path]
            return respond(start_response, "200 OK", (ROOT / "static" / filename).read_bytes(), content_type)
    return page(start_response, '<h2 id="inscricao">Page unavailable <small lang="pt-MZ">(Página indisponível)</small></h2><p><a href="/">Back to home <small lang="pt-MZ">(Voltar ao início)</small></a></p>', "404 Not Found")


def export():
    def spreadsheet_cell(value):
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
        return value

    with closing(database()) as connection:
        writer = csv.writer(sys.stdout)
        writer.writerow(["Nº", *(label for label, _ in FIELDS.values())])
        rows = connection.execute("SELECT id, name, whatsapp, email, location, occupation, level, business, goals FROM registrations ORDER BY id")
        writer.writerows(map(spreadsheet_cell, row) for row in rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--export", action="store_true", help="Write the private signup CSV to standard output")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    os.umask(0o077)
    if args.export:
        export()
    else:
        with make_server("127.0.0.1", args.port, application) as server:
            print(f"http://127.0.0.1:{args.port}", flush=True)
            server.serve_forever()
