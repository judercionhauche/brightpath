import site from './generated.mjs';
import { admin } from './admin.mjs';
import { checkEmail } from './email.mjs';

const fields = Object.keys(site.fields);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function response(body, status = 200, headers = {}) {
  return new Response(body, {status, headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    ...headers,
  }});
}

// Signups close on 4 Dec 2026 at 19:00 Maputo time (UTC+2). Staff can still add students.
const CLOSES_AT = Date.parse('2026-12-04T17:00:00Z');
const isClosed = () => Date.now() >= CLOSES_AT;

function page(content, status = 200, staff = false) {
  let html = site.template.replace('$layout', staff ? 'layout staff-layout' : 'layout');
  if (!staff && isClosed()) {
    html = html.replace('Join free <span aria-hidden="true">→</span>', 'Registration closed')
      .replace('Save my seat <span aria-hidden="true">→</span> <small lang="pt-MZ">Garante o teu lugar</small>',
        'Registration closed <small lang="pt-MZ">Inscrições encerradas</small>');
  }
  return response(html.replace('$content', () => content), status);
}

function closedCard() {
  return `
    <div class="closed">
      <span class="check" aria-hidden="true">🔒</span>
      <h2 id="inscricao">Registration is officially closed</h2>
      <p class="subheading" lang="pt-MZ">(As inscrições estão oficialmente encerradas)</p>
      <p>Thank you for your interest in the classes. <span class="translation" lang="pt-MZ">(Obrigado pelo teu interesse nas aulas.)</span></p>
      <div class="contact">
        <p>Still interested in joining? Contact: <span class="translation" lang="pt-MZ">(Ainda tens interesse? Contacta:)</span></p>
        <b>Dilma Mbenhane</b>
        <a class="button" href="https://wa.me/258848221902">WhatsApp +258 84 822 1902</a>
        <a href="tel:+258848221902">Call <span lang="pt-MZ">(Ligar)</span> +258 84 822 1902</a>
      </div>
    </div>`;
}

const HINTS = {
  name: 'Write it exactly as it should appear on your certificate.',
  whatsapp: 'Include your country code, e.g. +258.',
  email: 'Use your real email. Each email can only be used once.',
};
const OPTIONAL = ['goals'];
const ALREADY = 'This email is already registered — you’re already signed up! (Este email já está inscrito — já estás inscrito!)';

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
  if (isClosed()) return page(closedCard(), 403);
  const form = await formData(request, 24000);
  const id = form?.get('submission');
  if (!id || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    return page(signupForm({}, {}, undefined, 'We could not read the form. Try again. (Não foi possível ler o formulário. Tenta novamente.)'), 400);
  }
  const values = Object.fromEntries(fields.map(key => [key, (form.get(key) || '').trim()]));
  values.email = values.email.toLowerCase();
  const errors = validate(values);
  if (Object.keys(errors).length) return page(signupForm(values, errors, id), 422);
  const emailProblem = await checkEmail(values.email);
  if (emailProblem) return page(signupForm(values, {email: emailProblem}, id), 422);
  const duplicate = () => page(signupForm(values, {email: ALREADY}, id, ALREADY), 409);
  try {
    const existing = await db.prepare('SELECT submission FROM registrations WHERE lower(trim(email)) = ?').bind(values.email).first();
    if (existing) {
      // The same form sent twice (double tap, refresh) is fine; a new form with a used email is not.
      return existing.submission === id ? response(null, 303, {Location: '/confirmacao#inscricao'}) : duplicate();
    }
    await db.prepare(`INSERT INTO registrations (submission, ${fields.join(', ')}, created_at)
      VALUES (?, ${fields.map(() => '?').join(', ')}, ?) ON CONFLICT(submission) DO NOTHING`)
      .bind(id, ...fields.map(key => values[key]), new Date().toISOString()).run();
  } catch (error) {
    // Two forms with the same email at the same moment: the unique index stops the second one.
    if (/UNIQUE constraint failed/i.test(String(error?.message))) return duplicate();
    console.error('Could not save signup', error);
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
  return admin(request, url, env, {site, fields, response, formData, field, validate});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === '/staff' || path.startsWith('/staff/')) return await staff(request, url, env);
      if (path === '/inscrever' && request.method === 'POST') return await register(request, env.DB);
      if (request.method === 'GET') {
        if (path === '/') return page(isClosed() ? closedCard() : signupForm());
        if (path === '/confirmacao') return response(site.confirmation);
        if (['/static/site.css', '/static/admin.css', '/static/staff.js', '/static/countdown.js', '/static/bright-path.webp', '/static/bright-path-email.png', '/static/graduation.webp'].includes(path)) {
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
