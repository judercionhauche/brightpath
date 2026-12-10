// Staff email: write the welcome email once, preview it, send a test, then send it
// to every student with their own name. Sending goes through Gmail in small batches;
// email_log remembers who already got which email, so nobody is emailed twice.
import { letter, fill, DEFAULT_SUBJECT, DEFAULT_MESSAGE } from './letter.mjs';
import { smtp, message, SmtpError } from './mailer.mjs';

const BATCH = 10;
const DRAFT_KEY = 'email_draft';
export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export const PAGE_CSP = "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'; connect-src 'self'; frame-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
export const PREVIEW_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https: data:; frame-ancestors 'self'";

export async function loadDraft(db) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(DRAFT_KEY).first();
  try { return {subject: DEFAULT_SUBJECT, message: DEFAULT_MESSAGE, link: '', ...JSON.parse(row?.value || '{}')}; }
  catch { return {subject: DEFAULT_SUBJECT, message: DEFAULT_MESSAGE, link: ''}; }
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
  if (!draft.link) errors.link = 'Add the class link first. (Adiciona o link da aula.)';
  else {
    try {
      const link = new URL(draft.link);
      if (link.protocol !== 'https:') throw new Error();
    } catch { errors.link = 'Paste the full link, starting with https:// (Cola o link completo.)'; }
  }
  if (!draft.subject) errors.subject = 'Write a subject. (Escreve o assunto.)';
  if (!draft.message) errors.message = 'Write the message. (Escreve a mensagem.)';
  return errors;
}

async function stats(db, campaign) {
  const row = await db.prepare(`SELECT
      (SELECT count(*) FROM registrations WHERE email <> '' AND status <> 'dropped') AS total,
      (SELECT count(*) FROM email_log l JOIN registrations r ON r.id = l.student WHERE r.status <> 'dropped' AND l.campaign = ?1 AND l.status = 'sent') AS sent,
      (SELECT count(*) FROM email_log l JOIN registrations r ON r.id = l.student WHERE r.status <> 'dropped' AND l.campaign = ?1 AND l.status = 'failed') AS failed`)
    .bind(campaign).first();
  return {...row, left: row.total - row.sent - row.failed};
}

export const configured = env => Boolean(env.GMAIL_USER && env.GMAIL_APP_PASSWORD);

export function connection(env) {
  return {
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(env.SMTP_PORT) || 465,
    tls: env.SMTP_TLS !== 'off',
    user: env.GMAIL_USER,
    password: String(env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, ''),
  };
}

export function explain(error) {
  if (error instanceof SmtpError && [530, 534, 535].includes(error.code)) {
    return 'Gmail did not accept the app password. Check GMAIL_APP_PASSWORD. (O Gmail recusou a palavra-passe da aplicação.)';
  }
  if (error instanceof SmtpError && error.code === 550 && /daily|limit|quota/i.test(error.message)) {
    return 'Gmail’s daily sending limit was reached. Try again tomorrow; nobody will get the email twice.';
  }
  return `Sending stopped: ${error.message}. Press Send again to continue; nobody will get the email twice.`;
}

function build(draft, student, env, origin, lessons) {
  const mail = letter({name: student.name, subject: draft.subject, message: draft.message, link: draft.link, lessons, origin});
  return message({
    fromName: 'BrightPath Solutions', from: env.GMAIL_USER,
    toName: fill('{name}', {name: student.name}), to: student.email,
    subject: mail.subject, text: mail.text, html: mail.html,
  });
}

// Tabs between the two kinds of email.
export const emailTabs = active => `<nav class="subtabs" aria-label="Email type">
    <a href="/staff/email"${active === 'welcome' ? ' aria-current="page"' : ''}>Welcome email</a>
    <a href="/staff/email/groups"${active === 'groups' ? ' aria-current="page"' : ''}>Group emails <span lang="pt-MZ">· Grupos</span></a>
    <a href="/staff/email/absent"${active === 'absent' ? ' aria-current="page"' : ''}>Absence follow-up <span lang="pt-MZ">· Faltas</span></a>
  </nav>`;

function page(draft, numbers, {errors = {}, flash = '', flashKind = 'ok', test = '', sample, ready}) {
  const err = key => errors[key] ? `<p class="error" id="${key}-error">${escape(errors[key])}</p>` : '';
  const invalid = key => errors[key] ? ` aria-invalid="true" aria-describedby="${key}-error"` : '';
  const done = numbers.total && numbers.left === 0;
  return `
  ${flash ? `<p class="flash${flashKind === 'bad' ? ' bad' : ''}" role="status">${escape(flash)}</p>` : ''}
  <section class="intro row-intro">
    <div><p class="eyebrow">Email · Emails</p><h1>Welcome email</h1>
    <p class="lead">Write it once. Every student gets it with their own name, from ${escape(ready.user || 'the Bright Path Gmail')}.</p></div>
  </section>
  ${emailTabs('welcome')}

  ${ready.ok ? '' : `<section class="card setup" role="note">
    <h2>One step before sending</h2>
    <p>Sending needs the Gmail app password for <b>${escape(ready.user || 'brightpathsolutions58@gmail.com')}</b>. You can write and preview the email now.
    (Falta a palavra-passe da aplicação do Gmail.)</p>
  </section>`}

  <section class="kpis" aria-label="Email progress" data-stats>
    <article><span>Students <i lang="pt-MZ">Alunos</i></span><b data-stat="total">${numbers.total}</b><small>with an email</small></article>
    <article><span>Sent <i lang="pt-MZ">Enviados</i></span><b data-stat="sent">${numbers.sent}</b><small>this subject</small></article>
    <article><span>To send <i lang="pt-MZ">Por enviar</i></span><b data-stat="left">${numbers.left}</b><small>${done ? 'Everyone has it 🎉' : 'not emailed yet'}</small></article>
    <article><span>Failed <i lang="pt-MZ">Falhados</i></span><b data-stat="failed">${numbers.failed}</b><small>address rejected</small></article>
  </section>

  <div class="email-grid">
    <form class="card composer" id="composer" method="post" action="/staff/email/preview" target="preview" data-composer>
      <div class="field">
        <label for="link">Class link <span>· Link da aula</span></label>
        <input id="link" name="link" type="url" inputmode="url" placeholder="https://meet.google.com/abc-defg-hij" value="${escape(draft.link)}"${invalid('link')}>
        <p class="hint">The Google Meet link. It becomes the big “Join the class” button.</p>${err('link')}
      </div>
      <div class="field">
        <label for="subject">Subject <span>· Assunto</span></label>
        <input id="subject" name="subject" maxlength="200" value="${escape(draft.subject)}"${invalid('subject')}>${err('subject')}
      </div>
      <div class="field">
        <label for="message">Message <span>· Mensagem</span></label>
        <textarea id="message" name="message" rows="16"${invalid('message')}>${escape(draft.message)}</textarea>
        <p class="hint">These fill in for each student: <code>{first_name}</code> first name, <code>{name}</code> full name, <code>{link}</code> class link.</p>${err('message')}
      </div>
      <div class="form-actions">
        <button class="ghost" formaction="/staff/email/preview" formtarget="preview" formnovalidate data-preview>Update preview</button>
        <button class="ghost" formaction="/staff/email/save" formtarget="_self" formnovalidate>Save draft</button>
      </div>

      <fieldset class="step">
        <legend><b>1</b> Send yourself a test <span>· Teste</span></legend>
        <div class="inline">
          <label class="sr" for="test">Test email address</label>
          <input id="test" name="test" type="email" placeholder="you@example.com" value="${escape(test)}"${invalid('test')}>
          <button class="ghost" formaction="/staff/email/test" formtarget="_self" formnovalidate${ready.ok ? '' : ' disabled'}>Send test</button>
        </div>
        ${err('test')}
        <p class="hint">Tests don’t count as sent. If the address belongs to a student, the test uses their name.</p>
      </fieldset>

      <fieldset class="step">
        <legend><b>2</b> Send to everyone <span>· Enviar a todos</span></legend>
        <p class="hint">Students who already got an email with this exact subject are skipped, so it is safe to press again.</p>
        <button class="excel send-all" formaction="/staff/email/send" formtarget="_self" formnovalidate data-send-all
          data-confirm="Send this email to ${numbers.left} ${numbers.left === 1 ? 'student' : 'students'} now?"${ready.ok && numbers.left ? '' : ' disabled'}>
          ${done ? 'Everyone has this email' : `Send to ${numbers.left} ${numbers.left === 1 ? 'student' : 'students'}`} <span aria-hidden="true">→</span></button>
        <div class="sending" data-progress hidden>
          <progress max="${numbers.total}" value="${numbers.sent + numbers.failed}"></progress>
          <p data-progress-text aria-live="polite"></p>
        </div>
      </fieldset>
    </form>

    <section class="card preview-card" aria-label="Preview">
      <header><h2>Preview</h2><small>as ${escape(sample)}</small></header>
      <iframe name="preview" title="Email preview" src="/staff/email/preview"></iframe>
    </section>
  </div>`;
}

// Handles /staff/email and /staff/email/*. Returns null for other paths.
export async function outbox(request, url, env, {shell, response, formData, sameSite, blocked, site}) {
  if (url.pathname !== '/staff/email' && !url.pathname.startsWith('/staff/email/')) return null;
  const db = env.DB;
  const action = url.pathname.slice('/staff/email'.length);
  const sampleRow = await db.prepare("SELECT name, email FROM registrations WHERE name <> '' ORDER BY id LIMIT 1").first();
  const sample = fill('{name}', {name: sampleRow?.name || 'Maria Sitoe'});
  const ready = {ok: configured(env), user: env.GMAIL_USER};
  const render = async (draft, extra = {}, status = 200) => response(
    shell('email', 'Email', page(draft, await stats(db, draft.subject), {sample, ready, ...extra})),
    status, {'Content-Security-Policy': PAGE_CSP});
  const preview = draft => response(
    letter({name: sampleRow?.name || 'Maria Sitoe', ...draft, lessons: site.lessons, origin: url.origin}).html
      .replace('<head>', '<head><base target="_blank">'),
    200, {'Content-Security-Policy': PREVIEW_CSP});

  if (request.method === 'GET') {
    if (action === '') return render(await loadDraft(db));
    if (action === '/preview') return preview(await loadDraft(db));
    return response(null, 303, {Location: '/staff/email'});
  }
  if (request.method !== 'POST') return response(null, 405);
  if (!sameSite(request, url)) return blocked(response);
  const form = await formData(request, 40000);
  if (!form) return response('Could not read the form.', 400, {'Content-Type': 'text/plain'});
  const draft = readDraft(form);
  const json = request.headers.get('Accept')?.includes('application/json');
  const reply = (data, status = 200) => response(JSON.stringify(data), status, {'Content-Type': 'application/json'});

  if (action === '/preview') return preview(draft);
  await saveDraft(db, draft);
  if (action === '/save') return render(draft, {flash: 'Draft saved. Your assistant will see it too. (Rascunho guardado.)'});

  const errors = problems(draft);
  if (action === '/test') {
    const test = (form.get('test') || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(test)) errors.test = 'Enter the email address for the test. (Indica o email para o teste.)';
    if (!ready.ok) return render(draft, {test, flash: 'Add the Gmail app password before sending.', flashKind: 'bad'}, 409);
    if (Object.keys(errors).length) return render(draft, {errors, test}, 422);
    const match = await db.prepare('SELECT name FROM registrations WHERE lower(trim(email)) = ?').bind(test).first();
    let mailer;
    try {
      mailer = await smtp(connection(env));
      await mailer.send(test, build(draft, {name: match?.name || sampleRow?.name || 'Maria Sitoe', email: test}, env, url.origin, site.lessons));
    } catch (error) {
      console.error('Test email failed', error);
      return render(draft, {test, flash: explain(error), flashKind: 'bad'}, 502);
    } finally {
      await mailer?.close();
    }
    return render(draft, {test, flash: `Test sent to ${test}. Check the inbox (and the Spam folder). (Teste enviado.)`});
  }

  if (action === '/send') {
    const fail = async (text, status) => json ? reply({error: text, ...await stats(db, draft.subject)}, status)
      : render(draft, {errors, flash: text, flashKind: 'bad'}, status);
    if (!ready.ok) return fail('Add the Gmail app password before sending.', 409);
    if (Object.keys(errors).length) return fail(Object.values(errors)[0], 422);
    const {results: batch} = await db.prepare(`SELECT id, name, email FROM registrations
      WHERE email <> '' AND status <> 'dropped' AND id NOT IN (SELECT student FROM email_log WHERE campaign = ?)
      ORDER BY id LIMIT ?`).bind(draft.subject, BATCH).all();
    const logged = [];
    let sent = 0, failed = 0, stopped = '';
    if (batch.length) {
      let mailer;
      try {
        mailer = await smtp(connection(env));
        for (const student of batch) {
          try {
            await mailer.send(student.email, build(draft, student, env, url.origin, site.lessons));
            logged.push([student.id, 'sent', null]);
            sent++;
          } catch (error) {
            // A rejected address is that student's problem; anything else stops the batch.
            if (error instanceof SmtpError && [550, 551, 553].includes(error.code) && !/daily|limit|quota/i.test(error.message)) {
              logged.push([student.id, 'failed', error.message.slice(0, 300)]);
              failed++;
            } else throw error;
          }
        }
      } catch (error) {
        console.error('Bulk email stopped', error);
        stopped = explain(error);
      } finally {
        await mailer?.close();
        const now = new Date().toISOString();
        if (logged.length) {
          await db.batch(logged.map(([student, status, detail]) => db.prepare(`INSERT INTO email_log (student, campaign, status, detail, sent_at)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT(student, campaign) DO NOTHING`).bind(student, draft.subject, status, detail, now)));
        }
      }
    }
    const numbers = await stats(db, draft.subject);
    if (json) return reply({...numbers, batchSent: sent, batchFailed: failed, error: stopped || null}, stopped ? 502 : 200);
    const flash = stopped || (numbers.left
      ? `Sent ${sent} in this batch. ${numbers.left} left: press Send again to continue.`
      : `Done! The email went to all ${numbers.sent} students.${numbers.failed ? ` ${numbers.failed} ${numbers.failed === 1 ? 'address was' : 'addresses were'} rejected.` : ''}`);
    return render(draft, {flash, flashKind: stopped ? 'bad' : 'ok'}, stopped ? 502 : 200);
  }
  return response(null, 404);
}
