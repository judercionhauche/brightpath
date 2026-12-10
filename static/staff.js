// Bright Path admin enhancements. Every page works without this file;
// it makes marking attendance instant and adds live search.
(() => {
  'use strict';

  // ---- Live search -------------------------------------------------------
  for (const input of document.querySelectorAll('[data-filter]')) {
    const items = [...document.querySelectorAll(input.dataset.filter)];
    const empty = document.querySelector('[data-empty]');
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const item of items) {
        const match = !q || item.dataset.name.includes(q);
        item.hidden = !match;
        if (match) shown++;
      }
      if (empty) empty.classList.toggle('hidden', shown > 0 || !items.length);
    };
    input.addEventListener('input', apply);
    input.form?.addEventListener('submit', event => { event.preventDefault(); apply(); });
    if (input.value) apply();
  }

  // ---- Confirm bulk actions ----------------------------------------------
  for (const form of document.querySelectorAll('form[data-confirm]')) {
    form.addEventListener('submit', event => {
      if (!confirm(form.dataset.confirm)) event.preventDefault();
    });
  }

  document.documentElement.classList.add('js');

  // ---- Menus that apply as soon as you pick (Move to…, Show group) ----------
  for (const select of document.querySelectorAll('select[data-autosubmit]')) {
    select.addEventListener('change', () => select.form.requestSubmit());
  }

  // ---- Groups: drag a student onto another group --------------------------
  const board = document.querySelector('.groups-grid');
  if (board) {
    const post = async (action, body) => {
      const reply = await fetch(action, {
        method: 'POST', body: new URLSearchParams(body),
        headers: {Accept: 'application/json'}, credentials: 'same-origin',
      });
      if (!reply.ok) throw new Error((await reply.json().catch(() => ({}))).error || 'Could not save. Refresh and try again.');
    };
    let dragging = null;
    document.addEventListener('dragstart', event => {
      const item = event.target.closest?.('.member');
      if (!item) return;
      dragging = item;
      item.classList.add('dragging');
      document.body.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', item.dataset.student);
    });
    document.addEventListener('dragend', () => {
      dragging?.classList.remove('dragging');
      dragging = null;
      document.body.classList.remove('is-dragging');
      document.querySelectorAll('.group.over').forEach(card => card.classList.remove('over'));
    });
    for (const card of document.querySelectorAll('.group[data-group]')) {
      card.addEventListener('dragover', event => {
        if (!dragging || dragging.closest('.group') === card) return;
        event.preventDefault();
        card.classList.add('over');
      });
      card.addEventListener('dragleave', event => {
        if (!card.contains(event.relatedTarget)) card.classList.remove('over');
      });
      card.addEventListener('drop', async event => {
        event.preventDefault();
        card.classList.remove('over');
        const item = dragging;
        if (!item || item.closest('.group') === card) return;
        card.querySelector('.members').append(item);
        item.classList.add('saving');
        try {
          await post('/staff/groups/move', {student: item.dataset.student, group: card.dataset.group});
          location.reload();
        } catch (error) {
          alert(error.message);
          location.reload();
        }
      });
    }
  }

  // ---- Email composer: live preview and batched sending --------------------
  const composer = document.querySelector('[data-composer]');
  if (composer) {
    const previewButton = composer.querySelector('[data-preview]');
    let wait;
    composer.addEventListener('input', event => {
      if (event.target.name === 'test') return;
      clearTimeout(wait);
      wait = setTimeout(() => composer.requestSubmit(previewButton), 600);
    });

    const sendButton = composer.querySelector('[data-send-all]');
    const box = composer.querySelector('[data-progress]');
    const bar = box?.querySelector('progress');
    const status = box?.querySelector('[data-progress-text]');
    const setStat = (key, value) => {
      const node = document.querySelector(`[data-stat="${key}"]`);
      if (node) node.textContent = value;
    };
    composer.addEventListener('submit', async event => {
      if (event.submitter !== sendButton) return;
      event.preventDefault();
      if (!confirm(sendButton.dataset.confirm)) return;
      const buttons = composer.querySelectorAll('button');
      buttons.forEach(button => { button.disabled = true; });
      box.hidden = false;
      status.textContent = 'Sending… keep this page open. (A enviar… mantém esta página aberta.)';
      let data;
      try {
        do {
          const reply = await fetch(sendButton.formAction, {
            method: 'POST', body: new URLSearchParams(new FormData(composer)),
            headers: {Accept: 'application/json'}, credentials: 'same-origin',
          });
          data = await reply.json();
          for (const key of ['total', 'sent', 'left', 'failed']) setStat(key, data[key]);
          bar.max = data.total;
          bar.value = data.done ?? data.sent + data.failed;
          if (data.error) throw new Error(data.error);
          status.textContent = `Sent ${bar.value} of ${data.total} ${data.unit || ''}… (A enviar…)`;
        } while (data.left > 0 && (data.batchSent || data.batchFailed));
        status.textContent = data.doneText || `Done! ${data.total - data.left - data.failed} of ${data.total} students have the email.` +
          (data.failed ? ` ${data.failed} ${data.failed === 1 ? 'address was' : 'addresses were'} rejected.` : ' 🎉');
        sendButton.firstChild.textContent = data.unit === 'groups' ? 'Every group has this email ' : 'Everyone has this email ';
      } catch (error) {
        status.textContent = error.message || 'Sending stopped. Press Send again to continue.';
        box.classList.add('bad');
        buttons.forEach(button => { button.disabled = false; });
        return;
      }
      buttons.forEach(button => { if (button !== sendButton) button.disabled = false; });
    });
  }

  // ---- Participation scores: instant +5 taps --------------------------------
  const scoreGrid = document.querySelector('[data-scores]');
  if (scoreGrid) {
    let pending = 0;
    const paint = (card, count) => {
      card.dataset.count = count;
      card.querySelector('[data-points]').textContent = count * 5;
      const coins = card.querySelector('.coins');
      const shown = Math.min(count, 12);
      coins.innerHTML = '<i></i>'.repeat(shown) + (count > shown ? `<em>+${count - shown}</em>` : '');
      card.querySelector('.undo').disabled = count === 0;
    };
    // Once all taps are saved, take the fresh leaderboard and crowns from the server.
    const refresh = async () => {
      if (pending) return;
      try {
        const page = new DOMParser().parseFromString(await (await fetch(location.href, {credentials: 'same-origin'})).text(), 'text/html');
        if (pending) return;
        document.querySelector('.leaderboard')?.replaceWith(page.querySelector('.leaderboard'));
        for (const fresh of page.querySelectorAll('.score-card')) {
          const card = scoreGrid.querySelector(`[data-group="${fresh.dataset.group}"]`);
          if (card) card.replaceWith(fresh);
        }
        document.querySelectorAll('.chips').forEach((chips, i) => chips.replaceWith(page.querySelectorAll('.chips')[i]));
      } catch {}
    };
    scoreGrid.addEventListener('submit', async event => {
      const form = event.target.closest('form.tap');
      if (!form) return;
      event.preventDefault();
      const card = form.closest('.score-card');
      const delta = Number(event.submitter?.value || 1);
      const before = Number(card.dataset.count);
      if (before + delta < 0) return;
      paint(card, before + delta);
      if (delta > 0) {
        card.classList.remove('pop');
        void card.offsetWidth;
        card.classList.add('pop');
      }
      const body = new URLSearchParams(new FormData(form));
      body.set('delta', delta);
      pending++;
      try {
        const reply = await fetch(form.action, {method: 'POST', body, headers: {Accept: 'application/json'}, credentials: 'same-origin'});
        if (!reply.ok) throw new Error(reply.status);
        const data = await reply.json();
        pending--;
        if (!pending) paint(card, data.count);
      } catch {
        pending--;
        paint(card, Math.max(0, Number(card.dataset.count) - delta));
        card.classList.add('failed');
        setTimeout(() => card.classList.remove('failed'), 2500);
      }
      clearTimeout(scoreGrid.wait);
      scoreGrid.wait = setTimeout(refresh, 700);
    });
  }

  // ---- Instant attendance marking ----------------------------------------
  const roster = document.querySelector('.roster');
  if (!roster) return;
  const total = roster.children.length;

  function refreshTally() {
    const counts = {P: 0, F: 0};
    for (const row of roster.children) {
      if (row.classList.contains('is-P')) counts.P++;
      else if (row.classList.contains('is-F')) counts.F++;
    }
    counts.U = total - counts.P - counts.F;
    for (const key of ['P', 'F', 'U']) {
      const node = document.querySelector(`[data-count="${key}"]`);
      if (node) node.textContent = counts[key];
    }
    const p = document.querySelector('[data-bar="P"]');
    const f = document.querySelector('[data-bar="F"]');
    if (p && f && total) {
      p.setAttribute('width', 100 * counts.P / total);
      f.setAttribute('x', 100 * counts.P / total);
      f.setAttribute('width', 100 * counts.F / total);
    }
  }

  function apply(row, mark) {
    const before = row.classList.contains('is-P') ? 'P' : row.classList.contains('is-F') ? 'F' : '';
    row.classList.remove('is-P', 'is-F');
    if (mark === 'P' || mark === 'F') row.classList.add('is-' + mark);
    for (const button of row.querySelectorAll('.segmented button')) {
      button.setAttribute('aria-pressed', String(button.value === mark));
    }
    const attended = Number(row.dataset.attended) + (mark === 'P') - (before === 'P');
    row.dataset.attended = attended;
    const label = row.querySelector('.attended');
    if (label) label.textContent = attended;
    refreshTally();
    return before;
  }

  roster.addEventListener('submit', async event => {
    const form = event.target.closest('form.mark');
    if (!form) return;
    event.preventDefault();
    const button = event.submitter;
    const row = form.closest('.row');
    // Tapping the active mark again clears it.
    let mark = button?.value || 'clear';
    if (button?.getAttribute('aria-pressed') === 'true') mark = 'clear';
    const previous = apply(row, mark);
    row.classList.add('saving');
    const body = new URLSearchParams(new FormData(form));
    body.set('mark', mark);
    try {
      const reply = await fetch(form.action, {
        method: 'POST', body, headers: {Accept: 'application/json'}, credentials: 'same-origin',
      });
      if (!reply.ok) throw new Error(reply.status);
      row.classList.remove('failed');
    } catch {
      apply(row, previous || 'clear');
      row.classList.add('failed');
      setTimeout(() => row.classList.remove('failed'), 2500);
    } finally {
      row.classList.remove('saving');
    }
  });
})();
