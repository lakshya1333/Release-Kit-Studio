// Pure functions: no DOM, so they run in the browser and in Node tests.
(function (root) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Only http(s) links are allowed into the page (blocks javascript: URLs).
  function safeUrl(u) {
    try {
      const url = new URL(String(u).trim());
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch { return ''; }
  }

  function embedUrl(u) {
    const href = safeUrl(u);
    if (!href) return '';
    const url = new URL(href);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    if (host === 'youtube.com') {
      id = url.searchParams.get('v') || (url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/) || [])[1] || '';
    }
    if (/^[\w-]{11}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
    if (host === 'vimeo.com') {
      const v = url.pathname.match(/^\/(\d+)/);
      if (v) return 'https://player.vimeo.com/video/' + v[1];
    }
    return '';
  }

  // "Role: Name" per line. Splits on the first colon followed by a space.
  function parsePairs(text) {
    return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(.*?):\s+(.*)$/);
      return m ? [m[1].trim(), m[2].trim()] : ['', l];
    });
  }

  function normaliseTags(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map((t) => '#' + String(t).replace(/[^\p{L}\p{M}\p{N}_]/gu, ''))
      .filter((t) => t.length > 1 && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).slice(0, 15);
  }

  // Accepts raw JSON or JSON wrapped in prose / code fences.
  function parseIdeas(text) {
    const a = String(text).indexOf('{'), b = String(text).lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('The AI reply had no JSON. Try again.');
    let o;
    try { o = JSON.parse(String(text).slice(a, b + 1)); } catch { throw new Error('The AI reply was not valid JSON. Try again.'); }
    const titles = (Array.isArray(o.titles) ? o.titles : []).map(String).filter(Boolean).slice(0, 6);
    if (!titles.length) throw new Error('The AI reply had no titles. Try again.');
    return {
      titles,
      description: String(o.description || ''),
      hashtags: normaliseTags(o.hashtags),
      tagline: String(o.tagline || ''),
      caption: String(o.caption || ''),
      thumbnail: String(o.thumbnail || '')
    };
  }

  function buildPrompt(i) {
    return [
      `Write YouTube release copy for a ${i.kind}.`,
      `Working title: ${i.name || '(none)'}`,
      `Topic and mood: ${i.topic}`,
      `Artist or studio: ${i.studio || '(none)'}`,
      `Language of the copy: ${i.language}`,
      'Reply with JSON only, with these keys:',
      '"titles": 5 titles, each under 70 characters, each using a different angle;',
      '"description": 80-150 words, the first line must hook the viewer;',
      '"hashtags": 10 relevant hashtags;',
      '"tagline": one line under 90 characters for the release page;',
      '"caption": a short Instagram caption;',
      '"thumbnail": one sentence describing a thumbnail image.',
      'Do not invent credits, awards, dates, view counts or collaborators.'
    ].join('\n');
  }

  // No-AI fallback so the flow still works without a key.
  function templateIdeas(i) {
    const name = i.name || i.topic.split(/[,.]/)[0].trim();
    const word = i.kind === 'song' ? 'Official Music Video' : 'Short Film';
    return {
      titles: [`${name} (${word})`, `${name} | ${i.studio || 'New ' + i.kind}`, `${name}: a ${i.kind} about ${i.topic}`.slice(0, 70)],
      description: `${name} is a new ${i.kind} about ${i.topic}.${i.studio ? ' By ' + i.studio + '.' : ''}\n\nWatch, share and tell us what you felt.`,
      hashtags: normaliseTags([name, i.studio, i.kind === 'song' ? 'NewMusic' : 'ShortFilm', 'AIstudio', ...i.topic.split(/[\s,]+/).filter((w) => w.length > 3)]),
      tagline: `A ${i.kind} about ${i.topic}`.slice(0, 90),
      caption: `${name} is out. ${i.topic}.`,
      thumbnail: `A close, high-contrast frame that shows: ${i.topic}.`
    };
  }

  // Start (in seconds) of the loudest window of the given length.
  function pickHook(samples, rate, length) {
    const step = Math.floor(rate / 2), energy = [];
    for (let i = 0; i + step <= samples.length; i += step) {
      let sum = 0;
      for (let j = i; j < i + step; j += 16) sum += samples[j] * samples[j];
      energy.push(sum);
    }
    const win = Math.min(energy.length, length * 2);
    let total = 0, best = 0, at = 0;
    for (let i = 0; i < energy.length; i++) {
      total += energy[i] - (i >= win ? energy[i - win] : 0);
      if (i >= win - 1 && total > best * 1.02) { best = total; at = i - win + 1; }
    }
    return at / 2;
  }

  // Checks the AI art director's reply so only known values reach the form.
  function parseArt(text) {
    let o;
    try { o = JSON.parse(String(text).slice(String(text).indexOf('{'), String(text).lastIndexOf('}') + 1)); }
    catch { throw new Error('The AI reply was not valid JSON. Try again.'); }
    const one = (v, list) => (list.includes(v) ? v : '');
    return {
      accent: /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : '',
      air: one(o.atmosphere, ['rain', 'embers', 'none']),
      look: one(o.look, ['poster', 'vinyl', 'film']),
      tagline: String(o.tagline || '').slice(0, 90),
      reason: String(o.reason || '').slice(0, 200)
    };
  }

  // One palette per template, shared by the reel, thumbnail and release page.
  function themeFor(name, accent) {
    const a = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#ffb627';
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const onAccent = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#120a2a' : '#ffffff';
    const sans = 'Display, "Bricolage Grotesque", system-ui, sans-serif';
    const themes = {
      night: { bg: '#140f3a', ink: '#f6f3ff', mark: a, button: a, buttonInk: onAccent, font: sans, blur: 0.65, dark: true },
      cinema: { bg: '#000000', ink: '#f2ead8', mark: a, button: a, buttonInk: onAccent, font: 'Georgia, "Times New Roman", serif', blur: 0.22, dark: true },
      bold: { bg: a, ink: onAccent, mark: onAccent, button: onAccent, buttonInk: a, font: sans, blur: 0, dark: onAccent === '#ffffff' },
      clean: { bg: '#f7f7f5', ink: '#17161c', mark: '#17161c', button: '#17161c', buttonInk: '#ffffff', font: sans, blur: 0, dark: false }
    };
    return { ...(themes[name] || themes.night), accent: a };
  }

  function buildPage(d) {
    const th = themeFor(d.theme, d.accent);
    const accent = /^#[0-9a-f]{6}$/i.test(d.accent) ? d.accent : '#ffb627';
    const cover = /^data:image\/(png|jpe?g|webp);base64,[\w+/=]+$/.test(d.cover || '') ? d.cover : safeUrl(d.cover);
    const video = embedUrl(d.video);
    const videoLink = safeUrl(d.video);
    const audio = safeUrl(d.audio);
    const links = parsePairs(d.links).map(([label, u]) => {
      const href = safeUrl(u);
      return href ? [label || new URL(href).hostname.replace(/^www\./, ''), href] : null;
    }).filter(Boolean);
    const credits = parsePairs(d.credits);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '';
    const nice = date ? new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    const air = ['rain', 'embers', 'none'].includes(d.air) ? d.air : 'rain';
    const title = esc(d.title || 'Untitled');
    // The song travels inside the page, so it works anywhere the file does.
    const song = /^data:audio\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/.test(d.song || '') ? d.song : '';
    const sung = song ? (d.lines || []).map((l) => ({ t: Number.isFinite(l.t) ? l.t : null, text: String(l.text) })) : [];
    const kind = d.kind === 'film' ? 'A short film' : 'A new song';

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}${d.studio ? ' by ' + esc(d.studio) : ''}</title>
<meta name="description" content="${esc(d.tagline)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${esc(d.tagline)}">
${safeUrl(d.cover) ? `<meta property="og:image" content="${esc(safeUrl(d.cover))}">` : ''}
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Instrument+Sans:wght@400..600&display=swap">
<style>
:root{--a:${accent};--ink:#f6f3ff;--ground:#140f3a}
*{box-sizing:border-box;margin:0}
body{background:var(--ground);color:var(--ink);font:17px/1.65 "Instrument Sans",system-ui,sans-serif;overflow-x:hidden}
.back{position:fixed;inset:-10%;z-index:-2;background:center/cover;filter:blur(60px) saturate(1.4);opacity:.45}
canvas{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}
main{max-width:66rem;margin:auto;padding:2rem 1.5rem 5rem}
.hero{min-height:88vh;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:3rem;align-items:center}
.hero.solo{grid-template-columns:minmax(0,1fr)}
h1{font:800 clamp(3rem,9vw,7.5rem)/.92 "Bricolage Grotesque",system-ui,sans-serif;letter-spacing:-.025em;margin-bottom:1.25rem;overflow-wrap:anywhere}
h2{font:700 1.8rem/1.2 "Bricolage Grotesque",system-ui,sans-serif;margin:5rem 0 1.25rem}
.by{color:var(--a);font-size:1.15rem;font-weight:600}
.tag{max-width:30rem;margin-top:.75rem}
.cover{width:100%;aspect-ratio:1;object-fit:cover;border-radius:6px;box-shadow:0 50px 80px -30px #000c;transform:perspective(900px) rotateX(var(--x,0deg)) rotateY(var(--y,0deg)) scale(var(--s,1));transition:transform .08s}
.links{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:2rem}
.links a{padding:.8rem 1.5rem;border-radius:4px;background:var(--a);color:#140f3a;font-weight:600;text-decoration:none}
.links a+a{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 2px var(--a)}
.count{display:flex;gap:1.5rem;margin-top:2rem;font:700 2.4rem/1 "Bricolage Grotesque",system-ui,sans-serif;font-variant-numeric:tabular-nums}
.count[hidden]{display:none}
.count small{display:block;font:400 .85rem "Instrument Sans",system-ui,sans-serif;opacity:.7;margin-top:.4rem}
.player{aspect-ratio:16/9;width:100%;border:0;border-radius:6px;background:#000;display:block;margin-bottom:.5rem}
audio{width:100%;margin-top:2rem}
.about{white-space:pre-line;overflow-wrap:anywhere;max-width:38rem}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.5rem 2rem}
dt{opacity:.65}
a{color:var(--a)}
footer{margin-top:6rem;opacity:.6;font-size:.9rem}
:root{--ground:${th.bg};--ink:${th.ink};--mark:${th.mark}}
h1,h2,.count{font-family:${th.font}}
.by,a,dt{color:var(--mark)}
.links a{background:${th.button};color:${th.buttonInk}}
.links a+a{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 2px var(--mark)}
${d.theme === 'night' || !d.theme ? '' : d.theme === 'cinema' ? '.back{opacity:.18}.hero{grid-template-columns:minmax(0,1fr);text-align:center;justify-items:center}.cover{order:-1;max-width:22rem}.links,.count{justify-content:center}.tag{margin-inline:auto}h1{font-weight:400}' : '.back{display:none}.cover{box-shadow:' + (d.theme === 'bold' ? '18px 18px 0 ' + th.ink : '0 20px 50px -30px #0006') + '}'}
.listen{margin-top:2rem;padding:1rem 2rem;border:0;border-radius:99px;background:${th.button};color:${th.buttonInk};font:700 1.15rem "Instrument Sans",system-ui,sans-serif;cursor:pointer}
.words{list-style:none;padding:0;margin:3rem auto;text-align:center;font:700 clamp(1.5rem,4vw,2.6rem)/1.35 ${th.font}}
.words li{opacity:.55;margin:.4rem 0;transition:opacity .2s,transform .2s}
.words li[data-t]{opacity:.28}
.words li.now{opacity:1;color:var(--mark);transform:scale(1.08)}
@media(max-width:760px){.hero{grid-template-columns:minmax(0,1fr);gap:2rem;align-content:center}.cover{order:-1;max-width:16rem}.hero{padding-top:1rem}}
</style>
</head>
<body>
${cover ? `<div class="back" style="background-image:url('${esc(cover).replace(/&#39;/g, '%27')}')"></div>` : ''}
<canvas aria-hidden="true"></canvas>
<main>
<header class="hero${cover ? '' : ' solo'}">
<div>
<h1>${title}</h1>
<p class="by">${kind}${d.studio ? ' by ' + esc(d.studio) : ''}${nice ? ', ' + nice : ''}</p>
${d.tagline ? `<p class="tag">${esc(d.tagline)}</p>` : ''}
${date ? `<div class="count" data-date="${date}" hidden></div>` : ''}
${song ? `<button type="button" class="listen">Play the song</button>` : ''}
${links.length ? `<nav class="links">${links.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</nav>` : ''}
</div>
${cover ? `<img class="cover" src="${esc(cover)}" alt="Cover art for ${title}">` : ''}
</header>
${song ? `<audio class="song" controls preload="auto" src="${song}"></audio>` : ''}
${sung.length ? `<ol class="words">${sung.map((l) => `<li${l.t === null ? '' : ` data-t="${+l.t.toFixed(2)}"`}>${esc(l.text)}</li>`).join('')}</ol>` : ''}
${video ? `<h2>Watch</h2><iframe class="player" src="${video}" title="${title} video" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>` : ''}
${videoLink ? `<p><a href="${esc(videoLink)}" target="_blank" rel="noopener">Open the video in a new tab</a></p>` : ''}
${audio ? `<audio controls preload="metadata" src="${esc(audio)}"></audio>` : ''}
${d.description ? `<h2>About</h2><p class="about">${esc(d.description)}</p>` : ''}
${credits.length ? `<h2>Credits</h2><dl>${credits.map(([r, n]) => `<dt>${esc(r)}</dt><dd>${esc(n)}</dd>`).join('')}</dl>` : ''}
<footer>${d.studio ? '© ' + esc(d.studio) : ''}</footer>
</main>
<script>
(function(){
var still=matchMedia('(prefers-reduced-motion: reduce)').matches,air='${air}';
if(${d.premiere === 'on'}&&!still){(function(){var o=document.createElement('button'),n=3;o.type='button';o.setAttribute('aria-label','Skip countdown');
o.style.cssText='position:fixed;inset:0;z-index:9;border:0;width:100%;cursor:pointer;color:#f6f3ff;background:#000;font:800 30vmin "Bricolage Grotesque",system-ui,sans-serif;display:grid;place-items:center';
o.innerHTML='<span style="display:grid;place-items:center;width:62vmin;height:62vmin;border-radius:50%;border:3px solid #f6f3ff"></span>';
var s=o.firstChild,t;function done(){clearInterval(t);o.remove()}o.onclick=done;document.body.appendChild(o);o.focus();
var from=Date.now();t=setInterval(function(){var e=(Date.now()-from)/1000,k=3-Math.floor(e);if(k<1)return done();s.textContent=k;s.style.background='conic-gradient(${accent}55 '+(e%1)*360+'deg,transparent 0)'},30)})()}
var player=document.querySelector('.song'),play=document.querySelector('.listen');
if(player&&play){var an,bins,cov=document.querySelector('.cover'),rows=[].slice.call(document.querySelectorAll('.words li[data-t]')),cur=-1;
play.onclick=function(){if(!an){try{var ac=new AudioContext(),src=ac.createMediaElementSource(player);an=ac.createAnalyser();an.fftSize=256;bins=new Uint8Array(128);src.connect(an);an.connect(ac.destination);ac.resume()}catch(e){}}
player.paused?player.play():player.pause()};
player.onplay=function(){play.textContent='Pause';beat()};player.onpause=player.onended=function(){play.textContent='Play the song';if(cov)cov.style.setProperty('--s',1)};
player.ontimeupdate=function(){var i=-1;rows.forEach(function(r,n){if(player.currentTime>=+r.dataset.t)i=n});if(i!==cur){if(rows[cur])rows[cur].classList.remove('now');cur=i;if(rows[i]){rows[i].classList.add('now');if(!player.paused)rows[i].scrollIntoView({block:'center',behavior:still?'auto':'smooth'})}}};
function beat(){if(player.paused)return;if(an&&cov&&!still){an.getByteFrequencyData(bins);cov.style.setProperty('--s',1+(bins[1]+bins[2]+bins[3])/765*.09)}requestAnimationFrame(beat)}}
var box=document.querySelector('.count');
if(box){var t=new Date(box.dataset.date+'T00:00:00');(function tick(){var s=Math.floor((t-new Date())/1000);box.hidden=s<=0;if(s<=0)return;
box.innerHTML=[['days',s/86400],['hours',s/3600%24],['minutes',s/60%60],['seconds',s%60]].map(function(p){return '<div>'+Math.floor(p[1])+'<small>'+p[0]+'</small></div>'}).join('');setTimeout(tick,1000)})()}
var img=document.querySelector('.cover');
if(img&&!still){addEventListener('pointermove',function(e){img.style.setProperty('--y',(e.clientX/innerWidth-.5)*14+'deg');img.style.setProperty('--x',(.5-e.clientY/innerHeight)*14+'deg')})}
if(still||air==='none')return;
var c=document.querySelector('canvas'),x=c.getContext('2d'),P=[];
function size(){c.width=innerWidth;c.height=innerHeight}size();addEventListener('resize',size);
for(var i=0;i<110;i++)P.push([Math.random(),Math.random(),.4+Math.random()]);
(function draw(){x.clearRect(0,0,c.width,c.height);x.strokeStyle='${th.ink}33';x.fillStyle='${th.mark}';
P.forEach(function(p){if(air==='rain'){p[1]=(p[1]+.012*p[2])%1;x.beginPath();x.moveTo(p[0]*c.width,p[1]*c.height);x.lineTo(p[0]*c.width-4,p[1]*c.height+22*p[2]);x.stroke()}
else{p[1]=(p[1]-.0015*p[2]+1)%1;x.globalAlpha=.7*p[1];x.beginPath();x.arc(p[0]*c.width+Math.sin(p[1]*20+p[2]*9)*12,p[1]*c.height,2*p[2],0,7);x.fill();x.globalAlpha=1}});
requestAnimationFrame(draw)})()
})();
</script>
</body>
</html>`;
  }

  const api = { esc, safeUrl, embedUrl, parsePairs, normaliseTags, parseIdeas, buildPrompt, templateIdeas, buildPage, pickHook, parseArt, themeFor };
  if (typeof module !== 'undefined') module.exports = api; else root.Kit = api;
})(this);
