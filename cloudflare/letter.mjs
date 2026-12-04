// The welcome email: a Bright Path branded HTML letter plus a plain-text copy.
// Email apps ignore stylesheets, so everything is inline and table-based.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const C = {paper: '#f7f2ea', card: '#ffffff', text: '#1d1713', muted: '#74685b', soft: '#a3978a',
  bronze: '#9c6a24', gold: '#d9ac5c', wash: '#f4e8cf', line: '#ece4d7', dark: '#302219'};

export const CONTACT = {name: 'Dilma Mbenhane', phone: '+258 84 822 1902', wa: 'https://wa.me/258848221902'};

export const DEFAULT_SUBJECT = 'Welcome to Bright Path Solutions, {first_name}! Your class link is inside';
export const DEFAULT_MESSAGE = `Hi {first_name},

Welcome to the Bright Path Solutions free English classes! We are very happy to have you with us. Over 12 classes we will practise English for work and learn to present our ideas with confidence.

Our first class is on Thursday, 10 December, on Google Meet. Use the button below to join. Keep this email: you will use the same link for every class.

Olá {first_name}, bem-vindo(a) às aulas gratuitas de inglês da Bright Path Solutions! A primeira aula é na quinta-feira, 10 de dezembro, no Google Meet. Usa o botão abaixo para entrar e guarda este email: o link é o mesmo para todas as aulas.

See you in class!
Judercio Nhauche
Bright Path Solutions`;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

// "JOÃO DA SILVA" or "joão da silva" -> "João da Silva"; mixed case is left alone.
export function tidyName(name) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (clean !== clean.toUpperCase() && clean !== clean.toLowerCase()) return clean;
  return clean.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, sep, letter) => sep + letter.toUpperCase())
    .replace(/ (Da|De|Do|Das|Dos|E) /g, word => word.toLowerCase());
}

export function fill(text, {name, link}) {
  const full = tidyName(name) || 'there';
  const first = full.split(' ')[0];
  return String(text).replace(/\{first_name\}/g, first).replace(/\{name\}/g, full).replace(/\{link\}/g, link || '');
}

// Plain text -> paragraphs, with bare links made clickable.
function paragraphs(text) {
  return text.trim().split(/\n\s*\n/).map(block => {
    const html = escape(block).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g,
      url => `<a href="${url}" style="color:${C.bronze};font-weight:600">${url}</a>`).replace(/\n/g, '<br>');
    return `<p style="margin:0 0 16px;font:16px/1.6 ${FONT};color:${C.text}">${html}</p>`;
  }).join('');
}

function dates(lessons) {
  const cells = lessons.map(iso => {
    const d = new Date(iso + 'T00:00:00Z');
    return `<td align="center" style="padding:3px">
      <div style="min-width:38px;padding:6px 2px;border:1px solid ${C.line};border-radius:10px;background:${C.card};font-family:${FONT}">
        <div style="font-size:9px;line-height:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.soft}">${DAYS[d.getUTCDay()]}</div>
        <div style="font-size:17px;line-height:20px;font-weight:700;color:${C.text}">${d.getUTCDate()}</div>
        <div style="font-size:9px;line-height:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.soft}">${MONTHS[d.getUTCMonth()]}</div>
      </div></td>`;
  });
  const rows = [];
  for (let i = 0; i < cells.length; i += 6) rows.push(`<tr>${cells.slice(i, i + 6).join('')}</tr>`);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto">${rows.join('')}</table>`;
}

export function letter({name, subject, message, link, lessons, origin}) {
  const values = {name, link};
  const title = fill(subject, values);
  const body = fill(message, values);
  const first = fill('{first_name}', values);
  const logo = `${origin}/static/bright-path-email.png`; // PNG: Gmail on Android does not show WebP
  const button = link ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 10px"><tr>
      <td style="border-radius:999px;background:${C.dark}">
        <a href="${escape(link)}" style="display:inline-block;padding:15px 30px;border-radius:999px;font:700 16px/1 ${FONT};color:#ffffff;text-decoration:none">Join the class &rarr;</a>
      </td></tr></table>
    <p style="margin:0 0 26px;font:13px/1.5 ${FONT};color:${C.muted}">Entrar na aula · Or open this link:<br>
      <a href="${escape(link)}" style="color:${C.bronze};word-break:break-all">${escape(link)}</a></p>` : '';

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Your link to the free Bright Path English classes, starting Thursday, 10 December.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">

  <tr><td style="padding:0 6px 18px">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="padding-right:10px"><img src="${logo}" width="48" height="36" alt="" style="display:block;border:0"></td>
      <td style="font:700 17px/1 ${FONT};color:${C.text}">Bright Path <span style="color:${C.bronze}">Solutions</span></td>
    </tr></table>
  </td></tr>

  <tr><td style="border:1px solid ${C.line};border-radius:22px;background:${C.card};overflow:hidden">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="height:6px;background:${C.gold};background-image:linear-gradient(90deg,${C.bronze},${C.gold},${C.wash});font-size:0;line-height:0">&nbsp;</td></tr>
      <tr><td style="padding:34px 32px 8px">
        <p style="margin:0 0 10px;font:700 11px/1.4 ${FONT};letter-spacing:.12em;text-transform:uppercase;color:${C.bronze}">Thanksgiving English Classes · Aulas de inglês</p>
        <h1 style="margin:0 0 6px;font:700 30px/1.2 ${FONT};letter-spacing:-.02em;color:${C.text}">Welcome, ${escape(first)}! <span style="font-size:26px">🎉</span></h1>
        <p style="margin:0 0 26px;font:15px/1.5 ${FONT};color:${C.muted}">You are officially in. <span style="color:${C.soft}">(Estás oficialmente inscrito/a.)</span></p>
        ${paragraphs(body)}
        ${button}
      </td></tr>

      <tr><td style="padding:0 32px 30px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:16px;background:${C.wash}">
          <tr><td style="padding:18px 16px 6px" align="center">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td align="center" style="padding:0 12px;font-family:${FONT}"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:${C.bronze};font-weight:700">Classes</div><div style="font-size:20px;font-weight:700;color:${C.text}">12</div></td>
              <td align="center" style="padding:0 12px;font-family:${FONT}"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:${C.bronze};font-weight:700">Price</div><div style="font-size:20px;font-weight:700;color:${C.text}">Free</div></td>
              <td align="center" style="padding:0 12px;font-family:${FONT}"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:${C.bronze};font-weight:700">Where</div><div style="font-size:20px;font-weight:700;color:${C.text}">Google Meet</div></td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:10px 10px 18px" align="center">
            <p style="margin:0 0 8px;font:700 13px/1.4 ${FONT};color:${C.text}">Your 12 class dates <span style="font-weight:400;color:${C.muted}">· Datas das aulas</span></p>
            ${dates(lessons)}
          </td></tr>
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="padding:24px 10px 8px" align="center">
    <p style="margin:0 0 6px;font:14px/1.6 ${FONT};color:${C.muted}">Questions? Talk to <b style="color:${C.text}">${CONTACT.name}</b> on WhatsApp<br>
      <a href="${CONTACT.wa}" style="color:${C.bronze};font-weight:700;text-decoration:none">${CONTACT.phone}</a></p>
    <p style="margin:14px 0 0;font:12px/1.6 ${FONT};color:${C.soft}">© 2026 Bright Path Solutions · Free English classes for work<br>
      You are receiving this email because you signed up at <a href="${origin}" style="color:${C.soft}">${origin.replace(/^https?:\/\//, '')}</a>.</p>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;

  const text = `${body.trim()}

${link ? `Join the class (Entrar na aula): ${link}\n\n` : ''}12 free classes on Google Meet, from Thursday 10 December 2026 to Thursday 7 January 2027.

Questions? WhatsApp ${CONTACT.name}: ${CONTACT.phone}

Bright Path Solutions
You are receiving this email because you signed up at ${origin}.`;

  return {subject: title, html, text};
}
