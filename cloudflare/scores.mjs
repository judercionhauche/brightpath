// Group participation scores. During a class, tap "+5" on a group every time one of
// its members participates (as often as they like); "−" undoes a tap. Each class has
// its own board, and the leaderboard adds every class together.

const POINTS = 5;
const OFFSET = 2 * 60 * 60 * 1000; // Maputo is UTC+2
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MEDALS = ['🥇', '🥈', '🥉'];

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const today = () => new Date(Date.now() + OFFSET).toISOString().slice(0, 10);
const day = iso => new Date(iso + 'T00:00:00Z');
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(day(value).getTime());
const long = iso => `${DAYS[day(iso).getUTCDay()]}, ${day(iso).getUTCDate()} ${MONTHS[day(iso).getUTCMonth()]}`;

async function load(db) {
  const [{results: groups}, {results: scores}, {results: sizes}] = await db.batch([
    db.prepare('SELECT id, name FROM class_groups ORDER BY id'),
    db.prepare('SELECT p.group_id, p.lesson, p.count FROM participation p JOIN class_groups g ON g.id = p.group_id WHERE p.count > 0'),
    db.prepare("SELECT group_id, count(*) AS n FROM registrations WHERE status <> 'dropped' AND group_id IS NOT NULL GROUP BY group_id"),
  ]);
  const size = new Map(sizes.map(row => [row.group_id, row.n]));
  for (const g of groups) {
    g.size = size.get(g.id) || 0;
    g.by = new Map(scores.filter(s => s.group_id === g.id).map(s => [s.lesson, s.count]));
    g.total = [...g.by.values()].reduce((a, b) => a + b, 0) * POINTS;
  }
  return {groups, scored: [...new Set(scores.map(s => s.lesson))]};
}

// Class dates: the planned ones, today, and any day that already has points.
function dates(lessons, scored) {
  return [...new Set([...lessons, today(), ...scored])].sort();
}

// Ranks with ties: 30, 30, 20 -> 1, 1, 3.
function ranked(groups, score) {
  const sorted = [...groups].sort((a, b) => score(b) - score(a) || a.id - b.id);
  return sorted.map((g, i) => ({g, rank: sorted.findIndex(o => score(o) === score(g)) + 1, i}));
}

function coins(count) {
  const shown = Math.min(count, 12);
  return `<span class="coins" aria-hidden="true">${'<i></i>'.repeat(shown)}${count > shown ? `<em>+${count - shown}</em>` : ''}</span>`;
}

function board(groups, selected, all) {
  const now = today();
  const chips = all.map(lesson => {
    const d = day(lesson);
    const scored = groups.some(g => g.by.get(lesson));
    const classes = [lesson === now ? 'today' : '', scored ? 'marked' : '', lesson < now ? 'past' : ''].filter(Boolean).join(' ');
    return `<a class="chip ${classes}" href="/staff/scores?lesson=${lesson}"${lesson === selected ? ' aria-current="date"' : ''}>
      <small>${DAYS[d.getUTCDay()]}</small><b>${d.getUTCDate()}</b><small>${MONTHS[d.getUTCMonth()]}</small></a>`;
  }).join('');

  const tonight = g => (g.by.get(selected) || 0) * POINTS;
  const best = Math.max(0, ...groups.map(tonight));
  const cards = groups.map(g => {
    const count = g.by.get(selected) || 0;
    const lead = count && tonight(g) === best;
    return `<li id="group-${g.id}" class="score-card${lead ? ' lead' : ''}" data-group="${g.id}" data-count="${count}" data-total="${g.total}">
      <header><b>${escape(g.name)}</b><small>${g.size} people</small>${lead ? '<span class="crown" title="Leading this class">👑</span>' : ''}</header>
      <p class="points"><b data-points>${count * POINTS}</b><small>pts</small></p>
      ${coins(count)}
      <form class="tap" method="post" action="/staff/scores/tap">
        <input type="hidden" name="group" value="${g.id}"><input type="hidden" name="lesson" value="${selected}">
        <button class="undo" name="delta" value="-1" aria-label="Remove 5 points from ${escape(g.name)}"${count ? '' : ' disabled'}>−</button>
        <button class="plus" name="delta" value="1" aria-label="Add 5 points to ${escape(g.name)}">+5</button>
      </form>
    </li>`;
  }).join('');

  const totals = ranked(groups, g => g.total);
  const top = Math.max(1, ...groups.map(g => g.total));
  const podium = totals.slice(0, 3).filter(r => r.g.total > 0);
  const rows = totals.map(({g, rank}) => `<li${rank <= 3 && g.total ? ` class="top${rank}"` : ''}>
      <span class="rank">${!g.total ? '–' : rank <= 3 ? MEDALS[rank - 1] : rank}</span>
      <b>${escape(g.name)}</b>
      <svg class="track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="10" rx="5"/><rect class="fill" width="${(100 * g.total / top).toFixed(1)}" height="10" rx="5"/></svg>
      <em>${g.total}</em></li>`).join('');
  const classes = all.filter(lesson => groups.some(g => g.by.get(lesson))).length;

  return `
  <section class="intro row-intro">
    <div><p class="eyebrow">Participation · Participação</p><h1>${long(selected)}</h1>
    <p class="lead">Tap <b>+5</b> every time someone in a group participates. As many times as they like.</p></div>
  </section>
  <nav class="chips" aria-label="Class dates">${chips}</nav>

  ${groups.length ? `
  <ul class="score-grid" data-scores>${cards}</ul>

  <section class="card leaderboard" aria-label="Leaderboard">
    <header><h2>Leaderboard <span lang="pt-MZ">· Classificação</span></h2>
      <small>All classes · ${classes} ${classes === 1 ? 'class' : 'classes'} scored</small></header>
    ${podium.length ? `<div class="podium">${podium.map(({g, rank}, i) => `
      <div class="place s${rank} p${i}"><span>${MEDALS[rank - 1]}</span><b>${escape(g.name)}</b><em>${g.total} pts</em><i></i></div>`).join('')}</div>`
      : '<p class="empty">No points yet. The first +5 starts the race.</p>'}
    <ol class="ranking">${rows}</ol>
  </section>`
  : '<p class="empty card">Make groups on the Groups page first.</p>'}`;
}

// Handles /staff/scores and /staff/scores/tap. Returns null for other paths.
export async function scoresRoute(request, url, env, {shell, response, formData, sameSite, blocked, site}) {
  if (url.pathname !== '/staff/scores' && url.pathname !== '/staff/scores/tap') return null;
  const db = env.DB;

  if (url.pathname === '/staff/scores') {
    if (request.method !== 'GET') return response(null, 405);
    const {groups, scored} = await load(db);
    const all = dates(site.lessons, scored);
    const requested = url.searchParams.get('lesson');
    const now = today();
    const selected = all.includes(requested) ? requested : all.find(lesson => lesson >= now) || all[all.length - 1];
    return response(shell('scores', 'Scores', board(groups, selected, all)));
  }

  if (request.method !== 'POST') return response(null, 405);
  if (!sameSite(request, url)) return blocked(response);
  const form = await formData(request, 2000);
  const group = Number(form?.get('group'));
  const lesson = form?.get('lesson');
  const delta = Number(form?.get('delta'));
  if (!Number.isSafeInteger(group) || !isDate(lesson) || ![1, -1].includes(delta)) return response(null, 400);
  if (!await db.prepare('SELECT id FROM class_groups WHERE id = ?').bind(group).first()) return response(null, 404);
  const row = await db.prepare(`INSERT INTO participation (group_id, lesson, count) VALUES (?1, ?2, max(?3, 0))
      ON CONFLICT(group_id, lesson) DO UPDATE SET count = max(count + ?3, 0)
      RETURNING count`).bind(group, lesson, delta).first();
  const total = await db.prepare('SELECT coalesce(sum(count), 0) * ? AS total FROM participation WHERE group_id = ?').bind(POINTS, group).first('total');
  if (request.headers.get('Accept')?.includes('application/json')) {
    return response(JSON.stringify({count: row.count, points: row.count * POINTS, total}), 200, {'Content-Type': 'application/json'});
  }
  return response(null, 303, {Location: `/staff/scores?lesson=${lesson}#group-${group}`});
}
