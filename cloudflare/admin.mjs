// Staff admin: overview, attendance and students. Rendered on the server;
// /static/staff.js adds instant marking and search on top when it loads.
import { workbook } from './workbook.mjs';
import { checkEmail } from './email.mjs';
import { outbox } from './outbox.mjs';
import { teammail } from './teammail.mjs';
import { absence } from './absence.mjs';
import { groupsRoute } from './groups.mjs';
import { scoresRoute } from './scores.mjs';

const OFFSET = 2 * 60 * 60 * 1000; // Maputo is UTC+2 all year
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const maputo = (date = new Date()) => new Date(date.getTime() + OFFSET);
const today = () => maputo().toISOString().slice(0, 10);
const day = iso => new Date(iso + 'T00:00:00Z');
const short = iso => `${day(iso).getUTCDate()} ${MONTHS[day(iso).getUTCMonth()]}`;
const long = iso => `${DAYS[day(iso).getUTCDay()]}, ${short(iso)}`;
const percent = (part, whole) => whole ? Math.round(100 * part / whole) : 0;
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const whatsappLink = number => `https://wa.me/${String(number).replace(/\D/g, '')}`;

function when(iso) {
  if (!iso) return '';
  const local = maputo(new Date(iso));
  const date = local.toISOString().slice(0, 10);
  const time = local.toISOString().slice(11, 16);
  if (date === today()) return `Today, ${time}`;
  return `${short(date)}, ${time}`;
}

function relative(iso) {
  const days = Math.round((day(iso) - day(today())) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1) return `In ${days} days`;
  return days === -1 ? 'Yesterday' : `${-days} days ago`;
}

// The class to show by default: today's, else the next one, else the last one.
function currentLesson(lessons) {
  const now = today();
  return lessons.find(lesson => lesson >= now) || lessons[lessons.length - 1];
}

function shell(active, title, content) {
  const tab = (href, key, label, pt) =>
    `<a href="${href}"${active === key ? ' aria-current="page"' : ''}>${label} <span lang="pt-MZ">${pt}</span></a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#f7f2ea">
<title>${escape(title)} · Bright Path Admin</title>
<link rel="stylesheet" href="/static/admin.css?v=8">
<script src="/static/staff.js?v=6" defer></script>
</head>
<body>
<header class="bar">
  <a class="logo" href="/staff"><img src="/static/bright-path.webp" alt="" width="112" height="84"><span>Bright Path <b>Admin</b></span></a>
  <nav aria-label="Admin">
    ${tab('/staff', 'overview', 'Overview', 'Resumo')}
    ${tab('/staff/attendance', 'attendance', 'Attendance', 'Presenças')}
    ${tab('/staff/students', 'students', 'Students', 'Alunos')}
    ${tab('/staff/groups', 'groups', 'Groups', 'Grupos')}
    ${tab('/staff/scores', 'scores', 'Scores', 'Pontos')}
    ${tab('/staff/email', 'email', 'Email', 'Emails')}
  </nav>
  <a class="excel" href="/staff/workbook.xlsx" download>Excel <span aria-hidden="true">↓</span></a>
</header>
<main class="wrap">
${content}
</main>
<footer class="foot"><a href="/">View the public signup page</a></footer>
</body>
</html>`;
}

function bars(items, total) {
  if (!items.length) return '<p class="empty">No data yet.</p>';
  return `<ul class="bars">${items.map(([label, count]) => `
    <li><span class="bar-label">${escape(label)}</span><span class="bar-count">${count}</span>
    <progress max="${Math.max(total, 1)}" value="${count}">${percent(count, total)}%</progress></li>`).join('')}</ul>`;
}

function tally(rows, key, order) {
  const counts = new Map(order.map(option => [option, 0]));
  for (const row of rows) counts.set(row[key], (counts.get(row[key]) || 0) + 1);
  return [...counts].filter(([, count]) => count > 0 || order.length).sort((a, b) => b[1] - a[1]);
}

function overview(rows, marks, site) {
  const lessons = site.lessons;
  const total = rows.length;
  const now = today();
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const newThisWeek = rows.filter(row => row.created_at && row.created_at >= weekAgo).length;
  const next = lessons.find(lesson => lesson >= now);
  const held = lessons.filter(lesson => lesson < now || [...marks.keys()].some(key => key.endsWith('/' + lesson)));
  let present = 0, absent = 0;
  for (const mark of marks.values()) mark === 'P' ? present++ : absent++;
  const rate = percent(present, present + absent);

  // Attendance by class: one SVG column per lesson (attributes, not inline styles, to respect the CSP).
  const height = 120, width = 100 / lessons.length;
  const columns = lessons.map((lesson, i) => {
    const count = rows.filter(row => marks.get(`${row.id}/${lesson}`) === 'P').length;
    const h = total ? Math.max(count ? 4 : 0, Math.round(height * count / total)) : 0;
    const state = lesson === next ? 'next' : held.includes(lesson) ? 'held' : 'future';
    const x = (i * width + width * 0.2).toFixed(2), w = (width * 0.6).toFixed(2);
    return `<g class="${state}"><title>${short(lesson)}: ${count} present</title>
      <rect class="track" x="${x}" y="0" width="${w}" height="${height}"/>
      <rect class="fill" x="${x}" y="${height - h}" width="${w}" height="${h}"/></g>`;
  }).join('');
  const labels = lessons.map(lesson => `<span class="${lesson === next ? 'next' : ''}">${day(lesson).getUTCDate()}<small>${MONTHS[day(lesson).getUTCMonth()]}</small></span>`).join('');

  const followUp = rows
    .map(row => ({row, missed: lessons.filter(lesson => marks.get(`${row.id}/${lesson}`) === 'F').length}))
    .filter(item => item.missed >= 2)
    .sort((a, b) => b.missed - a.missed)
    .slice(0, 8);
  const latest = rows.filter(row => row.created_at).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);
  const locations = new Map();
  for (const row of rows) {
    const place = row.location.trim().replace(/\s+/g, ' ');
    const key = place.toLowerCase();
    const entry = locations.get(key) || [place, 0];
    entry[1]++;
    locations.set(key, entry);
  }
  const hour = maputo().getUTCHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return `
  <section class="intro">
    <p class="eyebrow">${long(now)}</p>
    <h1>${greeting}.</h1>
    <p class="lead">${total ? `${plural(total, 'student')} signed up for the Thanksgiving English classes.` : 'No signups yet. Share the signup link to get started.'}</p>
  </section>

  <section class="kpis" aria-label="Key numbers">
    <article><span>Registered <i lang="pt-MZ">Inscritos</i></span><b>${total}</b><small>${newThisWeek ? `+${newThisWeek} this week` : 'None new this week'}</small></article>
    <article><span>Next class <i lang="pt-MZ">Próxima aula</i></span><b>${next ? short(next) : 'Done'}</b><small>${next ? relative(next) : 'All 12 classes held'}</small></article>
    <article><span>Attendance <i lang="pt-MZ">Presença</i></span><b>${present + absent ? rate + '%' : '—'}</b><small>${present + absent ? `${present} present · ${absent} absent` : 'No marks yet'}</small></article>
    <article><span>Classes held <i lang="pt-MZ">Aulas dadas</i></span><b>${held.length}<em>/${lessons.length}</em></b><small><progress max="${lessons.length}" value="${held.length}"></progress></small></article>
  </section>

  <section class="grid">
    <article class="card span-2">
      <header><h2>Attendance by class</h2><a href="/staff/attendance">Mark attendance →</a></header>
      <svg class="columns" viewBox="0 0 100 ${height}" preserveAspectRatio="none" role="img" aria-label="Students present at each of the 12 classes">${columns}</svg>
      <div class="col-labels" aria-hidden="true">${labels}</div>
      <p class="legend"><span class="key held"></span>Present <span class="key next"></span>Next class <span class="key future"></span>Upcoming</p>
    </article>
    <article class="card">
      <header><h2>English level</h2></header>
      ${bars(tally(rows, 'level', site.options.level), total)}
    </article>
    <article class="card">
      <header><h2>Occupation</h2></header>
      ${bars(tally(rows, 'occupation', site.options.occupation).filter(([, n]) => n), total)}
    </article>
    <article class="card">
      <header><h2>Business idea</h2></header>
      ${bars(tally(rows, 'business', site.options.business), total)}
    </article>
    <article class="card">
      <header><h2>Top locations</h2></header>
      ${bars([...locations.values()].sort((a, b) => b[1] - a[1]).slice(0, 6), total)}
    </article>
    <article class="card">
      <header><h2>Latest signups</h2><a href="/staff/students">All →</a></header>
      ${latest.length ? `<ul class="people">${latest.map(row => `
        <li><span class="avatar" aria-hidden="true">${escape(row.name.trim()[0] || '?')}</span>
        <span><b>${escape(row.name)}</b><small>${escape(row.location)} · ${when(row.created_at)}</small></span></li>`).join('')}</ul>`
        : '<p class="empty">New signups will appear here.</p>'}
    </article>
    <article class="card">
      <header><h2>Follow up</h2><small>2+ absences</small></header>
      ${followUp.length ? `<ul class="people">${followUp.map(({row, missed}) => `
        <li><span class="avatar warn" aria-hidden="true">${missed}</span>
        <span><b>${escape(row.name)}</b><small>Missed ${plural(missed, 'class', 'classes')}</small></span>
        <a class="wa" href="${whatsappLink(row.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a></li>`).join('')}</ul>`
        : '<p class="empty">Nobody has missed two classes. 🎉</p>'}
    </article>
  </section>`;
}

function attendance(everyone, marks, site, requested, groups, groupFilter) {
  const group = groups.find(g => String(g.id) === groupFilter);
  const rows = group ? everyone.filter(row => row.group_id === group.id) : everyone;
  const lessons = site.lessons;
  const selected = lessons.includes(requested) ? requested : currentLesson(lessons);
  const now = today();
  const counts = {P: 0, F: 0};
  for (const row of rows) {
    const mark = marks.get(`${row.id}/${selected}`);
    if (mark) counts[mark]++;
  }
  const unmarked = rows.length - counts.P - counts.F;
  const chips = lessons.map(lesson => {
    const marked = rows.some(row => marks.has(`${row.id}/${lesson}`));
    const classes = [lesson === now ? 'today' : '', marked ? 'marked' : '', lesson < now ? 'past' : ''].filter(Boolean).join(' ');
    return `<a class="chip ${classes}" href="/staff/attendance?lesson=${lesson}${group ? '&group=' + group.id : ''}"${lesson === selected ? ' aria-current="date"' : ''}>
      <small>${DAYS[day(lesson).getUTCDay()]}</small><b>${day(lesson).getUTCDate()}</b><small>${MONTHS[day(lesson).getUTCMonth()]}</small></a>`;
  }).join('');
  const total = Math.max(rows.length, 1);
  const list = rows.map(row => {
    const mark = marks.get(`${row.id}/${selected}`) || '';
    const attended = lessons.filter(lesson => marks.get(`${row.id}/${lesson}`) === 'P').length;
    const pressed = value => `aria-pressed="${mark === value}"`;
    return `<li class="row${mark ? ' is-' + mark : ''}" id="student-${row.id}" data-name="${escape(row.name.toLowerCase())}" data-attended="${attended}">
      <div class="who"><b>${escape(row.name)}</b><small>${row.group ? `${escape(row.group)} · ` : ''}${escape(row.level)} · <span class="attended">${attended}</span>/${lessons.length} classes</small></div>
      <form class="mark" method="post" action="/staff">
        <input type="hidden" name="student" value="${row.id}"><input type="hidden" name="lesson" value="${selected}">
        <div class="segmented"><button name="mark" value="P" ${pressed('P')}>Present</button><button name="mark" value="F" ${pressed('F')}>Absent</button></div>
        <button class="clear" name="mark" value="clear" aria-label="Clear mark for ${escape(row.name)}" title="Clear">×</button>
      </form></li>`;
  }).join('');

  return `
  <section class="intro row-intro">
    <div><p class="eyebrow">Attendance · Presenças</p><h1>${long(selected)}</h1>
    <p class="lead">${relative(selected)} · Class ${lessons.indexOf(selected) + 1} of ${lessons.length}</p></div>
  </section>
  <nav class="chips" aria-label="Class dates">${chips}</nav>
  <section class="card tally" aria-live="polite">
    <div class="tally-nums">
      <p class="present"><b data-count="P">${counts.P}</b> Present</p>
      <p class="absent"><b data-count="F">${counts.F}</b> Absent</p>
      <p><b data-count="U">${unmarked}</b> Unmarked</p>
    </div>
    <svg class="stack" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
      <rect class="track" width="100" height="8" rx="4"/>
      <rect class="p" data-bar="P" width="${100 * counts.P / total}" height="8"/>
      <rect class="f" data-bar="F" x="${100 * counts.P / total}" width="${100 * counts.F / total}" height="8"/>
    </svg>
  </section>
  ${rows.length ? `
  <div class="toolbar">
    <label class="search"><span class="sr">Search students</span><input type="search" placeholder="Search by name… (Procurar)" data-filter=".row" autocomplete="off"></label>
    ${groups.length ? `<form class="group-filter" method="get" action="/staff/attendance"><input type="hidden" name="lesson" value="${selected}">
      <label class="sr" for="group-filter">Show group</label>
      <select id="group-filter" name="group" data-autosubmit><option value="">All groups</option>${groups.map(g => `<option value="${g.id}"${g === group ? ' selected' : ''}>${escape(g.name)}</option>`).join('')}</select>
      <button class="ghost small go">Show</button></form>` : ''}
    <form method="post" action="/staff" data-confirm="Mark everyone still unmarked as absent for ${short(selected)}?">
      <input type="hidden" name="lesson" value="${selected}"><input type="hidden" name="student" value="0">
      <button class="ghost" name="mark" value="fill-absent">Mark unmarked as absent</button>
    </form>
  </div>
  <ul class="roster" data-lessons="${lessons.length}">${list}</ul>
  <p class="empty hidden" data-empty>No students match that search.</p>`
  : '<p class="empty card">No students have signed up yet.</p>'}`;
}

function students(rows, marks, site, query, done) {
  const lessons = site.lessons;
  const q = (query || '').trim().toLowerCase();
  const shown = q ? rows.filter(row => [row.name, row.location, row.whatsapp, row.email].some(v => v.toLowerCase().includes(q))) : rows;
  const items = shown.map(row => {
    const attended = lessons.filter(lesson => marks.get(`${row.id}/${lesson}`) === 'P').length;
    const missed = lessons.filter(lesson => marks.get(`${row.id}/${lesson}`) === 'F').length;
    const info = [
      ['Email', row.email || '—'], ['Group', row.group || 'Unassigned'], ['Status', row.status === 'dropped' ? 'Dropped out' : 'Active'], ['Occupation', row.occupation], ['Business idea', row.business],
      ['Goals', row.goals || '—'], ['Signed up', row.created_at ? when(row.created_at) : '—'], ['Absences', missed],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${escape(v)}</dd>`).join('');
    return `<li class="student" data-name="${escape([row.name, row.location, row.whatsapp, row.email].join(' ').toLowerCase())}">
      <details>
        <summary>
          <span class="avatar" aria-hidden="true">${escape(row.name.trim()[0] || '?')}</span>
          <span class="who"><b>${escape(row.name)}</b><small>${escape(row.location)} · ${escape(row.level)}${row.group ? ` · ${escape(row.group)}` : ''}</small></span>${row.status === 'dropped' ? '<span class="tag-dropped">Dropped</span>' : ''}
          <span class="att"><progress max="${lessons.length}" value="${attended}"></progress><small>${attended}/${lessons.length}</small></span>
        </summary>
        <div class="more">
          <dl>${info}</dl>
          <div class="actions-row">
            <a class="wa" href="${whatsappLink(row.whatsapp)}" target="_blank" rel="noopener">WhatsApp ${escape(row.whatsapp)}</a>
            <a class="ghost small" href="/staff/students/${row.id}/edit">Edit <span lang="pt-MZ">· Editar</span></a>
            <form method="post" action="/staff/students/${row.id}/delete" data-confirm="Delete ${escape(row.name)}? This also removes their attendance and cannot be undone.">
              <button class="danger small">Delete <span lang="pt-MZ">· Apagar</span></button>
            </form>
          </div>
        </div>
      </details>
    </li>`;
  }).join('');
  const flash = {
    added: 'Student added. (Aluno adicionado.)',
    updated: 'Student updated. (Aluno atualizado.)',
    deleted: 'Student deleted. They are no longer in the Excel file. (Aluno apagado.)',
  }[done];
  return `
  ${flash ? `<p class="flash" role="status">${flash}</p>` : ''}
  <section class="intro row-intro">
    <div><p class="eyebrow">Students · Alunos</p><h1>${plural(rows.length, 'student')}</h1>
    <p class="lead">Tap a name to see details, edit, delete or message them on WhatsApp.</p></div>
    <a class="excel add" href="/staff/students/new">+ Add student <span lang="pt-MZ">· Adicionar</span></a>
  </section>
  <form class="toolbar" method="get" action="/staff/students">
    <label class="search"><span class="sr">Search students</span><input type="search" name="q" value="${escape(query || '')}" placeholder="Search name, city or number… (Procurar)" data-filter=".student" autocomplete="off"></label>
  </form>
  ${shown.length ? `<ul class="students">${items}</ul>` : ''}
  <p class="empty${shown.length ? ' hidden' : ''}" data-empty>${rows.length ? 'No students match that search.' : 'No students have signed up yet.'}</p>`;
}

function studentForm(fields, field, values, errors, id) {
  const editing = Boolean(id);
  const action = editing ? `/staff/students/${id}/edit` : '/staff/students/new';
  const notice = Object.keys(errors).length
    ? '<p class="notice" role="alert">Check the marked fields and try again. (Revê os campos assinalados.)</p>' : '';
  return `
  <section class="intro">
    <p class="eyebrow"><a href="/staff/students">← Students</a></p>
    <h1>${editing ? `Edit ${escape(values.name || 'student')}` : 'Add a student'}</h1>
    <p class="lead">${editing ? 'Changes appear in the dashboard and the Excel file straight away.' : 'Use this for students who sign up by phone or in person.'}</p>
  </section>
  <form class="card student-form" method="post" action="${action}">
    ${notice}
    <div class="fields">${fields.map(key => field(key, values, errors)).join('')}</div>
    <div class="form-actions">
      <a class="ghost" href="/staff/students">Cancel</a>
      <button class="excel">${editing ? 'Save changes' : 'Add student'}</button>
    </div>
  </form>`;
}

// Staff actions must come from this site's own pages. Browsers mark that with
// Sec-Fetch-Site; older ones only send Origin (which is "null" under strict referrer policies).
function sameSite(request, url) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site) return site === 'same-origin';
  return request.headers.get('Origin') === url.origin;
}

function blocked(response) {
  return response('This action must be done from the Bright Path admin pages. Go back, refresh the page and try again.', 403, {'Content-Type': 'text/plain; charset=utf-8'});
}

export async function admin(request, url, env, {site, fields, response, formData, field, validate}) {
  const db = env.DB;
  const html = body => response(body);
  const absent = await absence(request, url, env, {shell, response, formData, sameSite, blocked, site});
  if (absent) return absent;
  const team = await teammail(request, url, env, {shell, response, formData, sameSite, blocked});
  if (team) return team;
  const mail = await outbox(request, url, env, {shell, response, formData, sameSite, blocked, site});
  if (mail) return mail;
  const grouped = await groupsRoute(request, url, env, {shell, response, formData, sameSite, blocked, site});
  if (grouped) return grouped;
  const scored = await scoresRoute(request, url, env, {shell, response, formData, sameSite, blocked, site});
  if (scored) return scored;

  if (request.method === 'POST' && url.pathname === '/staff') {
    if (!sameSite(request, url)) return blocked(response);
    const form = await formData(request, 2000);
    const student = Number(form?.get('student'));
    const lesson = form?.get('lesson');
    const mark = form?.get('mark');
    if (!site.lessons.includes(lesson)) return response(null, 400);
    if (mark === 'fill-absent') {
      await db.prepare(`INSERT INTO attendance (student, lesson, mark)
        SELECT id, ?, 'F' FROM registrations WHERE status <> 'dropped' AND id NOT IN (SELECT student FROM attendance WHERE lesson = ?)`)
        .bind(lesson, lesson).run();
      return response(null, 303, {Location: `/staff/attendance?lesson=${lesson}`});
    }
    if (!Number.isSafeInteger(student) || student <= 0 || !['P', 'F', 'clear'].includes(mark)) return response(null, 400);
    if (!await db.prepare('SELECT id FROM registrations WHERE id = ?').bind(student).first()) return response(null, 404);
    if (mark === 'clear') {
      await db.prepare('DELETE FROM attendance WHERE student = ? AND lesson = ?').bind(student, lesson).run();
    } else {
      await db.prepare('INSERT INTO attendance VALUES (?, ?, ?) ON CONFLICT(student, lesson) DO UPDATE SET mark=excluded.mark')
        .bind(student, lesson, mark).run();
    }
    if (request.headers.get('Accept')?.includes('application/json')) {
      return response(JSON.stringify({ok: true}), 200, {'Content-Type': 'application/json'});
    }
    return response(null, 303, {Location: `/staff/attendance?lesson=${lesson}#student-${student}`});
  }
  const manage = url.pathname.match(/^\/staff\/students\/(?:new|(\d+)\/(edit|delete))$/);
  if (manage) {
    const id = manage[1] ? Number(manage[1]) : null;
    const existing = id && await db.prepare(`SELECT id, ${fields.join(', ')} FROM registrations WHERE id = ?`).bind(id).first();
    if (id && !existing) return response(null, 303, {Location: '/staff/students'});
    const view = (values, errors, status = 200) =>
      response(shell('students', id ? 'Edit student' : 'Add student', studentForm(fields, field, values, errors, id)), status);

    if (request.method === 'GET') {
      if (manage[2] === 'delete') return response(null, 303, {Location: '/staff/students'});
      return view(existing || {}, {});
    }
    if (request.method !== 'POST') return response(null, 405);
    if (!sameSite(request, url)) return blocked(response);

    if (manage[2] === 'delete') {
      await db.batch([
        db.prepare('DELETE FROM attendance WHERE student = ?').bind(id),
        db.prepare('DELETE FROM email_log WHERE student = ?').bind(id),
        db.prepare('DELETE FROM registrations WHERE id = ?').bind(id),
      ]);
      return response(null, 303, {Location: '/staff/students?done=deleted'});
    }

    const form = await formData(request, 24000);
    if (!form) return view(existing || {}, {name: 'We could not read the form. Try again.'}, 400);
    const values = Object.fromEntries(fields.map(key => [key, (form.get(key) || '').trim()]));
    values.email = values.email.toLowerCase();
    const errors = validate(values);
    if (!errors.email && values.email !== existing?.email) {
      const problem = await checkEmail(values.email);
      if (problem) errors.email = problem;
    }
    const taken = 'Another student already uses this email. (Outro aluno já usa este email.)';
    if (!errors.email) {
      const other = await db.prepare('SELECT id FROM registrations WHERE lower(trim(email)) = ? AND id IS NOT ?').bind(values.email, id).first();
      if (other) errors.email = taken;
    }
    if (Object.keys(errors).length) return view(values, errors, 422);
    try {
      if (id) {
        await db.prepare(`UPDATE registrations SET ${fields.map(key => `${key} = ?`).join(', ')} WHERE id = ?`)
          .bind(...fields.map(key => values[key]), id).run();
      } else {
        await db.prepare(`INSERT INTO registrations (submission, ${fields.join(', ')}, created_at)
          VALUES (?, ${fields.map(() => '?').join(', ')}, ?)`)
          .bind('admin-' + crypto.randomUUID(), ...fields.map(key => values[key]), new Date().toISOString()).run();
      }
    } catch (error) {
      if (/UNIQUE constraint failed/i.test(String(error?.message))) return view(values, {email: taken}, 409);
      throw error;
    }
    return response(null, 303, {Location: `/staff/students?done=${id ? 'updated' : 'added'}`});
  }

  if (request.method !== 'GET') return response(null, 405);

  const [{results: rows}, {results: list}, {results: groups}] = await db.batch([
    db.prepare(`SELECT id, ${fields.join(', ')}, created_at, group_id, status FROM registrations ORDER BY name COLLATE NOCASE, id`),
    db.prepare('SELECT student, lesson, mark FROM attendance'),
    db.prepare('SELECT id, name FROM class_groups ORDER BY id'),
  ]);
  const groupNames = new Map(groups.map(g => [g.id, g.name]));
  for (const row of rows) row.group = groupNames.get(row.group_id) || '';
  const active = rows.filter(row => row.status !== 'dropped');
  const marks = new Map(list.map(({student, lesson, mark}) => [`${student}/${lesson}`, mark]));

  switch (url.pathname) {
    case '/staff/workbook.xlsx':
      return response(workbook([...rows].sort((a, b) => a.id - b.id), marks, site), 200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="Bright-Path-2026.xlsx"',
      });
    case '/staff':
      return html(shell('overview', 'Overview', overview(rows, marks, site)));
    case '/staff/attendance':
      return html(shell('attendance', 'Attendance', attendance(active, marks, site, url.searchParams.get('lesson'), groups, url.searchParams.get('group'))));
    case '/staff/students':
      return html(shell('students', 'Students', students(rows, marks, site, url.searchParams.get('q'), url.searchParams.get('done'))));
    default:
      return response('Not found', 404, {'Content-Type': 'text/plain'});
  }
}
