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
