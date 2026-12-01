import site from './generated.mjs';
import { workbook } from './workbook.mjs';

const fields = Object.keys(site.fields);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function response(body, status = 200, headers = {}) {
  return new Response(body, {status, headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    ...headers,
  }});
}

function page(content, status = 200, staff = false) {
  return response(site.template.replace('$layout', staff ? 'layout staff-layout' : 'layout').replace('$content', () => content), status);
}

const HINTS = {
  name: 'Write it exactly as it should appear on your certificate.',
  whatsapp: 'Include your country code, e.g. +258.',
};
const OPTIONAL = ['email', 'goals'];

function field(key, values, errors) {
  const [label, limit] = site.fields[key];
  const value = escape(values[key] || '');
  const optional = OPTIONAL.includes(key);
  const hint = HINTS[key];
  const described = [hint && `${key}-hint`, errors[key] && `${key}-error`].filter(Boolean);
  let attrs = `id="${key}" name="${key}"${optional ? '' : ' required'}`;
  if (described.length) attrs += ` aria-describedby="${described.join(' ')}"`;
  if (errors[key]) attrs += ' aria-invalid="true"';
  let control;
  if (site.options[key]) {
    const options = ['<option value="">Choose… (Escolhe…)</option>',
      ...site.options[key].map((option, i) => `<option value="${escape(option)}"${values[key] === option ? ' selected' : ''}>${escape(site.englishOptions[key][i])} (${escape(option)})</option>`)];
    control = `<select ${attrs}>${options.join('')}</select>`;
  } else if (key === 'goals') {
    control = `<textarea ${attrs} maxlength="${limit}" placeholder="Example: I want to practise for job interviews.">${value}</textarea>`;
  } else {
    const kind = {whatsapp: 'tel', email: 'email'}[key] || 'text';
    const autocomplete = {name: 'name', whatsapp: 'tel', email: 'email', location: 'address-level2'}[key];
    control = `<input ${attrs} type="${kind}" autocomplete="${autocomplete}" maxlength="${limit}" value="${value}">`;
  }
  const marker = optional ? ' <span>· Optional</span>' : '';
  const translation = `<span class="translation" lang="pt-MZ">(${label.trim()}${optional ? ', opcional' : ''})</span>`;
  const layout = ['name', 'goals'].includes(key) ? 'wide' : '';
  const hintHtml = hint ? `<p class="hint" id="${key}-hint">${hint}</p>` : '';
  const errorHtml = errors[key] ? `<p class="error" id="${key}-error">${escape(errors[key])}</p>` : '';
  return `<div class="${layout}"><label for="${key}">${site.englishLabels[key]}${marker}${translation}</label>${control}${hintHtml}${errorHtml}</div>`;
}

function signupForm(values = {}, errors = {}, id = crypto.randomUUID(), notice = '') {
  if (Object.keys(errors).length && !notice) {
    notice = 'Check the marked fields and try again. (Revê os campos assinalados e envia novamente.)';
  }
  const feedback = notice ? `<p class="notice" role="alert">${escape(notice)}</p>` : '';
  return `
    <h2 id="inscricao">Sign up for free</h2>
    <p class="subheading" lang="pt-MZ">(Inscreve-te grátis)</p>
    <p class="intro">Fill in the form to join the classes. <span class="translation" lang="pt-MZ">(Preenche o formulário para participar.)</span></p>
    ${feedback}
    <form action="/inscrever#inscricao" method="post">
      <input type="hidden" name="submission" value="${escape(id)}">
      <fieldset><legend><b>1</b> About you <span lang="pt-MZ">(Sobre ti)</span></legend>
        <div class="fields">${fields.slice(0, 4).map(key => field(key, values, errors)).join('')}</div></fieldset>
      <fieldset><legend><b>2</b> Your learning <span lang="pt-MZ">(A tua aprendizagem)</span></legend>
        <div class="fields">${fields.slice(4).map(key => field(key, values, errors)).join('')}</div></fieldset>
      <div class="actions">
        <p class="hint">We use your details for registration, class updates and your certificate. <span class="translation" lang="pt-MZ">(Usamos os teus dados para a inscrição, avisos e certificado.)</span></p>
        <button type="submit">Sign up <small lang="pt-MZ">(Inscrever-me)</small></button>
      </div>
    </form>`;
}

function validate(values) {
  const errors = {};
  for (const key of fields) {
    const value = values[key];
    const limit = site.fields[key][1];
    if (!value && !OPTIONAL.includes(key)) errors[key] = 'Fill in this field. (Preenche este campo.)';
    else if (value.length > limit || value.includes('\0')) errors[key] = 'Check the text in this field. (Revê o texto deste campo.)';
    else if (site.options[key] && !site.options[key].includes(value)) errors[key] = 'Choose one of the options. (Seleciona uma das opções.)';
  }
  const phone = values.whatsapp.replace(/[\s().-]/g, '');
  if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) errors.whatsapp = 'Enter a valid WhatsApp number. (Indica um número de WhatsApp válido.)';
  if (values.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) errors.email = 'Enter a valid email address. (Indica um endereço de email válido.)';
  return errors;
}

async function formData(request, limit) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return null;
  if (Number(request.headers.get('Content-Length')) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '', size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, {stream: true});
  }
  return new URLSearchParams(text + decoder.decode());
}

async function register(request, db) {
  const form = await formData(request, 24000);
  const id = form?.get('submission');
  if (!id || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    return page(signupForm({}, {}, undefined, 'We could not read the form. Try again. (Não foi possível ler o formulário. Tenta novamente.)'), 400);
  }
  const values = Object.fromEntries(fields.map(key => [key, (form.get(key) || '').trim()]));
  const errors = validate(values);
  if (Object.keys(errors).length) return page(signupForm(values, errors, id), 422);
  try {
    await db.prepare(`INSERT INTO registrations (submission, ${fields.join(', ')})
      VALUES (?, ${fields.map(() => '?').join(', ')}) ON CONFLICT(submission) DO NOTHING`)
      .bind(id, ...fields.map(key => values[key])).run();
  } catch {
    return page(signupForm(values, {}, id, 'We could not save your signup. Try again. (Não foi possível guardar a inscrição. Tenta novamente.)'), 503);
  }
  return response(null, 303, {Location: '/confirmacao#inscricao'});
}

async function authorized(request, secret) {
  const header = request.headers.get('Authorization') || '';
  if (!/^basic /i.test(header)) return false;
  let user;
  try { user = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6).trim()), c => c.charCodeAt(0))); } catch { return false; }
  const encoder = new TextEncoder();
  const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
  const [left, right] = await Promise.all([digest(user), digest(`staff:${secret}`)]);
  return crypto.subtle.timingSafeEqual(left, right);
}

async function staff(request, url, env) {
  if (!env.BRIGHTPATH_STAFF_PASSCODE || env.BRIGHTPATH_STAFF_PASSCODE.length < 12) {
    return page('<h2 id="inscricao">Staff access is closed</h2>', 503, true);
  }
  if (!await authorized(request, env.BRIGHTPATH_STAFF_PASSCODE)) {
    return response('Staff access only.', 401, {
      'Content-Type': 'text/plain', 'WWW-Authenticate': 'Basic realm="Bright Path Staff", charset="UTF-8"',
    });
  }
  const db = env.DB;
  if (request.method === 'POST' && url.pathname === '/staff') {
    if (request.headers.get('Origin') !== url.origin) return response(null, 403);
    const form = await formData(request, 2000);
    const student = Number(form?.get('student'));
    const lesson = form?.get('lesson');
    const mark = form?.get('mark');
    if (!Number.isSafeInteger(student) || student <= 0 || !site.lessons.includes(lesson) || !['P', 'F', 'clear'].includes(mark)) return response(null, 400);
    if (!await db.prepare('SELECT id FROM registrations WHERE id = ?').bind(student).first()) return response(null, 404);
    if (mark === 'clear') {
      await db.prepare('DELETE FROM attendance WHERE student = ? AND lesson = ?').bind(student, lesson).run();
    } else {
      await db.prepare('INSERT INTO attendance VALUES (?, ?, ?) ON CONFLICT(student, lesson) DO UPDATE SET mark=excluded.mark').bind(student, lesson, mark).run();
    }
    return response(null, 303, {Location: `/staff?lesson=${lesson}#student-${student}`});
  }
  if (request.method !== 'GET') return response(null, 405);
  const [{results: rows}, {results: attendance}] = await db.batch([
    db.prepare(`SELECT id, ${fields.join(', ')} FROM registrations ORDER BY id`),
    db.prepare('SELECT student, lesson, mark FROM attendance'),
  ]);
  const marks = new Map(attendance.map(({student, lesson, mark}) => [`${student}/${lesson}`, mark]));
  if (url.pathname === '/staff/workbook.xlsx') {
    return response(workbook(rows, marks, site), 200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="Bright-Path-2026.xlsx"',
    });
  }

  const requested = url.searchParams.get('lesson');
  const selected = site.lessons.includes(requested) ? requested : site.lessons[0];
  const dateLabel = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
  const options = site.lessons.map(lesson => `<option value="${lesson}" ${lesson === selected ? 'selected' : ''}>${dateLabel.format(new Date(lesson))}</option>`).join('');
  const tally = {P: 0, F: 0};
  const cards = rows.map(row => {
    const present = site.lessons.filter(lesson => marks.get(`${row.id}/${lesson}`) === 'P').length;
    const mark = marks.get(`${row.id}/${selected}`) || '';
    if (mark) tally[mark] += 1;
    const current = {P: 'Present', F: 'Absent'}[mark] || 'Unmarked';
    const pressed = value => ` aria-pressed="${mark === value}"`;
    const data = fields.slice(1).map(key => `<dt>${escape(site.fields[key][0])}</dt><dd>${escape(row[key]) || '—'}</dd>`).join('');
    return `<article class="student${mark ? ' is-' + mark : ''}" id="student-${row.id}">
      <div><h3>${escape(row.name)}</h3><p>${current} for this class · ${present} / ${site.lessons.length} classes attended</p></div>
      <details><summary>Registration details</summary><dl>${data}</dl></details>
      <form method="post" action="/staff">
      <input type="hidden" name="student" value="${row.id}">
      <input type="hidden" name="lesson" value="${selected}">
      <button name="mark" value="P"${pressed('P')}>Present</button><button name="mark" value="F"${pressed('F')}>Absent</button><button name="mark" value="clear">Clear</button>
      </form></article>`;
  }).join('');
  const unmarked = rows.length - tally.P - tally.F;
  return page(`<div class="staff-head"><div><h2 id="inscricao">Staff dashboard</h2><p class="subheading" lang="pt-MZ">(Área da equipa)</p></div>
    <a class="button" href="/staff/workbook.xlsx">Download Excel</a></div>
    <ul class="stats" aria-label="Summary for ${dateLabel.format(new Date(selected))}">
      <li><b>${rows.length}</b><span>Registered</span></li>
      <li class="present"><b>${tally.P}</b><span>Present</span></li>
      <li class="absent"><b>${tally.F}</b><span>Absent</span></li>
      <li><b>${unmarked}</b><span>Unmarked</span></li>
    </ul>
    <form class="lesson-picker" method="get" action="/staff"><label for="lesson">Class date (Data da aula)</label>
    <select id="lesson" name="lesson">${options}</select><button type="submit">View class</button></form>
    ${cards || '<p>No registrations yet.</p>'}`, 200, true);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === '/staff' || path === '/staff/workbook.xlsx') return await staff(request, url, env);
      if (path === '/inscrever' && request.method === 'POST') return await register(request, env.DB);
      if (request.method === 'GET') {
        if (path === '/') return page(signupForm());
        if (path === '/confirmacao') return response(site.confirmation);
        if (['/static/site.css', '/static/bright-path.webp', '/static/graduation.webp'].includes(path)) {
          url.pathname = path.slice('/static'.length);
          return env.ASSETS.fetch(new Request(url, request));
        }
      }
      return page('<h2 id="inscricao">Page unavailable <small lang="pt-MZ">(Página indisponível)</small></h2><p><a href="/">Back to home <small lang="pt-MZ">(Voltar ao início)</small></a></p>', 404);
    } catch (error) {
      console.error('Request failed', path, error);
      return page('<h2 id="inscricao">Please try again</h2><p><a href="/">Back to home</a></p>', 503);
    }
  },
};
