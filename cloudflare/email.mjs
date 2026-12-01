// Catch fake or mistyped emails before a signup is saved.
// This cannot prove that a person owns the address (only a confirmation
// email can); it rejects addresses that cannot possibly be real.

const FORMAT = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

// Common misspellings of popular providers → the intended domain.
const TYPOS = {
  'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com',
  'gmil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cpm': 'gmail.com',
  'gmail.comm': 'gmail.com', 'gmail.coom': 'gmail.com', 'gmail.cim': 'gmail.com', 'gmail.vom': 'gmail.com',
  'gmail.mz': 'gmail.com', 'gimail.com': 'gmail.com', 'gemail.com': 'gmail.com', 'gmailcom': 'gmail.com',
  'hotmal.com': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmil.com': 'hotmail.com',
  'hormail.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'hotmaill.com': 'hotmail.com',
  'homail.com': 'hotmail.com', 'hotamil.com': 'hotmail.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yhoo.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com', 'outlook.con': 'outlook.com', 'otlook.com': 'outlook.com',
  'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com', 'icoud.com': 'icloud.com', 'icloud.con': 'icloud.com',
  'live.co': 'live.com', 'live.con': 'live.com',
};

// Throwaway inboxes and placeholder domains nobody actually uses.
const BLOCKED = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'test.org', 'teste.com', 'email.test', 'fake.com',
  'fakemail.com', 'noemail.com', 'nomail.com', 'none.com', 'abc.com', 'asdf.com', 'qwerty.com', 'xxx.com',
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', 'grr.la', '10minutemail.com',
  '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'tempail.com', 'tempr.email',
  'throwawaymail.com', 'yopmail.com', 'yopmail.net', 'getnada.com', 'nada.email', 'trashmail.com', 'trashmail.de',
  'dispostable.com', 'maildrop.cc', 'mailnesia.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com',
  'fakeinbox.com', 'spamgourmet.com', 'mailcatch.com', 'moakt.com', 'burnermail.io', 'inboxkitten.com',
  'mailpoof.com', 'mytemp.email', 'tempinbox.com', 'discard.email', 'linshiyouxiang.net', 'emailfake.com',
]);

const MESSAGES = {
  format: 'Enter a valid email address, like name@gmail.com. (Indica um email válido, por exemplo nome@gmail.com.)',
  blocked: 'Use your real email, not a temporary or test address. (Usa o teu email verdadeiro, não um email temporário ou de teste.)',
  domain: 'This email can’t receive messages. Check the spelling after the @. (Este email não recebe mensagens. Verifica o que escreveste depois do @.)',
};

export const typoMessage = suggestion =>
  `Did you mean ${suggestion}? Check your email and try again. (Querias dizer ${suggestion}? Verifica o teu email.)`;

// Asks Cloudflare's public DNS about a domain. Returns the JSON reply, or null if the lookup failed.
async function lookup(domain, type) {
  try {
    const reply = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`, {
      headers: {Accept: 'application/dns-json'},
      signal: AbortSignal.timeout(2500),
    });
    return reply.ok ? await reply.json() : null;
  } catch {
    return null;
  }
}

// true: the domain can receive mail. false: it certainly cannot.
// null: the lookup failed, so we let the signup through rather than block a real student.
async function acceptsMail(domain) {
  const mx = await lookup(domain, 'MX');
  if (!mx) return null;
  if (mx.Status === 3) return false; // NXDOMAIN: the domain does not exist
  if (mx.Status !== 0) return null;
  const exchanges = (mx.Answer || []).filter(record => record.type === 15)
    .map(record => String(record.data).trim().split(/\s+/).pop());
  if (exchanges.length) return exchanges.some(host => host && host !== '.'); // only "." is a null MX: refuses mail
  // No MX record: mail servers fall back to the domain's own address (RFC 5321), so accept it if it has one.
  const address = await lookup(domain, 'A');
  if (!address) return null;
  if (address.Status === 3) return false;
  if (address.Status !== 0) return null;
  return (address.Answer || []).some(record => record.type === 1 || record.type === 5);
}

// Returns an error message for the email field, or null when the address looks real.
export async function checkEmail(email) {
  if (email.length > 254 || !FORMAT.test(email)) return MESSAGES.format;
  const [local, domain] = [email.slice(0, email.lastIndexOf('@')), email.slice(email.lastIndexOf('@') + 1)];
  if (local.length > 64) return MESSAGES.format;
  if (TYPOS[domain]) return typoMessage(`${local}@${TYPOS[domain]}`);
  if (BLOCKED.has(domain) || [...BLOCKED].some(blocked => domain.endsWith('.' + blocked))) return MESSAGES.blocked;
  if (await acceptsMail(domain) === false) return MESSAGES.domain;
  return null;
}
