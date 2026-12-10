// Absence follow-up: pick a class, and every active student marked absent for it gets
// a personal "we missed you" email naming their group and teammates. email_log
// (campaign "absence:<class date>") keeps it to one follow-up per student per class,
// so pressing Send again only reaches students marked absent since.
import { absenceLetter, ABSENT_SUBJECT, ABSENT_MESSAGE, fill } from './letter.mjs';
import { smtp, message, SmtpError } from './mailer.mjs';
import { escape, PAGE_CSP, PREVIEW_CSP, loadDraft as loadWelcome, configured, connection, explain, emailTabs } from './outbox.mjs';

const BATCH = 10;
const DRAFT_KEY = 'absence_email_draft';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const campaignOf = lesson => 'absence:' + lesson;
const label = (lesson, lessons) => {
  const d = new Date(lesson + 'T00:00:00Z');
  return `Class ${lessons.indexOf(lesson) + 1} · ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

async function loadDraft(db) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(DRAFT_KEY).first();
  let saved = {};
  try { saved = JSON.parse(row?.value || '{}'); } catch {}
  const link = saved.link ?? (await loadWelcome(db)).link ?? '';
  return {subject: ABSENT_SUBJECT, message: ABSENT_MESSAGE, ...saved, link};
}

const saveDraft = (db, draft) => db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(DRAFT_KEY, JSON.stringify(draft)).run();

function readDraft(form) {
  return {
    subject: (form.get('subject') || '').trim().slice(0, 200),
    message: (form.get('message') || '').replace(/\r\n/g, '\n').trim().slice(0, 8000),
    link: (form.get('link') || '').trim().slice(0, 500),
  };
}

function problems(draft) {
  const errors = {};
  if (draft.link) {
    try { if (new URL(draft.link).protocol !== 'https:') throw new Error(); }
    catch { errors.link = 'Paste the full link, starting with https:// (Cola o link completo.)'; }
  }
  if (!draft.subject) errors.subject = 'Write a subject. (Escreve o assunto.)';
  if (!draft.message) errors.message = 'Write the message. (Escreve a mensagem.)';
  return errors;
}

// Classes that have absences, newest first.
async function classes(db, lessons) {
  const {results} = await db.prepare(`SELECT a.lesson, count(*) AS n FROM attendance a JOIN registrations r ON r.id = a.student
    WHERE a.mark = 'F' AND r.status <> 'dropped' GROUP BY a.lesson`).all();
  return results.filter(r => lessons.includes(r.lesson)).sort((a, b) => b.lesson.localeCompare(a.lesson));
}

// Absent students for one class, with their group, teammates and email status.
async function absentees(db, lesson) {
  const [{results: absent}, {results: everyone}, {results: log}] = await db.batch([
    db.prepare(`SELECT r.id, r.name, r.email, r.group_id, g.name AS grp FROM attendance a
      JOIN registrations r ON r.id = a.student LEFT JOIN class_groups g ON g.id = r.group_id
      WHERE a.lesson = ? AND a.mark = 'F' AND r.status <> 'dropped' ORDER BY r.name COLLATE NOCASE`).bind(lesson),
    db.prepare("SELECT id, name, group_id FROM registrations WHERE status <> 'dropped' AND group_id IS NOT NULL ORDER BY name COLLATE NOCASE"),
    db.prepare('SELECT student, status FROM email_log WHERE campaign = ?').bind(campaignOf(lesson)),
  ]);
  const logged = new Map(log.map(row => [row.student, row.status]));
  for (const s of absent) {
    s.teammates = everyone.filter(o => o.group_id && o.group_id === s.group_id && o.id !== s.id).map(o => o.name);
    s.state = !s.email ? 'none' : logged.get(s.id) || 'todo';
  }
  return absent;
}

function stats(list) {
  const reach = list.filter(s => s.email);
  const sent = reach.filter(s => s.state === 'sent').length;
  const failed = reach.filter(s => s.state === 'failed').length;
  return {total: reach.length, sent, failed, left: reach.length - sent - failed};
}

function letterFor(draft, student, lesson, lessons, origin) {
  return absenceLetter({name: student.name, group: student.grp, teammates: student.teammates, lesson, lessons, ...draft, origin});
}

function build(draft, student, to, env, lesson, lessons, origin) {
  const mail = letterFor(draft, student, lesson, lessons, origin);
  return message({
    fromName: 'BrightPath Solutions', from: env.GMAIL_USER,
    toName: fill('{name}', {name: student.name}), to,
    subject: mail.subject, text: mail.text, html: mail.html,
  });
}

function page(draft, lesson, lessons, options, list, numbers, {errors = {}, flash = '', flashKind = 'ok', test = '', ready}) {
  const err = key => errors[key] ? `<p class="error" id="${key}-error">${escape(errors[key])}</p>` : '';
  const invalid = key => errors[key] ? ` aria-invalid="true" aria-describedby="${key}-error"` : '';
  const done = numbers.total && numbers.left === 0;
  const pick = options.map(o => `<option value="${o.lesson}"${o.lesson === lesson ? ' selected' : ''}>${escape(label(o.lesson, lessons))} — ${o.n} absent</option>`).join('');
  const state = {sent: ['ok', 'Emailed ✓'], failed: ['bad', 'Rejected'], none: ['muted', 'No email'], todo: ['wait', 'To send']};
  const people = list.map(s => `<li><div><b>${escape(s.name)}</b><span>${escape(s.grp || 'No group')}${s.email ? ` · ${escape(s.email)}` : ''}</span></div>
      <em class="state ${state[s.state][0]}">${state[s.state][1]}</em></li>`).join('');
  const who = numbers.left === 1 ? 'student' : 'students';
  return `
  ${flash ? `<p class="flash${flashKind === 'bad' ? ' bad' : ''}" role="status">${escape(flash)}</p>` : ''}
  <section class="intro row-intro">
    <div><p class="eyebrow">Email · Emails</p><h1>Absence follow-up</h1>
    <p class="lead">Everyone marked absent gets a personal “we missed you” email with their group and teammates.</p></div>
  </section>
  ${emailTabs('absent')}

  ${ready.ok ? '' : `<section class="card setup" role="note"><h2>One step before sending</h2>
    <p>Sending needs the Gmail app password for <b>${escape(ready.user || 'brightpathsolutions58@gmail.com')}</b>.</p></section>`}

  ${!options.length ? '<p class="empty card">Nobody is marked absent yet. Mark attendance first, then come back here.</p>' : `
  <form class="class-pick" method="get" action="/staff/email/absent">
    <label for="lesson">Class <span>· Aula</span></label>
    <select id="lesson" name="lesson" data-autosubmit>${pick}</select>
    <button class="ghost small go">Show</button>
  </form>

  <section class="kpis" aria-label="Follow-up progress" data-stats>
    <article><span>Absent <i lang="pt-MZ">Ausentes</i></span><b data-stat="total">${numbers.total}</b><small>with an email</small></article>
    <article><span>Emailed <i lang="pt-MZ">Enviados</i></span><b data-stat="sent">${numbers.sent}</b><small>for this class</small></article>
    <article><span>To send <i lang="pt-MZ">Por enviar</i></span><b data-stat="left">${numbers.left}</b><small>${done ? 'Everyone has it' : 'not emailed yet'}</small></article>
    <article><span>Failed <i lang="pt-MZ">Falhados</i></span><b data-stat="failed">${numbers.failed}</b><small>address rejected</small></article>
  </section>

  <div class="email-grid">
    <form class="card composer" id="composer" method="post" action="/staff/email/absent/preview" target="preview" data-composer>
      <input type="hidden" name="lesson" value="${lesson}">
      <div class="field">
        <label for="link">Class link <span>· Link da aula (optional)</span></label>
        <input id="link" name="link" type="url" inputmode="url" value="${escape(draft.link)}"${invalid('link')}>${err('link')}
      </div>
      <div class="field">
        <label for="subject">Subject <span>· Assunto</span></label>
        <input id="subject" name="subject" maxlength="200" value="${escape(draft.subject)}"${invalid('subject')}>${err('subject')}
      </div>
      <div class="field">
        <label for="message">Message <span>· Mensagem</span></label>
        <textarea id="message" name="message" rows="18"${invalid('message')}>${escape(draft.message)}</textarea>
        <p class="hint">Filled in for each student: <code>{first_name}</code>, <code>{group}</code>, <code>{teammates}</code> (their teammates’ first names), <code>{class}</code> (“first”, “second”…), <code>{class_pt}</code> (“primeira”…), <code>{link}</code>.</p>${err('message')}
      </div>
      <div class="form-actions">
        <button class="ghost" formaction="/staff/email/absent/preview" formtarget="preview" formnovalidate data-preview>Update preview</button>
        <button class="ghost" formaction="/staff/email/absent/save" formtarget="_self" formnovalidate>Save draft</button>
      </div>

      <fieldset class="step">
        <legend><b>1</b> Send yourself a test <span>· Teste</span></legend>
        <div class="inline">
          <label class="sr" for="test">Test email address</label>
          <input id="test" name="test" type="email" placeholder="you@example.com" value="${escape(test)}"${invalid('test')}>
          <button class="ghost" formaction="/staff/email/absent/test" formtarget="_self" formnovalidate${ready.ok && list.length ? '' : ' disabled'}>Send test</button>
        </div>${err('test')}
        <p class="hint">The test uses the first absent student’s details, sent only to you.</p>
      </fieldset>

      <fieldset class="step">
        <legend><b>2</b> Send to everyone absent <span>· Enviar aos ausentes</span></legend>
        <p class="hint">Each student gets one follow-up per class. Students marked absent later get it when you press Send again.</p>
        <button class="excel send-all" formaction="/staff/email/absent/send" formtarget="_self" formnovalidate data-send-all
          data-confirm="Send the absence email to ${numbers.left} ${who} who missed ${escape(label(lesson, lessons))}?"${ready.ok && numbers.left ? '' : ' disabled'}>
          ${done ? 'Everyone absent has this email' : `Send to ${numbers.left} absent ${who}`} <span aria-hidden="true">→</span></button>
        <div class="sending" data-progress hidden>
          <progress max="${numbers.total}" value="${numbers.sent + numbers.failed}"></progress>
          <p data-progress-text aria-live="polite"></p>
        </div>
      </fieldset>
    </form>

    <section class="card preview-card" aria-label="Preview">
      <header><h2>Preview</h2><small>${escape(list[0]?.name || '')}</small></header>
      <iframe name="preview" title="Email preview" src="/staff/email/absent/preview?lesson=${lesson}"></iframe>
    </section>
  </div>

  <section class="card team-status" aria-label="Absent students">
    <h2>Absent from ${escape(label(lesson, lessons))} <span lang="pt-MZ">· Ausentes</span></h2>
    <ul>${people}</ul>
  </section>`}`;
}

// Handles /staff/email/absent and /staff/email/absent/*. Returns null for other paths.
export async function absence(request, url, env, {shell, response, formData, sameSite, blocked, site}) {
  const base = '/staff/email/absent';
  if (url.pathname !== base && !url.pathname.startsWith(base + '/')) return null;
  const db = env.DB;
  const lessons = site.lessons;
  const action = url.pathname.slice(base.length);
  const ready = {ok: configured(env), user: env.GMAIL_USER};
  const options = await classes(db, lessons);
  const choose = value => options.some(o => o.lesson === value) ? value : options[0]?.lesson;

  const render = async (draft, lesson, extra = {}, status = 200) => {
    const list = lesson ? await absentees(db, lesson) : [];
    return response(shell('email', 'Absence follow-up', page(draft, lesson, lessons, options, list, stats(list), {ready, ...extra})),
      status, {'Content-Security-Policy': PAGE_CSP});
  };
  const preview = async (draft, lesson) => {
    const first = lesson ? (await absentees(db, lesson))[0] : null;
    const html = first ? letterFor(draft, first, lesson, lessons, url.origin).html
      : '<!doctype html><p style="font-family:sans-serif;padding:20px">Nobody is marked absent for this class.</p>';
    return response(html.replace('<head>', '<head><base target="_blank">'), 200, {'Content-Security-Policy': PREVIEW_CSP});
  };

  if (request.method === 'GET') {
    const lesson = choose(url.searchParams.get('lesson'));
    if (action === '') return render(await loadDraft(db), lesson);
    if (action === '/preview') return preview(await loadDraft(db), lesson);
    return response(null, 303, {Location: base});
  }
  if (request.method !== 'POST') return response(null, 405);
  if (!sameSite(request, url)) return blocked(response);
  const form = await formData(request, 40000);
  if (!form) return response('Could not read the form.', 400, {'Content-Type': 'text/plain'});
  const draft = readDraft(form);
  const lesson = choose(form.get('lesson'));
  const json = request.headers.get('Accept')?.includes('application/json');
  const reply = (data, status = 200) => response(JSON.stringify(data), status, {'Content-Type': 'application/json'});

  if (action === '/preview') return preview(draft, lesson);
  await saveDraft(db, draft);
  if (action === '/save') return render(draft, lesson, {flash: 'Draft saved. (Rascunho guardado.)'});
  if (!lesson) return render(draft, lesson, {flash: 'Nobody is marked absent yet.', flashKind: 'bad'}, 409);

  const errors = problems(draft);
  if (action === '/test') {
    const test = (form.get('test') || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(test)) errors.test = 'Enter the email address for the test. (Indica o email para o teste.)';
    if (!ready.ok) return render(draft, lesson, {test, flash: 'Add the Gmail app password before sending.', flashKind: 'bad'}, 409);
    if (Object.keys(errors).length) return render(draft, lesson, {errors, test}, 422);
    const sample = (await absentees(db, lesson))[0];
    let mailer;
    try {
      mailer = await smtp(connection(env));
      await mailer.send(test, build(draft, sample, test, env, lesson, lessons, url.origin));
    } catch (error) {
      console.error('Absence test email failed', error);
      return render(draft, lesson, {test, flash: explain(error), flashKind: 'bad'}, 502);
    } finally {
      await mailer?.close();
    }
    return render(draft, lesson, {test, flash: `Test sent to ${test} (as ${sample.name}). Check the inbox and Spam. (Teste enviado.)`});
  }

  if (action === '/send') {
    const campaign = campaignOf(lesson);
    const fail = async (text, status) => json ? reply({error: text, ...stats(await absentees(db, lesson))}, status)
      : render(draft, lesson, {errors, flash: text, flashKind: 'bad'}, status);
    if (!ready.ok) return fail('Add the Gmail app password before sending.', 409);
    if (Object.keys(errors).length) return fail(Object.values(errors)[0], 422);
    const batch = (await absentees(db, lesson)).filter(s => s.state === 'todo').slice(0, BATCH);
    const logged = [];
    let sent = 0, failed = 0, stopped = '';
    if (batch.length) {
      let mailer;
      try {
        mailer = await smtp(connection(env));
        for (const student of batch) {
          try {
            await mailer.send(student.email.trim(), build(draft, student, student.email.trim(), env, lesson, lessons, url.origin));
            logged.push([student.id, 'sent', null]);
            sent++;
          } catch (error) {
            if (error instanceof SmtpError && [550, 551, 553].includes(error.code) && !/daily|limit|quota/i.test(error.message)) {
              logged.push([student.id, 'failed', error.message.slice(0, 300)]);
              failed++;
            } else throw error;
          }
        }
      } catch (error) {
        console.error('Absence email stopped', error);
        stopped = explain(error);
      } finally {
        await mailer?.close();
        const now = new Date().toISOString();
        if (logged.length) {
          await db.batch(logged.map(([student, status, detail]) => db.prepare(`INSERT INTO email_log (student, campaign, status, detail, sent_at)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT(student, campaign) DO NOTHING`).bind(student, campaign, status, detail, now)));
        }
      }
    }
    const numbers = stats(await absentees(db, lesson));
    const doneText = `Done! All ${numbers.total} absent students have the follow-up.` +
      (numbers.failed ? ` ${numbers.failed} ${numbers.failed === 1 ? 'address was' : 'addresses were'} rejected.` : '');
    if (json) return reply({...numbers, batchSent: sent, batchFailed: failed, error: stopped || null, doneText}, stopped ? 502 : 200);
    const flash = stopped || (numbers.left ? `Sent ${sent} in this batch. ${numbers.left} left: press Send again to continue.` : doneText);
    return render(draft, lesson, {flash, flashKind: stopped ? 'bad' : 'ok'}, stopped ? 502 : 200);
  }
  return response(null, 404);
}
