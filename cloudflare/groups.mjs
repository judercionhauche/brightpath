// Staff group management: see every class group, move students between groups
// (drag and drop or the "Move to" menu), mark students as dropped out or active,
// create, rename and dissolve groups, and auto-place new or unassigned students.
// Placement always spreads levels: a student goes to the group with the fewest
// people at their level, then the smallest group.

const LEVELS = ['Avançado', 'Intermédio', 'Básico'];
const LEVEL = {
  'Avançado': {key: 'a', short: 'A', label: 'Advanced'},
  'Intermédio': {key: 'i', short: 'I', label: 'Intermediate'},
  'Básico': {key: 'b', short: 'B', label: 'Beginner'},
};
const WEIGHT = {'Avançado': 100, 'Intermédio': 1.5, 'Básico': 1};
const level = value => LEVEL[value] || {key: 'b', short: '?', label: value || 'Unknown'};

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;

async function load(db) {
  const [{results: groups}, {results: students}, {results: counts}] = await db.batch([
    db.prepare('SELECT id, name FROM class_groups ORDER BY id'),
    db.prepare('SELECT id, name, level, group_id, status FROM registrations ORDER BY name COLLATE NOCASE, id'),
    db.prepare("SELECT student, sum(mark = 'P') AS present FROM attendance GROUP BY student"),
  ]);
  const present = new Map(counts.map(row => [row.student, row.present]));
  for (const s of students) s.present = present.get(s.id) || 0;
  return {groups, students};
}

// Compares [cost, size, id] tuples: is a better than b?
const before = (a, b) => { const i = a.findIndex((v, k) => v !== b[k]); return i >= 0 && a[i] < b[i]; };

// Assign each student to the best group for balance. Returns [[studentId, groupId], ...].
export function balance(toPlace, groups, students) {
  const members = new Map(groups.map(g => [g.id, []]));
  for (const s of students) {
    if (s.status !== 'dropped' && members.has(s.group_id) && !toPlace.some(p => p.id === s.id)) members.get(s.group_id).push(s);
  }
  const order = [...toPlace].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.id - b.id);
  const moves = [];
  for (const s of order) {
    let best = null, bestScore = null;
    for (const g of groups) {
      const list = members.get(g.id);
      // Advanced students are never doubled up while a group without one exists;
      // for other levels, group size matters as much as the level mix.
      const cost = list.length + WEIGHT[s.level] * list.filter(m => m.level === s.level).length;
      const score = [cost, list.length, g.id];
      if (!bestScore || before(score, bestScore)) {
        best = g; bestScore = score;
      }
    }
    if (!best) break;
    members.get(best.id).push(s);
    moves.push([s.id, best.id]);
  }
  return moves;
}

function mix(list) {
  const n = {a: 0, i: 0, b: 0};
  for (const s of list) n[level(s.level).key]++;
  return n;
}

function mixBar(n, total) {
  if (!total) return '';
  let x = 0;
  const parts = ['a', 'i', 'b'].map(key => {
    const w = 100 * n[key] / total;
    const rect = w ? `<rect class="${key}" x="${x}" width="${w}" height="6"/>` : '';
    x += w;
    return rect;
  }).join('');
  return `<svg class="mix" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">${parts}</svg>`;
}

function member(s, groups, lessons) {
  const l = level(s.level);
  const options = [`<option value=""${s.group_id ? '' : ' selected'}>Unassigned</option>`,
    ...groups.map(g => `<option value="${g.id}"${g.id === s.group_id ? ' selected' : ''}>${escape(g.name)}</option>`)].join('');
  return `<li class="member lvl-${l.key}" draggable="true" data-student="${s.id}" data-name="${escape(s.name.toLowerCase())}">
    <span class="lvl" title="${l.label}">${l.short}</span>
    <span class="who"><b>${escape(s.name)}</b><small>${l.label} · ${s.present}/${lessons}</small></span>
    <form class="move" method="post" action="/staff/groups/move">
      <input type="hidden" name="student" value="${s.id}">
      <label class="sr" for="move-${s.id}">Move ${escape(s.name)} to</label>
      <select id="move-${s.id}" name="group" data-autosubmit>${options}</select>
      <button class="ghost small go">Move</button>
    </form>
    <form method="post" action="/staff/groups/status">
      <input type="hidden" name="student" value="${s.id}"><input type="hidden" name="status" value="dropped">
      <button class="icon" title="Mark ${escape(s.name)} as dropped out" aria-label="Mark ${escape(s.name)} as dropped out">⏻</button>
    </form>
  </li>`;
}

function groupCard(g, list, groups, lessons, average) {
  const n = mix(list);
  const flags = [];
  if (n.a > 1) flags.push(`${n.a} advanced`);
  if (list.length && !n.a && !n.i) flags.push('no stronger speakers');
  if (list.length && list.length < Math.max(3, Math.round(average * 0.6))) flags.push('small');
  if (list.length > Math.round(average * 1.4) + 1) flags.push('large');
  const others = groups.filter(other => other.id !== g.id);
  return `<article class="card group" data-group="${g.id}" id="group-${g.id}">
    <header>
      <div class="title"><h2>${escape(g.name)}</h2>
        <p><b>${list.length}</b> active · <span class="k a">${n.a} A</span> <span class="k i">${n.i} I</span> <span class="k b">${n.b} B</span></p></div>
      <details class="menu">
        <summary aria-label="Options for ${escape(g.name)}">⋯</summary>
        <div class="menu-body">
          <form method="post" action="/staff/groups/${g.id}/rename" class="rename">
            <label for="rename-${g.id}">Rename</label>
            <div class="inline"><input id="rename-${g.id}" name="name" value="${escape(g.name)}" maxlength="60" required><button class="ghost small">Save</button></div>
          </form>
          ${others.length ? `<form method="post" action="/staff/groups/${g.id}/delete" data-confirm="Dissolve ${escape(g.name)} and spread its ${plural(list.length, 'student')} across the other groups, keeping levels balanced?">
            <input type="hidden" name="mode" value="spread"><button class="ghost small wide">Dissolve and spread students</button></form>` : ''}
          <form method="post" action="/staff/groups/${g.id}/delete" data-confirm="Delete ${escape(g.name)}? Its ${plural(list.length, 'student')} will move to Unassigned.">
            <input type="hidden" name="mode" value="unassign"><button class="danger small wide">Delete, move students to Unassigned</button></form>
        </div>
      </details>
    </header>
    ${mixBar(n, list.length)}
    ${flags.length ? `<p class="flags">${flags.map(f => `<span>⚠ ${f}</span>`).join('')}</p>` : ''}
    <ol class="members">${list.map(s => member(s, groups, lessons)).join('')}</ol>
    <p class="drop-hint">Drop a student here</p>
  </article>`;
}

function view({groups, students}, site, done) {
  const lessons = site.lessons.length;
  const active = students.filter(s => s.status !== 'dropped');
  const dropped = students.filter(s => s.status === 'dropped');
  const ids = new Set(groups.map(g => g.id));
  const unassigned = active.filter(s => !ids.has(s.group_id));
  const byGroup = new Map(groups.map(g => [g.id, []]));
  for (const s of active) if (ids.has(s.group_id)) byGroup.get(s.group_id).push(s);
  const rank = s => LEVELS.indexOf(s.level);
  for (const list of byGroup.values()) list.sort((x, y) => rank(x) - rank(y));
  const average = groups.length ? (active.length - unassigned.length) / groups.length : 0;
  const names = new Map(groups.map(g => [g.id, g.name]));
  const sizes = groups.map(g => byGroup.get(g.id).length);
  const flash = {
    moved: 'Student moved. (Aluno movido.)', dropped: 'Marked as dropped out. They no longer appear in attendance or emails.',
    active: 'Student is active again. (Aluno reativado.)', created: 'Group created. (Grupo criado.)', renamed: 'Group renamed.',
    spread: 'Group dissolved. Its students were spread across the other groups.', unassigned: 'Group deleted. Its students are in Unassigned.',
    placed: 'Unassigned students were placed, keeping levels balanced.', none: 'Nobody to place.',
  }[done];

  return `
  ${flash ? `<p class="flash" role="status">${escape(flash)}</p>` : ''}
  <section class="intro row-intro">
    <div><p class="eyebrow">Groups · Grupos</p><h1>${plural(groups.length, 'group')}</h1>
    <p class="lead">Drag a student to another group, or use the menu next to their name. Placement keeps levels balanced.</p></div>
    <form class="new-group" method="post" action="/staff/groups/new"><button class="excel add">+ New group <span lang="pt-MZ">· Novo grupo</span></button></form>
  </section>

  <section class="kpis" aria-label="Group numbers">
    <article><span>Active <i lang="pt-MZ">Ativos</i></span><b>${active.length}</b><small>of ${students.length} signed up</small></article>
    <article><span>Groups <i lang="pt-MZ">Grupos</i></span><b>${groups.length}</b><small>${sizes.length ? `${Math.min(...sizes)}–${Math.max(...sizes)} people each` : 'None yet'}</small></article>
    <article><span>Unassigned <i lang="pt-MZ">Sem grupo</i></span><b>${unassigned.length}</b><small>${unassigned.length ? 'Need a group' : 'Everyone is placed'}</small></article>
    <article><span>Dropped out <i lang="pt-MZ">Desistentes</i></span><b>${dropped.length}</b><small>${dropped.length ? 'Can be reactivated' : 'Nobody yet'}</small></article>
  </section>

  <div class="toolbar">
    <label class="search"><span class="sr">Search students</span><input type="search" placeholder="Find a student… (Procurar)" data-filter=".member" autocomplete="off"></label>
    <p class="legend"><span class="k a">A</span> Advanced <span class="k i">I</span> Intermediate <span class="k b">B</span> Beginner</p>
  </div>

  ${unassigned.length || !groups.length ? `
  <article class="card group tray" data-group="" id="unassigned">
    <header><div class="title"><h2>Unassigned <span lang="pt-MZ">· Sem grupo</span></h2>
      <p><b>${unassigned.length}</b> ${unassigned.length === 1 ? 'student needs' : 'students need'} a group</p></div>
      ${unassigned.length && groups.length ? `<form method="post" action="/staff/groups/autoplace"><button class="excel small">Auto-place ${unassigned.length} <span aria-hidden="true">✦</span></button></form>` : ''}
    </header>
    ${groups.length ? '' : '<p class="empty">Create a group first, then place students.</p>'}
    <ol class="members">${unassigned.map(s => member(s, groups, lessons)).join('')}</ol>
    <p class="drop-hint">Drop a student here to take them out of their group</p>
  </article>` : ''}

  <section class="groups-grid">${groups.map(g => groupCard(g, byGroup.get(g.id), groups, lessons, average)).join('')}</section>
  <p class="empty hidden" data-empty>No students match that search.</p>

  <details class="card dropped"${dropped.length ? '' : ' hidden'}>
    <summary><h2>Dropped out <span lang="pt-MZ">· Desistentes</span></h2><span class="count">${dropped.length}</span></summary>
    <p class="hint">Dropped students stay in the records and Excel, but leave the groups, attendance and emails. Reactivate to bring them back to their last group.</p>
    <ul class="dropped-list">${dropped.map(s => `<li>
      <span class="lvl lvl-${level(s.level).key}" title="${level(s.level).label}">${level(s.level).short}</span>
      <span class="who"><b>${escape(s.name)}</b><small>${names.has(s.group_id) ? `Was in ${escape(names.get(s.group_id))}` : 'No group'} · ${s.present}/${lessons} classes</small></span>
      <form method="post" action="/staff/groups/status"><input type="hidden" name="student" value="${s.id}"><input type="hidden" name="status" value="active">
      <button class="ghost small">Reactivate</button></form></li>`).join('')}</ul>
  </details>`;
}

// Handles /staff/groups and /staff/groups/*. Returns null for other paths.
export async function groupsRoute(request, url, env, {shell, response, formData, sameSite, blocked, site}) {
  if (url.pathname !== '/staff/groups' && !url.pathname.startsWith('/staff/groups/')) return null;
  const db = env.DB;
  const action = url.pathname.slice('/staff/groups'.length);

  if (request.method === 'GET') {
    if (action) return response(null, 303, {Location: '/staff/groups'});
    return response(shell('groups', 'Groups', view(await load(db), site, url.searchParams.get('done'))));
  }
  if (request.method !== 'POST') return response(null, 405);
  if (!sameSite(request, url)) return blocked(response);
  const form = await formData(request, 4000);
  if (!form) return response(null, 400);
  const json = request.headers.get('Accept')?.includes('application/json');
  const done = (key, anchor = '') => json
    ? response(JSON.stringify({ok: true}), 200, {'Content-Type': 'application/json'})
    : response(null, 303, {Location: `/staff/groups?done=${key}${anchor}`});
  const fail = (message, status = 400) => json
    ? response(JSON.stringify({ok: false, error: message}), status, {'Content-Type': 'application/json'})
    : response(message, status, {'Content-Type': 'text/plain; charset=utf-8'});
  const student = Number(form.get('student'));
  const validStudent = async () => Number.isSafeInteger(student) && student > 0 &&
    await db.prepare('SELECT id FROM registrations WHERE id = ?').bind(student).first();
  const groupExists = async id => await db.prepare('SELECT id FROM class_groups WHERE id = ?').bind(id).first();

  if (action === '/move') {
    if (!await validStudent()) return fail('Student not found.', 404);
    const raw = form.get('group');
    const group = raw ? Number(raw) : null;
    if (group !== null && !await groupExists(group)) return fail('Group not found.', 404);
    await db.prepare('UPDATE registrations SET group_id = ? WHERE id = ?').bind(group, student).run();
    return done('moved', group ? `#group-${group}` : '#unassigned');
  }

  if (action === '/status') {
    const status = form.get('status');
    if (!['active', 'dropped'].includes(status)) return fail('Unknown status.');
    if (!await validStudent()) return fail('Student not found.', 404);
    await db.prepare('UPDATE registrations SET status = ? WHERE id = ?').bind(status, student).run();
    return done(status);
  }

  if (action === '/new') {
    const {results} = await db.prepare('SELECT name FROM class_groups').all();
    const used = results.map(r => Number(/^Group (\d+)$/.exec(r.name)?.[1]) || 0);
    const name = (form.get('name') || '').trim().slice(0, 60) || `Group ${Math.max(0, ...used) + 1}`;
    const row = await db.prepare('INSERT INTO class_groups (name, created_at) VALUES (?, ?) RETURNING id')
      .bind(name, new Date().toISOString()).first();
    return done('created', `#group-${row.id}`);
  }

  if (action === '/autoplace') {
    const data = await load(db);
    const ids = new Set(data.groups.map(g => g.id));
    const waiting = data.students.filter(s => s.status !== 'dropped' && !ids.has(s.group_id));
    const moves = balance(waiting, data.groups, data.students);
    if (!moves.length) return done('none');
    await db.batch(moves.map(([id, group]) => db.prepare('UPDATE registrations SET group_id = ? WHERE id = ?').bind(group, id)));
    return done('placed');
  }

  const manage = action.match(/^\/(\d+)\/(rename|delete)$/);
  if (manage) {
    const id = Number(manage[1]);
    if (!await groupExists(id)) return fail('Group not found.', 404);
    if (manage[2] === 'rename') {
      const name = (form.get('name') || '').trim().slice(0, 60);
      if (!name) return fail('Give the group a name.');
      await db.prepare('UPDATE class_groups SET name = ? WHERE id = ?').bind(name, id).run();
      return done('renamed', `#group-${id}`);
    }
    const mode = form.get('mode') === 'spread' ? 'spread' : 'unassign';
    const data = await load(db);
    const rest = data.groups.filter(g => g.id !== id);
    const statements = [];
    if (mode === 'spread' && rest.length) {
      const leaving = data.students.filter(s => s.group_id === id && s.status !== 'dropped');
      for (const [student, group] of balance(leaving, rest, data.students)) {
        statements.push(db.prepare('UPDATE registrations SET group_id = ? WHERE id = ?').bind(group, student));
      }
    }
    statements.push(db.prepare('UPDATE registrations SET group_id = NULL WHERE group_id = ?').bind(id));
    statements.push(db.prepare('DELETE FROM class_groups WHERE id = ?').bind(id));
    await db.batch(statements);
    return done(mode === 'spread' && rest.length ? 'spread' : 'unassigned');
  }
  return fail('Not found.', 404);
}
