// Countdown to the first class. The target is a fixed instant
// (10 Dec 2026, 00:00 in Maputo = 9 Dec 22:00 UTC), so every visitor sees
// the same numbers no matter what time zone their phone uses.
(() => {
  'use strict';
  const card = document.querySelector('[data-countdown]');
  if (!card) return;

  const start = Date.parse(card.dataset.start);
  const end = Date.parse(card.dataset.end);
  const units = Object.fromEntries([...card.querySelectorAll('[data-unit]')].map(node => [node.dataset.unit, node]));
  const set = (selector, html) => { const node = card.querySelector(selector); if (node) node.innerHTML = html; };
  const pad = n => String(n).padStart(2, '0');

  function show(unit, value) {
    const node = units[unit];
    if (!node || node.textContent === value) return;
    node.textContent = value;
    node.classList.remove('flip');
    void node.offsetWidth; // restart the flip animation
    node.classList.add('flip');
  }

  function finish(state) {
    card.classList.add(state);
    card.querySelector('[data-cd-grid]')?.setAttribute('hidden', '');
    if (state === 'live') {
      set('[data-cd-kicker]', 'We’re live');
      set('[data-cd-title]', 'Classes have started! <span lang="pt-MZ">As aulas já começaram!</span>');
      set('[data-cd-foot]', 'New students are still welcome. <span lang="pt-MZ">Ainda podes juntar-te a nós.</span>');
    } else {
      set('[data-cd-kicker]', 'That’s a wrap');
      set('[data-cd-title]', 'Thank you for learning with us! <span lang="pt-MZ">Obrigado por aprenderes connosco!</span>');
      set('[data-cd-foot]', 'See you at the next programme. <span lang="pt-MZ">Até ao próximo programa.</span>');
      card.querySelector('.cd-cta')?.setAttribute('hidden', '');
    }
  }

  let timer;
  // Returns false once the countdown is over, so the timer can stop.
  function tick() {
    const now = Date.now();
    if (now >= end) { finish('over'); clearInterval(timer); return false; }
    if (now >= start) { finish('live'); clearInterval(timer); return false; }
    let left = Math.floor((start - now) / 1000);
    const days = Math.floor(left / 86400); left %= 86400;
    const hours = Math.floor(left / 3600); left %= 3600;
    const minutes = Math.floor(left / 60);
    const seconds = left % 60;
    show('days', String(days));
    show('hours', pad(hours));
    show('minutes', pad(minutes));
    show('seconds', pad(seconds));
    card.classList.toggle('final-day', days === 0);
    return true;
  }

  card.classList.add('ready');
  if (tick()) timer = setInterval(tick, 1000);
})();
