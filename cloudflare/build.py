"""Share the local site's HTML and form choices with the Cloudflare Worker."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app
import organizer


def confirmation(status, headers):
    assert status == "200 OK"


components = {
    "template": app.PAGE.template,
    "fields": app.FIELDS,
    "options": app.OPTIONS,
    "englishOptions": app.ENGLISH_OPTIONS,
    "englishLabels": app.ENGLISH_LABELS,
    "lessons": [lesson.isoformat() for lesson in organizer.CLASSES],
    "confirmation": b"".join(app.application(
        {"PATH_INFO": "/confirmacao", "REQUEST_METHOD": "GET"}, confirmation
    )).decode(),
}
Path(__file__).with_name("generated.mjs").write_text(
    "export default " + json.dumps(components, ensure_ascii=False) + ";\n", encoding="utf-8"
)
