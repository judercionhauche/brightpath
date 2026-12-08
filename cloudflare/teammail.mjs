// Group emails: one email per class group, with every active member in "To" so they
// can reply to each other. The email lists the members with their WhatsApp numbers
// and asks them to make a WhatsApp group, pick a leader and start on a business idea.
// email_log (campaign "group:<subject>") remembers who already got it, so pressing
// Send again only reaches people who joined a group since.
import { teamLetter, TEAM_SUBJECT, TEAM_MESSAGE } from './letter.mjs';
import { smtp, message } from './mailer.mjs';
import { escape, PAGE_CSP, PREVIEW_CSP, loadDraft as loadWelcome, configured, connection, explain, emailTabs } from './outbox.mjs';

const BATCH = 3; // groups per request: about 25 recipients
const DRAFT_KEY = 'group_email_draft';
const campaignOf = subject => 'group:' + subject;

async function loadDraft(db) {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(DRAFT_KEY).first();
  let saved = {};
  try { saved = JSON.parse(row?.value || '{}'); } catch {}
  // The class link defaults to the one in the welcome email.
  const link = saved.link ?? (await loadWelcome(db)).link ?? '';
  return {subject: TEAM_SUBJECT, message: TEAM_MESSAGE, ...saved, link};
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

// Every group with its active members, and who in it already has this email.
async function teams(db, campaign) {
  const [{results: groups}, {results: students}, {results: log}] = await db.batch([
    db.prepare('SELECT id, name FROM class_groups ORDER BY id'),
    db.prepare(`SELECT id, name, whatsapp, email, group_id FROM registrations
      WHERE status <> 'dropped' AND group_id IS NOT NULL ORDER BY name COLLATE NOCASE, id`),
    db.prepare('SELECT student, status FROM email_log WHERE campaign = ?').bind(campaign),
  ]);
  const logged = new Map(log.map(row => [row.student, row.status]));
  return groups.map(group => {
    const members = students.filter(s => s.group_id === group.id);
    const reachable = members.filter(s => s.email);
    return {
      ...group, members,
      pending: reachable.filter(s => !logged.has(s.id)),
      sent: reachable.filter(s => logged.get(s.id) === 'sent').length,
      failed: reachable.filter(s => logged.get(s.id) === 'failed'),
      noEmail: members.filter(s => !s.email),
    };
  }).filter(group => group.members.length);
}

function stats(list) {
  const total = list.filter(g => g.members.some(s => s.email)).length;
  const left = list.filter(g => g.pending.length).length;
  const failed = list.reduce((n, g) => n + g.failed.length, 0);
  return {total, sent: total - left, done: total - left, left, failed};
}

function build(draft, group, to, env, origin) {
  const mail = teamLetter({group: group.name, members: group.members, ...draft, origin});
  return message({
    fromName: 'BrightPath Solutions', from: env.GMAIL_USER, to,
    subject: mail.subject, text: mail.text, html: mail.html,
  });
}

function page(draft, list, numbers, {errors = {}, flash = '', flashKind = 'ok', test = '', pick, ready}) {
  const err = key => errors[key] ? `<p class="error" id="${key}-error">${escape(errors[key])}</p>` : '';
  const invalid = key => errors[key] ? ` aria-invalid="true" aria-describedby="${key}-error"` : '';
  const done = numbers.total && numbers.left === 0;
  const options = list.map(g => `<option value="${g.id}"${g.id === pick?.id ? ' selected' : ''}>${escape(g.name)} (${g.members.length})</option>`).join('');
  const groups = list.map(g => {
    const reach = g.members.filter(s => s.email).length;
    const state = !reach ? ['muted', 'No emails']
      : !g.pending.length ? ['ok', 'Emailed ✓']
      : g.sent ? ['warn', `${g.pending.length} new`] : ['wait', 'Not sent'];
    const notes = [
      g.noEmail.length && `No email: ${g.noEmail.map(s => escape(s.name)).join(', ')}`,
      g.failed.length && `Rejected: ${g.failed.map(s => escape(s.email)).join(', ')}`,
    ].filter(Boolean).map(note => `<small>${note}</small>`).join('');
    return `<li><div><b>${escape(g.name)}</b><span>${g.members.length} people · ${g.sent}/${reach} emailed</span>${notes}</div>
      <em class="state ${state[0]}">${state[1]}</em></li>`;
  }).join('');
  return `
  ${flash ? `<p class="flash${flashKind === 'bad' ? ' bad' : ''}" role="status">${escape(flash)}</p>` : ''}
  <section class="intro row-intro">
    <div><p class="eyebrow">Email · Emails</p><h1>Group emails</h1>
    <p class="lead">One email per group. Everyone in the group is in “To”, so they meet each other and can reply to all.</p></div>
  </section>
  ${emailTabs('groups')}

  ${ready.ok ? '' : `<section class="card setup" role="note">
    <h2>One step before sending</h2>
    <p>Sending needs the Gmail app password for <b>${escape(ready.user || 'brightpathsolutions58@gmail.com')}</b>. You can write and preview the email now.</p>
  </section>`}

  <section class="kpis" aria-label="Group email progress" data-stats>
    <article><span>Groups <i lang="pt-MZ">Grupos</i></span><b data-stat="total">${numbers.total}</b><small>with members</small></article>
    <article><span>Emailed <i lang="pt-MZ">Enviados</i></span><b data-stat="sent">${numbers.sent}</b><small>this subject</small></article>
    <article><span>To send <i lang="pt-MZ">Por enviar</i></span><b data-stat="left">${numbers.left}</b><small>${done ? 'Every group has it 🎉' : 'groups not emailed yet'}</small></article>
    <article><span>Failed <i lang="pt-MZ">Falhados</i></span><b data-stat="failed">${numbers.failed}</b><small>addresses rejected</small></article>
  </section>

  <div class="email-grid">
    <form class="card composer" id="composer" method="post" action="/staff/email/groups/preview" target="preview" data-composer>
      <div class="field">
        <label for="link">Class link <span>· Link da aula (optional)</span></label>
        <input id="link" name="link" type="url" inputmode="url" placeholder="https://meet.google.com/abc-defg-hij" value="${escape(draft.link)}"${invalid('link')}>
        <p class="hint">Taken from the welcome email. Leave it empty to send without the “Join the class” button.</p>${err('link')}
      </div>
      <div class="field">
        <label for="subject">Subject <span>· Assunto</span></label>
        <input id="subject" name="subject" maxlength="200" value="${escape(draft.subject)}"${invalid('subject')}>${err('subject')}
      </div>
      <div class="field">
        <label for="message">Message <span>· Mensagem</span></label>
        <textarea id="message" name="message" rows="16"${invalid('message')}>${escape(draft.message)}</textarea>
        <p class="hint"><code>{group}</code> becomes the group’s name, <code>{link}</code> the class link. The member list with WhatsApp numbers and the class time are added below the message.</p>${err('message')}
      </div>
      <div class="field">
        <label for="group">Preview and test with <span>· Grupo</span></label>
        <select id="group" name="group">${options}</select>
      </div>
      <div class="form-actions">
        <button class="ghost" formaction="/staff/email/groups/preview" formtarget="preview" formnovalidate data-preview>Update preview</button>
        <button class="ghost" formaction="/staff/email/groups/save" formtarget="_self" formnovalidate>Save draft</button>
      </div>

      <fieldset class="step">
        <legend><b>1</b> Send yourself a test <span>· Teste</span></legend>
        <div class="inline">
          <label class="sr" for="test">Test email address</label>
          <input id="test" name="test" type="email" placeholder="you@example.com" value="${escape(test)}"${invalid('test')}>
          <button class="ghost" formaction="/staff/email/groups/test" formtarget="_self" formnovalidate${ready.ok && list.length ? '' : ' disabled'}>Send test</button>
        </div>
        ${err('test')}
        <p class="hint">The test is the selected group’s email, sent only to you. Tests don’t count as sent.</p>
      </fieldset>

      <fieldset class="step">
        <legend><b>2</b> Send to every group <span>· Enviar aos grupos</span></legend>
        <p class="hint">People who already got this subject are skipped. If someone joins a group later, pressing Send again emails only them.</p>
        <button class="excel send-all" formaction="/staff/email/groups/send" formtarget="_self" formnovalidate data-send-all
          data-confirm="Send the group email to ${numbers.left} ${numbers.left === 1 ? 'group' : 'groups'} now? Members will see each other’s email addresses and WhatsApp numbers."${ready.ok && numbers.left ? '' : ' disabled'}>
          ${done ? 'Every group has this email' : `Send to ${numbers.left} ${numbers.left === 1 ? 'group' : 'groups'}`} <span aria-hidden="true">→</span></button>
        <div class="sending" data-progress hidden>
          <progress max="${numbers.total}" value="${numbers.done}"></progress>
          <p data-progress-text aria-live="polite"></p>
        </div>
      </fieldset>
    </form>

    <section class="card preview-card" aria-label="Preview">
      <header><h2>Preview</h2><small>${escape(pick?.name || 'No groups yet')}</small></header>
      <iframe name="preview" title="Email preview" src="/staff/email/groups/preview${pick ? `?group=${pick.id}` : ''}"></iframe>
    </section>
  </div>

  <section class="card team-status" aria-label="Groups">
    <h2>Groups <span lang="pt-MZ">· Grupos</span></h2>
    <ul>${groups || '<li><div><b>No groups yet.</b><span>Make groups on the Groups page first.</span></div></li>'}</ul>
  </section>`;
}

// Handles /staff/email/groups and /staff/email/groups/*. Returns null for other paths.
export async function teammail(request, url, env, {shell, response, formData, sameSite, blocked}) {
  const base = '/staff/email/groups';
  if (url.pathname !== base && !url.pathname.startsWith(base + '/')) return null;
  const db = env.DB;
  const action = url.pathname.slice(base.length);
  const ready = {ok: configured(env), user: env.GMAIL_USER};
  const choose = (list, id) => list.find(g => g.id === Number(id)) || list[0];
  const render = async (draft, extra = {}, status = 200) => {
    const list = await teams(db, campaignOf(draft.subject));
    return response(shell('email', 'Group emails', page(draft, list, stats(list), {ready, pick: choose(list, extra.group), ...extra})),
      status, {'Content-Security-Policy': PAGE_CSP});
  };
  const preview = async (draft, id) => {
    const group = choose(await teams(db, campaignOf(draft.subject)), id);
    const html = group ? teamLetter({group: group.name, members: group.members, ...draft, origin: url.origin}).html
      : '<!doctype html><p style="font-family:sans-serif;padding:20px">No groups yet.</p>';
    return response(html.replace('<head>', '<head><base target="_blank">'), 200, {'Content-Security-Policy': PREVIEW_CSP});
  };

  if (request.method === 'GET') {
    if (action === '') return render(await loadDraft(db));
    if (action === '/preview') return preview(await loadDraft(db), url.searchParams.get('group'));
    return response(null, 303, {Location: base});
  }
  if (request.method !== 'POST') return response(null, 405);
  if (!sameSite(request, url)) return blocked(response);
  const form = await formData(request, 40000);
  if (!form) return response('Could not read the form.', 400, {'Content-Type': 'text/plain'});
  const draft = readDraft(form);
  const group = form.get('group');
  const json = request.headers.get('Accept')?.includes('application/json');
  const reply = (data, status = 200) => response(JSON.stringify(data), status, {'Content-Type': 'application/json'});

  if (action === '/preview') return preview(draft, group);
  await saveDraft(db, draft);
  if (action === '/save') return render(draft, {group, flash: 'Draft saved. (Rascunho guardado.)'});

  const errors = problems(draft);
  const campaign = campaignOf(draft.subject);

  if (action === '/test') {
    const test = (form.get('test') || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(test)) errors.test = 'Enter the email address for the test. (Indica o email para o teste.)';
    if (!ready.ok) return render(draft, {group, test, flash: 'Add the Gmail app password before sending.', flashKind: 'bad'}, 409);
    if (Object.keys(errors).length) return render(draft, {group, errors, test}, 422);
    const team = choose(await teams(db, campaign), group);
    if (!team) return render(draft, {test, flash: 'Make groups first.', flashKind: 'bad'}, 409);
    let mailer;
    try {
      mailer = await smtp(connection(env));
      await mailer.send(test, build(draft, team, [{name: '', email: test}], env, url.origin));
    } catch (error) {
      console.error('Group test email failed', error);
      return render(draft, {group, test, flash: explain(error), flashKind: 'bad'}, 502);
    } finally {
      await mailer?.close();
    }
    return render(draft, {group, test, flash: `Test of ${team.name}’s email sent to ${test}. Check the inbox (and Spam). (Teste enviado.)`});
  }

  if (action === '/send') {
    const fail = async (text, status) => json
      ? reply({error: text, ...stats(await teams(db, campaign))}, status)
      : render(draft, {group, errors, flash: text, flashKind: 'bad'}, status);
    if (!ready.ok) return fail('Add the Gmail app password before sending.', 409);
    if (Object.keys(errors).length) return fail(Object.values(errors)[0], 422);
    const batch = (await teams(db, campaign)).filter(g => g.pending.length).slice(0, BATCH);
    const logged = [];
    let sent = 0, failed = 0, stopped = '';
    if (batch.length) {
      let mailer;
      try {
        mailer = await smtp(connection(env));
        for (const team of batch) {
          const to = team.pending.map(s => ({name: s.name, email: s.email.trim()}));
          const {rejected} = await mailer.send(to.map(r => r.email), build(draft, team, to, env, url.origin));
          const bad = new Map(rejected.map(r => [r.email, r.detail]));
          for (const s of team.pending) {
            const detail = bad.get(s.email.trim());
            logged.push([s.id, detail ? 'failed' : 'sent', detail?.slice(0, 300) ?? null]);
          }
          if (rejected.length < to.length) sent++;
          failed += rejected.length;
        }
      } catch (error) {
        console.error('Group email stopped', error);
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
    const numbers = stats(await teams(db, campaign));
    const doneText = `Done! All ${numbers.total} groups have their email.` +
      (numbers.failed ? ` ${numbers.failed} ${numbers.failed === 1 ? 'address was' : 'addresses were'} rejected.` : ' 🎉');
    if (json) return reply({...numbers, batchSent: sent, batchFailed: failed, error: stopped || null, doneText, unit: 'groups'}, stopped ? 502 : 200);
    const flash = stopped || (numbers.left ? `Sent ${sent} groups in this batch. ${numbers.left} left: press Send again to continue.` : doneText);
    return render(draft, {group, flash, flashKind: stopped ? 'bad' : 'ok'}, stopped ? 502 : 200);
  }
  return response(null, 404);
}
