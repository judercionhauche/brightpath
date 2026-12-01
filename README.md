# Bright Path Solutions

English-first signup site with Portuguese hints for the free Thanksgiving workplace English classes,
10 December 2026 through 7 January 2027.

## Local preview

Run `python3 app.py` and open http://127.0.0.1:8000. Python 3.10 or newer is required. Install dependencies with
`python3 -m pip install -r requirements.txt`.

## Registration data

The site stores submissions in a private SQLite file. The default location is
`data/registrations.sqlite3`. Set `BRIGHTPATH_DB` to configure a different
location. Keep that file and its backups private.

Run `python3 app.py --export > /private/path/inscricoes.csv` on the host to
export the registration rows for import into Excel or Google Sheets. Use a
private directory for the CSV. Import the WhatsApp column as text. The export
adds the learning goals as the final column after the workbook's signup fields.

## Hosting

Use a Python WSGI host with HTTPS. Point its WSGI server to `app:application`
and set `BRIGHTPATH_DB` to a path on a persistent, writable disk. Use a private
directory and run the service with a restrictive file creation mask such as
`077`. Keep the SQLite file off the public web root and back it up. Serve the
app with one host instance sharing that disk. The included server is for local
preview.

## Staff access and Excel

Set `BRIGHTPATH_STAFF_PASSCODE` to a shared passcode of at least 12 characters
in the host's secret settings. On the public site, click **Staff (Equipa)** in
the footer and sign in with username `staff` and that passcode. Changing the
passcode revokes the old one. Use HTTPS on any public host. If HTTPS terminates
at a reverse proxy, set `BRIGHTPATH_ORIGIN` to the public HTTPS origin, with no
trailing slash, so the staff attendance form can verify same-origin requests.

The dashboard reads live registrations and attendance from the same private
database. Choose a class date and mark each student present or absent. The
**Download Excel** button creates a fresh workbook with **Inscrições** and
**Presenças**, including all 12 class dates, totals and percentages. Editing
a downloaded copy affects only that copy. Make shared attendance changes in
the dashboard. Entries already in an older workbook require a separate import.

The included Dockerfile runs Gunicorn. Mount a persistent volume at `/data`
and configure `BRIGHTPATH_STAFF_PASSCODE` and `BRIGHTPATH_ORIGIN` through the
host. The app listens on the host-provided `PORT` or port 8000 by default.

## Cloudflare (live site)

The live site runs on Cloudflare Workers with a D1 database (free plan):
https://brightpath-signup.judercionhauche.workers.dev

- `cloudflare/worker.mjs` serves the same pages as `app.py`; `cloudflare/build.py`
  copies the HTML template and form choices from the Python app at build time.
- Signups and attendance live in the D1 database `brightpath-signup`, so they survive redeploys.
- Deploy changes: `npx wrangler deploy`
- Change the staff passcode: `npx wrangler secret put BRIGHTPATH_STAFF_PASSCODE`
- Local preview: put `BRIGHTPATH_STAFF_PASSCODE="..."` in `.dev.vars`, run
  `npx wrangler d1 migrations apply brightpath-signup --local`, then `npx wrangler dev`.
- Back up the data: `npx wrangler d1 export brightpath-signup --remote --output backup.sql`
