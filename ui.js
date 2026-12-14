// One screen, five steps: show one panel at a time and match the preview to it.
const UI = (() => {
  const order = ['idea', 'copy', 'art', 'page', 'share'];
  const preview = { ready: 'reel', art: 'reel', page: 'page' };
  const tab = (n) => document.querySelector(`[data-tab=${n}]`).click();
  const $$ = (s) => document.querySelectorAll(s);
  let at = 0;
  // 'ready' is the simple view; the five steps are for editing details.
  function go(name) {
    const simple = name === 'ready';
    document.body.classList.remove('welcoming');
    document.body.classList.toggle('simple', simple);
    at = Math.max(0, order.indexOf(name));
    const show = simple ? 'ready' : order[at];
    if (simple) tick();
    const themes = document.querySelector('.themes');
    if (simple) document.getElementById('themeSlot').append(themes);
    else document.querySelector('[data-panel=art] h2').after(themes);
    $$('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== show));
    $$('[data-step]').forEach((b) => (b.dataset.step === order[at] ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    if (preview[show]) document.querySelector(`[data-tab=${preview[show]}]`).click();
    document.querySelector('.scroll').scrollTop = 0;
    document.getElementById('back').style.visibility = at ? 'visible' : 'hidden';
    document.getElementById('next').style.visibility = at < order.length - 1 ? 'visible' : 'hidden';
  }
  // The choices on the ready screen show what each step adds, and tick off once filled.
  const value = (id) => document.getElementById(id).value.trim();
  const done = {
    living: () => value('living') === 'on',
    card: () => false,
    lyrics: () => value('lyrics'),
    titles: () => !document.getElementById('results').hidden,
    details: () => value('links') || value('credits'),
    discord: () => document.getElementById('postStatus').textContent === 'Posted to Discord.'
  };
  function tick() {
    $$('[data-more]').forEach((b) => {
      const ok = !!done[b.dataset.more]();
      b.classList.toggle('done', ok);
      b.querySelector('em').textContent = ok ? 'Added' : 'Add';
    });
  }
  $$('[data-more]').forEach((b) => (b.onclick = async () => {
    if (b.dataset.more === 'card') return tab('card'); // stays on this screen
    if (b.dataset.more === 'living') {
      const problem = await Studio.prepareSong();
      if (problem) return (document.getElementById('readyStatus').textContent = problem);
      document.getElementById('living').value = 'on';
      tab('page');
      render();
      tick();
      document.getElementById('readyStatus').textContent = 'Press "Play the song" in the preview, then download the page.';
      return;
    }
    go(b.dataset.go);
    if (b.dataset.more === 'lyrics') document.getElementById('lyrics').focus();
    if (b.dataset.more === 'details') document.getElementById('links').focus();
  }));
  document.getElementById('home').onclick = () => go('ready');
  $$('[data-step]').forEach((b) => (b.onclick = () => go(b.dataset.step)));
  $$('[data-save]').forEach((b) => (b.onclick = () => document.getElementById(b.dataset.save).click()));
  document.getElementById('back').onclick = () => go(order[at - 1]);
  document.getElementById('next').onclick = () => go(order[at + 1]);
  // Start new: a second click confirms. Reloading clears files, audio and lyric timing too.
  // The API key and Discord link are carried across so they need not be pasted again.
  const reset = document.getElementById('reset');
  const kept = ['key', 'webhook'];
  let armed;
  reset.onclick = () => {
    if (!armed) {
      reset.textContent = 'Click again to clear';
      armed = setTimeout(() => { armed = null; reset.textContent = 'Start new'; }, 4000);
      return;
    }
    window.startingNew = true;
    try {
      localStorage.removeItem('rk-draft');
      kept.forEach((id) => sessionStorage.setItem('rk-' + id, document.getElementById(id).value));
    } catch { /* storage blocked: the reload still clears the form */ }
    location.reload();
  };
  try {
    kept.forEach((id) => {
      const v = sessionStorage.getItem('rk-' + id);
      if (v) document.getElementById(id).value = v;
      sessionStorage.removeItem('rk-' + id);
    });
  } catch { /* storage blocked */ }
  // Template swatches. Each sets the look of the reel that suits it; it can still be changed.
  const theme = document.getElementById('theme');
  const mark = () => $$('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === theme.value));
  $$('[data-theme]').forEach((b) => (b.onclick = () => {
    theme.value = b.dataset.theme;
    document.getElementById('look').value = theme.value === 'cinema' ? 'film' : 'poster';
    mark();
    render();
  }));
  mark();
  document.body.classList.add('welcoming');
  return { go };
})();
