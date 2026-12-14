const $ = (id) => document.getElementById(id);
const FIELDS = ['kind', 'language', 'title', 'studio', 'topic', 'tagline', 'date', 'accent', 'video', 'audio', 'description', 'credits', 'links', 'model', 'air', 'lyrics', 'beats', 'premiere', 'theme', 'living'];
let cover = '';

// Browser storage can be blocked, so every access is guarded.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* full or blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* blocked */ } }
};

const data = () => ({ ...Object.fromEntries(FIELDS.map((f) => [f, $(f).value])), cover });

let timer, showCountdown = false;
$('premiere').addEventListener('change', () => { showCountdown = $('premiere').value === 'on'; });
function render() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    $('preview').srcdoc = Kit.buildPage({ ...data(), ...Studio.pageExtras(), premiere: showCountdown ? 'on' : 'off' });
    showCountdown = false;
    Studio.update(data());
    store.set('rk-draft', JSON.stringify(data()));
  }, 350);
}

function status(msg, isError) {
  $('status').textContent = msg;
  $('status').className = isError ? 'error' : '';
}

function showIdeas(ideas, source) {
  $('results').hidden = false;
  $('titles').replaceChildren(...ideas.titles.map((t) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    const count = document.createElement('small');
    count.textContent = t.length + ' chars';
    b.append(t, count);
    b.onclick = () => {
      $('title').value = t;
      $('titles').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
      render();
    };
    li.append(b);
    return li;
  }));
  $('ytText').textContent = ideas.description + '\n\n' + ideas.hashtags.join(' ');
  $('caption').textContent = ideas.caption;
  $('thumbnail').textContent = ideas.thumbnail;
  $('tagline').value = ideas.tagline;
  $('description').value = ideas.description;
  status(source);
  UI.go('copy');
  render();
}

async function askGemini(model, key, prompt) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ model, input: prompt, store: false }),
    signal: AbortSignal.timeout(60000)
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error?.message || 'Request failed (' + res.status + ')');
    err.status = res.status;
    throw err;
  }
  return (body.steps || []).filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content || []).map((c) => c.text || '').join('');
}

$('ideaForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('key').value.trim();
  if (!key) {
    document.querySelector('details').open = true;
    $('key').focus();
    return status('Add a Gemini API key, or use Quick draft.', true);
  }
  $('remember').checked ? store.set('rk-key', key) : store.del('rk-key');
  const prompt = Kit.buildPrompt(inputs());
  const model = $('model').value.trim();
  const backup = 'gemini-3.5-flash-lite';
  $('generate').disabled = true;
  status('Writing…');
  try {
    let used = model, text;
    try {
      text = await askGemini(model, key, prompt);
    } catch (err) {
      // Busy, rate-limited or unknown model: try the lighter model once.
      if (![404, 429, 500, 503].includes(err.status) || model === backup) throw err;
      used = backup;
      text = await askGemini(backup, key, prompt);
    }
    showIdeas(Kit.parseIdeas(text), 'Written by ' + used + '. Check it before you publish.');
  } catch (err) {
    status(err.message, true);
  } finally {
    $('generate').disabled = false;
  }
});

const inputs = () => ({ kind: $('kind').value === 'film' ? 'short film' : 'song', name: $('title').value.trim(), studio: $('studio').value.trim(), topic: $('topic').value.trim(), language: $('language').value });

$('template').onclick = () => {
  if (!$('topic').reportValidity()) return;
  const i = inputs();
  i.kind = $('kind').value;
  showIdeas(Kit.templateIdeas(i), 'Template draft, no AI used.');
};

document.querySelectorAll('.copy').forEach((b) => {
  b.onclick = async () => {
    const label = b.textContent;
    try { await navigator.clipboard.writeText($(b.dataset.copy).textContent); b.textContent = 'Copied'; }
    catch { b.textContent = 'Select and copy'; }
    setTimeout(() => (b.textContent = label), 1500);
  };
});

// Shrink the cover (keeps the exported file small) and pick an accent from it.
function useImage(img) {
  const c = document.createElement('canvas');
  const side = Math.min(img.width, img.height, 1200);
  const crop = Math.min(img.width, img.height);
  c.width = c.height = side;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, (img.width - crop) / 2, (img.height - crop) / 2, crop, crop, 0, 0, side, side);
  cover = c.toDataURL('image/jpeg', 0.85);
  Studio.update(data());

  const s = document.createElement('canvas');
  s.width = s.height = 24;
  const sx = s.getContext('2d');
  sx.drawImage(c, 0, 0, 24, 24);
  const px = sx.getImageData(0, 0, 24, 24).data;
  let best = [255, 182, 39], score = 0;
  for (let i = 0; i < px.length; i += 4) {
    const rgb = [px[i], px[i + 1], px[i + 2]];
    const max = Math.max(...rgb), min = Math.min(...rgb);
    const v = (max - min) * max; // favour colours that are vivid and bright
    if (max > 130 && v > score) { score = v; best = rgb; }
  }
  $('accent').value = '#' + best.map((n) => n.toString(16).padStart(2, '0')).join('');
  render();
}

$('coverFile').onchange = () => {
  const file = $('coverFile').files[0];
  if (!file) return;
  const img = new Image();
  img.onload = () => { useImage(img); URL.revokeObjectURL(img.src); };
  img.onerror = () => status('That image could not be read.', true);
  img.src = URL.createObjectURL(file);
};

$('pageForm').addEventListener('input', render);
$('pageForm').addEventListener('submit', (e) => e.preventDefault());
$('ideaForm').addEventListener('input', render);
$('lyrics').addEventListener('input', () => { Studio.resetTiming(); render(); });

// Switching the living page on reads the song into it first.
$('living').addEventListener('change', async () => {
  if ($('living').value === 'on') {
    const problem = await Studio.prepareSong();
    if (problem) { $('living').value = 'off'; $('readyStatus').textContent = problem; status(problem, true); }
  }
  render();
});

$('download').onclick = async () => {
  // A restored draft can have the option on before the song is read in.
  if ($('living').value === 'on') await Studio.prepareSong();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([Kit.buildPage({ ...data(), ...Studio.pageExtras() })], { type: 'text/html' }));
  a.download = 'index.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

$('demo').onclick = () => {
  const demo = {
    kind: 'song', title: 'Paper Boats', studio: 'Example Studio', topic: 'monsoon childhood memories, warm and nostalgic',
    credits: 'Music: Example Composer\nVisuals: Example Artist\nProducer: Example Studio',
    links: 'Listen: https://example.com/listen\nInstagram: https://example.com/instagram',
    video: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', audio: '', date: '',
    lyrics: 'Rain against the window\nPaper in my hand\nWe set our little boats out\nLooking for dry land'
  };
  Object.entries(demo).forEach(([k, v]) => ($(k).value = v));
  const c = document.createElement('canvas');
  c.width = c.height = 900;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 900);
  g.addColorStop(0, '#16213f'); g.addColorStop(1, '#2f7f8f');
  x.fillStyle = g; x.fillRect(0, 0, 900, 900);
  x.fillStyle = '#ffb347';
  x.beginPath(); x.moveTo(230, 560); x.lineTo(670, 560); x.lineTo(560, 660); x.lineTo(340, 660); x.fill();
  x.beginPath(); x.moveTo(450, 330); x.lineTo(590, 540); x.lineTo(310, 540); x.fill();
  x.strokeStyle = '#ffffff55'; x.lineWidth = 3;
  for (let i = 0; i < 90; i++) {
    const px = (i * 137) % 900, py = (i * 71) % 900;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px - 8, py + 34); x.stroke();
  }
  useImage(c);
  Studio.demoTrack();
  Studio.resetTiming();
  showIdeas(Kit.templateIdeas({ kind: 'song', name: demo.title, studio: demo.studio, topic: demo.topic }), 'Example loaded. Template copy, no AI used.');
  UI.go('ready');
};

try {
  const draft = JSON.parse(store.get('rk-draft') || '{}');
  FIELDS.forEach((f) => { if (draft[f]) $(f).value = draft[f]; });
  cover = draft.cover || '';
} catch { /* ignore a broken draft */ }
const savedKey = store.get('rk-key');
if (savedKey) { $('key').value = savedKey; $('remember').checked = true; }
render();
addEventListener('pagehide', () => { if (!window.startingNew) store.set('rk-draft', JSON.stringify(data())); });

$('post').onclick = async () => {
  const url = $('webhook').value.trim();
  const say = (m, bad) => { $('postStatus').textContent = m; $('postStatus').className = bad ? 'status error' : 'status'; };
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(url)) return say('Paste a Discord webhook link first.', true);
  const content = [$('title').value, $('caption').textContent || $('tagline').value, Kit.safeUrl($('video').value)].filter(Boolean).join('\n');
  if (!content) return say('Add a title first.', true);
  $('post').disabled = true;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: { parse: [] } }) });
    say(res.ok ? 'Posted to Discord.' : 'Discord refused the post (' + res.status + '). Check the webhook link.', !res.ok);
  } catch { say('Could not reach Discord. Check your connection.', true); }
  $('post').disabled = false;
};
