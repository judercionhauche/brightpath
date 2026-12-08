// Minimal SMTP client for sending through Gmail (smtp.gmail.com:465, TLS) with an
// app password. One connection sends a whole batch, so a batch is one subrequest.
import { connect } from 'cloudflare:sockets';

const encoder = new TextEncoder();

export class SmtpError extends Error {
  constructor(code, text) {
    super(`SMTP ${code}: ${text}`);
    this.code = code;
  }
}

// Base64 for UTF-8 text, wrapped at 76 characters as MIME requires.
function base64(text, wrap = true) {
  const bytes = encoder.encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const encoded = btoa(binary);
  return wrap ? encoded.replace(/.{76}/g, '$&\r\n') : encoded;
}

const header = text => /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${base64(text, false)}?=`;
function address(name, email) {
  const clean = name.replace(/["\\\r\n]/g, '').trim();
  if (!clean) return `<${email}>`;
  return /^[\x20-\x7e]*$/.test(clean) ? `"${clean}" <${email}>` : `${header(clean)} <${email}>`;
}

// `to` is one address (with toName) or a list of {name, email} for a group email.
export function message({fromName, from, toName, to, subject, text, html}) {
  const boundary = 'bp-' + crypto.randomUUID();
  const recipients = Array.isArray(to) ? to.map(r => address(r.name || '', r.email)).join(',\r\n ') : address(toName, to);
  return [
    `From: ${address(fromName, from)}`,
    `To: ${recipients}`,
    `Reply-To: ${from}`,
    `Subject: ${header(subject.replace(/[\r\n]+/g, ' '))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(text),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64(html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

export async function smtp({host = 'smtp.gmail.com', port = 465, tls = true, user, password}) {
  const socket = connect({hostname: host, port}, {secureTransport: tls ? 'on' : 'off'});
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  async function read() {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('SMTP timed out')), 20000));
    while (true) {
      const lines = buffer.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3}(?: |$)/.test(lines[i])) {
          buffer = lines.slice(i + 1).join('\r\n');
          return {code: Number(lines[i].slice(0, 3)), text: lines.slice(0, i + 1).join(' ')};
        }
      }
      const {value, done} = await Promise.race([reader.read(), timeout]);
      if (done) throw new Error('SMTP connection closed');
      buffer += decoder.decode(value, {stream: true});
    }
  }

  async function command(line, expected) {
    if (line !== null) await writer.write(encoder.encode(line + '\r\n'));
    const reply = await read();
    if (!expected.includes(reply.code)) throw new SmtpError(reply.code, reply.text);
    return reply;
  }

  try {
    await command(null, [220]);
    await command('EHLO brightpath.workers.dev', [250]);
    await command('AUTH PLAIN ' + btoa(`\0${user}\0${password}`), [235]);
  } catch (error) {
    socket.close();
    throw error;
  }

  return {
    // `to` is one address or a list. With a list, addresses Gmail refuses are
    // skipped and returned; the rest still get the email.
    async send(to, raw) {
      const rejected = [];
      try {
        await command(`MAIL FROM:<${user}>`, [250]);
        if (Array.isArray(to)) {
          for (const email of to) {
            try { await command(`RCPT TO:<${email}>`, [250, 251]); }
            catch (error) {
              if (!(error instanceof SmtpError) || ![550, 551, 553].includes(error.code)) throw error;
              rejected.push({email, detail: error.message});
            }
          }
          if (rejected.length === to.length) {
            await command('RSET', [250]).catch(() => {});
            return {rejected};
          }
        } else await command(`RCPT TO:<${to}>`, [250, 251]);
        await command('DATA', [354]);
        // Lines starting with "." are doubled (dot-stuffing); base64 bodies never do, headers rarely.
        await command(raw.replace(/^\./gm, '..') + '\r\n.', [250]);
        return {rejected};
      } catch (error) {
        if (error instanceof SmtpError) await command('RSET', [250]).catch(() => {});
        throw error;
      }
    },
    async close() {
      await command('QUIT', [221]).catch(() => {});
      socket.close();
    },
  };
}
