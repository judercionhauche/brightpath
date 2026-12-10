// The welcome email: a BrightPath branded HTML letter plus a plain-text copy.
// Email apps ignore stylesheets, so everything is inline and table-based.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const C = {paper: '#f7f2ea', card: '#ffffff', text: '#1d1713', muted: '#74685b', soft: '#a3978a',
  bronze: '#9c6a24', gold: '#d9ac5c', wash: '#f4e8cf', line: '#ece4d7', dark: '#302219'};

export const CONTACT = {name: 'Dilma Mbenhane', phone: '+258 84 822 1902', wa: 'https://wa.me/258848221902'};

export const DEFAULT_SUBJECT = 'Welcome to BrightPath Solutions, {first_name}! Your class link is inside';
export const DEFAULT_MESSAGE = `Hi {first_name},

Welcome to the BrightPath Solutions free English classes! We are very happy to have you with us. Over 12 classes we will practise English for work and learn to present our ideas with confidence.

Our first class is on Thursday, 10 December, on Google Meet. Use the button below to join. Keep this email: you will use the same link for every class.

Olá {first_name}, bem-vindo(a) às aulas gratuitas de inglês da BrightPath Solutions! A primeira aula é na quinta-feira, 10 de dezembro, no Google Meet. Usa o botão abaixo para entrar e guarda este email: o link é o mesmo para todas as aulas.

See you in class!
Judercio Nhauche
BrightPath Solutions`;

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

// The shared page around every BrightPath email: wordmark, white card, contact footer.
function frame({title, preheader, content, origin}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">

  <tr><td style="padding:0 6px 18px">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td style="font:700 22px/1 ${FONT};letter-spacing:-.01em;color:${C.text}">BrightPath <span style="color:${C.bronze}">Solutions</span></td>
    </tr></table>
  </td></tr>

  <tr><td style="border:1px solid ${C.line};border-radius:22px;background:${C.card};overflow:hidden">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="height:6px;background:${C.gold};background-image:linear-gradient(90deg,${C.bronze},${C.gold},${C.wash});font-size:0;line-height:0">&nbsp;</td></tr>
${content}
    </table>
  </td></tr>

  <tr><td style="padding:24px 10px 8px" align="center">
    <p style="margin:0 0 6px;font:14px/1.6 ${FONT};color:${C.muted}">Questions? Talk to <b style="color:${C.text}">${CONTACT.name}</b> on WhatsApp<br>
      <a href="${CONTACT.wa}" style="color:${C.bronze};font-weight:700;text-decoration:none">${CONTACT.phone}</a></p>
    <p style="margin:14px 0 0;font:12px/1.6 ${FONT};color:${C.soft}">© 2026 BrightPath Solutions · Free English classes for work<br>
      You are receiving this email because you signed up at <a href="${origin}" style="color:${C.soft}">${origin.replace(/^https?:\/\//, '')}</a>.</p>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

function joinButton(link) {
  return link ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 10px"><tr>
      <td style="border-radius:999px;background:${C.dark}">
        <a href="${escape(link)}" style="display:inline-block;padding:15px 30px;border-radius:999px;font:700 16px/1 ${FONT};color:#ffffff;text-decoration:none">Join the class &rarr;</a>
      </td></tr></table>
    <p style="margin:0 0 26px;font:13px/1.5 ${FONT};color:${C.muted}">Entrar na aula · Or open this link:<br>
      <a href="${escape(link)}" style="color:${C.bronze};word-break:break-all">${escape(link)}</a></p>` : '';
}

export function letter({name, subject, message, link, lessons, origin}) {
  const values = {name, link};
  const title = fill(subject, values);
  const body = fill(message, values);
  const first = fill('{first_name}', values);
  const button = joinButton(link);

  const html = frame({title, origin,
    preheader: 'Your link to the free BrightPath English classes, starting Thursday, 10 December.',
    content: `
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
      </td></tr>`});

  const text = `${body.trim()}

${link ? `Join the class (Entrar na aula): ${link}\n\n` : ''}12 free classes on Google Meet, from Thursday 10 December 2026 to Thursday 7 January 2027.

Questions? WhatsApp ${CONTACT.name}: ${CONTACT.phone}

BrightPath Solutions
You are receiving this email because you signed up at ${origin}.`;

  return {subject: title, html, text};
}

// ---- The group email: one email per group, every member in "To" --------------

export const TEAM_SUBJECT = 'BrightPath Solutions: meet your team, {group}!';
export const TEAM_MESSAGE = `Hi team,

You are {group}! Everyone on this email is in your group for the BrightPath Solutions English classes, and you will work together for the whole course.

Before the next class, please:
1. Create a private WhatsApp group with everyone in {group}. The numbers are below.
2. Choose your group leader.
3. Start talking about your business idea.
4. Get to know each other!

Olá equipa! Vocês são o {group}. Todas as pessoas neste email fazem parte do vosso grupo. Antes da próxima aula: criem um grupo privado no WhatsApp, escolham o líder do grupo, comecem a falar sobre a vossa ideia de negócio e conheçam-se melhor!

See you in class!
Judercio Nhauche
BrightPath Solutions`;

// Mozambican numbers in any shape -> {label: '+258 84 822 1902', wa: 'https://wa.me/258848221902'}.
// Anything else is shown as typed, without a link.
export function whatsapp(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('2588')) digits = digits.slice(3);
  if (digits.length === 9 && digits[0] === '8') {
    return {label: `+258 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`, wa: `https://wa.me/258${digits}`};
  }
  return {label: String(raw || '').trim() || '—', wa: ''};
}

const fillTeam = (text, {group, link}) => String(text).replace(/\{group\}/g, group).replace(/\{link\}/g, link || '');

export function teamLetter({group, members, subject, message, link, origin}) {
  const title = fillTeam(subject, {group, link});
  const body = fillTeam(message, {group, link});
  const people = members.map(m => ({name: tidyName(m.name), phone: whatsapp(m.whatsapp), email: m.email}));
  const rows = people.map((p, i) => `
          <tr><td style="padding:11px 14px;border-top:${i ? `1px solid ${C.line}` : '0'};font-family:${FONT}">
            <div style="font-size:15px;line-height:1.35;font-weight:700;color:${C.text}">${escape(p.name)}</div>
            <div style="font-size:13px;line-height:1.5;color:${C.muted}">${p.phone.wa
              ? `<a href="${p.phone.wa}" style="color:${C.bronze};font-weight:700;text-decoration:none">WhatsApp ${escape(p.phone.label)}</a>`
              : `WhatsApp ${escape(p.phone.label)}`}${p.email ? ` · <a href="mailto:${escape(p.email)}" style="color:${C.muted}">${escape(p.email)}</a>` : ''}</div>
          </td></tr>`).join('');

  const html = frame({title, origin,
    preheader: `Meet the ${people.length} people in ${group}, and what to do before the next class.`,
    content: `
      <tr><td style="padding:34px 32px 8px">
        <p style="margin:0 0 10px;font:700 11px/1.4 ${FONT};letter-spacing:.12em;text-transform:uppercase;color:${C.bronze}">Your group · O teu grupo</p>
        <h1 style="margin:0 0 6px;font:700 30px/1.2 ${FONT};letter-spacing:-.02em;color:${C.text}">Meet ${escape(group)} <span style="font-size:26px">🤝</span></h1>
        <p style="margin:0 0 26px;font:15px/1.5 ${FONT};color:${C.muted}">${people.length} people, one team. <span style="color:${C.soft}">(Uma equipa.)</span></p>
        ${paragraphs(body)}
      </td></tr>

      <tr><td style="padding:0 32px 22px">
        <p style="margin:0 0 8px;font:700 13px/1.4 ${FONT};color:${C.text}">${escape(group)} members <span style="font-weight:400;color:${C.muted}">· Membros do grupo</span></p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:16px;background:${C.card}">${rows}
        </table>
      </td></tr>

      <tr><td style="padding:0 32px 26px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:16px;background:${C.wash}">
          <tr><td style="padding:16px 18px;font-family:${FONT}" align="center">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:${C.bronze};font-weight:700">Class time · Horário</div>
            <div style="margin-top:4px;font-size:20px;font-weight:700;color:${C.text}">21h – 22h30</div>
            <div style="font-size:13px;color:${C.muted}">Monday to Friday (Friday optional) · Segunda a sexta (sexta opcional)</div>
          </td></tr>
        </table>
      </td></tr>
      ${link ? `<tr><td style="padding:0 32px 8px">${joinButton(link)}</td></tr>` : ''}`});

  const list = people.map(p => `- ${p.name}: WhatsApp ${p.phone.label}${p.email ? `, ${p.email}` : ''}`).join('\n');
  const text = `${body.trim()}

${group} members (Membros do grupo):
${list}

Class time: 21h-22h30, Monday to Friday (Friday optional).
${link ? `Join the class (Entrar na aula): ${link}\n` : ''}
Questions? WhatsApp ${CONTACT.name}: ${CONTACT.phone}

BrightPath Solutions
You are receiving this email because you signed up at ${origin}.`;

  return {subject: title, html, text};
}

// ---- Absence follow-up: sent to each student marked absent for a class ----------

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const ORDINALS_PT = ['primeira', 'segunda', 'terceira', 'quarta', 'quinta', 'sexta', 'sétima', 'oitava', 'nona', 'décima', 'décima primeira', 'décima segunda'];

export const ABSENT_SUBJECT = 'We missed you in class, {first_name}';
export const ABSENT_MESSAGE = `Hi {first_name},

We noticed you missed our {class} class, and we really missed you!

{group} is counting on you. {teammates} are building your group's business idea together, and every class you miss is a class your team has to carry without you. When you participate, you also win points for your whole group.

Attendance also counts toward your BrightPath certificate, so missing classes can affect your chance of getting it.

Is everything okay? We want to help. Just reply to this email and tell us:
- What stopped you from joining?
- Is there anything we can do to help? (the internet, the time, the link, anything)

Classes are every weekday at 21h. Your team will be waiting for you at the next one!

Olá {first_name}, notámos que faltaste à {class_pt} aula e sentimos a tua falta! O {group} conta contigo: cada aula que perdes é uma aula que a tua equipa faz sem ti, e a presença conta para o teu certificado. Está tudo bem? Responde a este email e diz-nos o que aconteceu e como te podemos ajudar.

See you in class!
Judercio Nhauche
BrightPath Solutions`;

// "Ana", "Ana and Rui", "Ana, Rui, Joel and 4 others"
function teamList(names) {
  if (!names.length) return 'Your teammates';
  if (names.length <= 2) return names.join(' and ');
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names.slice(0, 3).join(', ')} and ${names.length - 3} others`;
}

export function absenceLetter({name, group, teammates = [], lesson, lessons, subject, message, link, origin}) {
  const index = Math.max(0, lessons.indexOf(lesson));
  const firstNames = teammates.map(t => tidyName(t).split(' ')[0]);
  const values = {
    group: group || 'Your group', teammates: teamList(firstNames),
    class: ORDINALS[index] || `number ${index + 1}`, class_pt: ORDINALS_PT[index] || `${index + 1}.ª`,
  };
  const put = text => fill(text, {name, link}).replace(/\{(group|teammates|class|class_pt)\}/g, (m, key) => values[key]);
  const title = put(subject);
  const body = put(message);
  const first = fill('{first_name}', {name});
  const done = index + 1, total = lessons.length;
  const steps = lessons.map((l, i) => `<td style="padding:0 2px"><div style="width:18px;height:8px;border-radius:4px;background:${
    i === index ? '#c0533f' : i < index ? C.line : '#f1ece4'}"></div></td>`).join('');
  const team = teammates.length ? `
      <tr><td style="padding:0 32px 22px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:16px;background:${C.wash}">
          <tr><td style="padding:18px 20px;font-family:${FONT}">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:${C.bronze};font-weight:700">${escape(values.group)} needs you · A tua equipa precisa de ti</div>
            <div style="margin-top:8px;font-size:15px;line-height:1.6;color:${C.text}">${teammates.map(t => escape(tidyName(t))).join(' · ')}</div>
          </td></tr>
        </table>
      </td></tr>` : '';

  const html = frame({title, origin,
    preheader: `You missed class ${done}. ${values.group} is counting on you. Is everything okay?`,
    content: `
      <tr><td style="padding:34px 32px 8px">
        <p style="margin:0 0 10px;font:700 11px/1.4 ${FONT};letter-spacing:.12em;text-transform:uppercase;color:${C.bronze}">Class ${done} of ${total} · Aula ${done} de ${total}</p>
        <h1 style="margin:0 0 10px;font:700 30px/1.2 ${FONT};letter-spacing:-.02em;color:${C.text}">We missed you, ${escape(first)} <span style="font-size:26px">💛</span></h1>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr>${steps}</tr></table>
        ${paragraphs(body)}
      </td></tr>
      ${team}
      <tr><td style="padding:0 32px 8px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px dashed ${C.gold};border-radius:16px">
          <tr><td style="padding:16px 18px;font:15px/1.5 ${FONT};color:${C.text}" align="center">
            <b>Just hit Reply.</b> We read every message. <span style="color:${C.muted}">(Responde a este email.)</span>
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:14px 32px 10px">${joinButton(link)}</td></tr>`});

  const text = `${body.trim()}
${teammates.length ? `\n${values.group}: ${teammates.map(tidyName).join(', ')}\n` : ''}
Just reply to this email. We read every message.
${link ? `Join the class (Entrar na aula): ${link}\n` : ''}
Questions? WhatsApp ${CONTACT.name}: ${CONTACT.phone}

BrightPath Solutions
You are receiving this email because you signed up at ${origin}.`;

  return {subject: title, html, text};
}
