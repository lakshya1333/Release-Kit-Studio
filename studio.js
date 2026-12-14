// Reel and thumbnail renderer. Everything is drawn on canvas and stays in the browser.
const Studio = (() => {
  const el = (id) => document.getElementById(id);
  const reel = el('reel'), rx = reel.getContext('2d');
  const thumb = el('thumb'), tx = thumb.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DISPLAY = 'Display, system-ui, sans-serif';
  let d = {}, art = null, artSrc = '';
  let audio, analyser, tape, buffer, source, startedAt = 0, offset = 0, recorder;
  let times = [], tapping = false;
  let average = 0, hit = 0, lastHit = 0;
  const bins = new Uint8Array(128);
  const drops = Array.from({ length: 140 }, (_, i) => [(i * 0.6180339) % 1, (i * 0.4142135) % 1, 0.4 + ((i * 0.7320508) % 1)]);

  const theme = () => Kit.themeFor(d.theme, d.accent);
  const say = (m, bad) => { el('reelStatus').textContent = m; el('reelStatus').className = bad ? 'status error' : 'status'; };

  function ctx() {
    if (!audio) {
      audio = new AudioContext();
      analyser = audio.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      analyser.connect(audio.destination);
      tape = audio.createMediaStreamDestination();
      analyser.connect(tape);
    }
    return audio;
  }

  // Break text into lines and shrink until it fits.
  function fit(g, text, width, size, maxLines, font = DISPLAY) {
    for (;; size -= 4) {
      g.font = `800 ${size}px ${font}`;
      const lines = [''];
      for (const word of text.split(/\s+/)) {
        const next = (lines[lines.length - 1] + ' ' + word).trim();
        if (g.measureText(next).width <= width || !lines[lines.length - 1]) lines[lines.length - 1] = next;
        else lines.push(word);
      }
      const ok = lines.length <= maxLines && lines.every((l) => g.measureText(l).width <= width);
      if (ok || size <= 28) return { lines: lines.slice(0, maxLines), size };
    }
  }

  // Blurred backdrop, built once per cover so each frame stays cheap.
  let backdrop;
  function makeBackdrop() {
    backdrop = document.createElement('canvas');
    backdrop.width = backdrop.height = 48;
    const b = backdrop.getContext('2d');
    if (art) b.drawImage(art, 0, 0, 48, 48);
  }
  function paintBack(g, w, h, zoom) {
    const th = theme();
    g.fillStyle = th.bg;
    g.fillRect(0, 0, w, h);
    if (art && th.blur) {
      const side = Math.max(w, h) * zoom;
      g.globalAlpha = th.blur;
      g.imageSmoothingQuality = 'high';
      g.drawImage(backdrop, (w - side) / 2, (h - side) / 2, side, side);
      g.globalAlpha = 1;
      const shade = g.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, 'rgba(0,0,0,.2)');
      shade.addColorStop(1, 'rgba(0,0,0,.75)');
      g.fillStyle = shade;
      g.fillRect(0, 0, w, h);
    }
  }

  function weather(g, w, h, t, beat) {
    if (d.air === 'none' || still) return;
    const inFilm = el('look').value === 'film' && g === rx;
    g.strokeStyle = inFilm ? '#ffffff44' : theme().ink + '44';
    g.lineWidth = 2;
    g.fillStyle = inFilm ? theme().accent : theme().mark;
    for (const [x, y, s] of drops) {
      g.beginPath();
      if (d.air === 'embers') {
        const yy = (((y - t * 0.05 * s) % 1) + 1) % 1;
        g.globalAlpha = yy * 0.8;
        g.arc(x * w + Math.sin(t + s * 9) * 20, yy * h, s * 3 * (1 + beat), 0, 7);
        g.fill();
      } else {
        const yy = (y + t * 0.7 * s) % 1;
        g.moveTo(x * w, yy * h);
        g.lineTo(x * w - 8, yy * h + 40 * s);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  const lines = () => el('lyrics').value.split('\n').map((l) => l.trim()).filter(Boolean);

  // Which line shows at this moment: tapped times if present, else an even spread over the reel.
  function lyricNow() {
    const all = lines();
    if (!source || !all.length) return null;
    const elapsed = audio.currentTime - startedAt, pos = offset + elapsed;
    let i = -1, since = 0;
    if (times.length) {
      while (i + 1 < times.length && times[i + 1] <= pos) i++;
      if (i >= 0) since = pos - times[i];
    } else {
      const each = Math.min(+el('length').value, buffer.duration - offset) / all.length;
      i = Math.min(all.length - 1, Math.floor(elapsed / each));
      since = elapsed - i * each;
    }
    return i < 0 || !all[i] ? null : { text: all[i], since };
  }

  function drawLyric(y) {
    const now = lyricNow();
    if (!now) return;
    const ease = still ? 1 : Math.min(1, now.since / 0.25);
    const text = fit(rx, now.text, 620, 52, 2);
    rx.save();
    rx.globalAlpha = ease;
    rx.textAlign = 'center';
    const film = el('look').value === 'film', th = theme();
    rx.fillStyle = film ? '#fff' : th.ink;
    rx.shadowColor = film || th.dark ? '#000' : th.bg;
    rx.shadowBlur = 18;
    text.lines.forEach((l, i) => rx.fillText(l, 360, y + i * text.size * 1.1 + (1 - ease) * 24));
    rx.restore();
  }

  // Film grain tile, made once.
  const grain = document.createElement('canvas');
  grain.width = grain.height = 256;
  {
    const g = grain.getContext('2d'), px = g.createImageData(256, 256);
    for (let i = 0; i < px.data.length; i += 4) {
      px.data[i] = px.data[i + 1] = px.data[i + 2] = Math.random() * 255;
      px.data[i + 3] = 34;
    }
    g.putImageData(px, 0, 0);
  }

  function drawFilm(t, beat) {
    rx.fillStyle = '#000';
    rx.fillRect(0, 0, 720, 1280);
    rx.save();
    rx.beginPath();
    rx.rect(0, 220, 720, 840);
    rx.clip();
    // Slow push-in on the artwork, like a title sequence.
    const side = 860 * (still ? 1 : 1.04 + 0.04 * Math.sin(t / 5) + beat * 0.03);
    if (art) rx.drawImage(art, 360 - side / 2, 640 - side / 2, side, side);
    else { rx.fillStyle = '#241d5c'; rx.fillRect(0, 220, 720, 840); }
    const shade = rx.createLinearGradient(0, 700, 0, 1060);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,.85)');
    rx.fillStyle = shade;
    rx.fillRect(0, 700, 720, 360);
    weather(rx, 720, 1280, t, beat);
    if (!still) {
      const dx = Math.random() * 256, dy = Math.random() * 256;
      for (let x = -dx; x < 720; x += 256) for (let y = 220 - dy; y < 1060; y += 256) rx.drawImage(grain, x, y);
    }
    rx.restore();
    rx.textAlign = 'center';
    rx.fillStyle = '#fff';
    const name = fit(rx, d.title || 'Your title', 640, 72, 2);
    name.lines.forEach((l, i) => rx.fillText(l, 360, 190 - (name.lines.length - 1 - i) * name.size));
    rx.fillStyle = d.accent || '#ffb627';
    rx.font = `600 32px ${DISPLAY}`;
    rx.fillText(d.studio || '', 360, 1130, 640);
    drawLyric(950);
  }

  function progress() {
    const button = el('record'), taping = recorder && recorder.state === 'recording' && source;
    const label = taping ? `Recording, ${Math.max(0, Math.ceil(Math.min(+el('length').value, buffer.duration - offset) - (audio.currentTime - startedAt)))}s left` : 'Record reel';
    if (button.textContent !== label) button.textContent = label;
    const mirror = el('getReel');
    mirror.disabled = !!taping;
    mirror.textContent = taping ? label : 'Download reel';
    if (!source || !buffer) return;
    const done = Math.min(1, (audio.currentTime - startedAt) / +el('length').value);
    rx.fillStyle = el('look').value === 'film' ? '#fff' : theme().ink;
    rx.fillRect(0, 1270, 720 * done, 10);
  }

  // A drum hit is bass jumping above its recent average. At most about 3 a second, to stay easy on the eyes.
  function detectHit(now, bass) {
    if (bass > average * 1.25 && bass > 0.25 && now - lastHit > 340) { hit = 1; lastHit = now; }
    average = average * 0.9 + bass * 0.1;
    hit *= 0.86;
  }

  function drawReel(now) {
    if (source) analyser.getByteFrequencyData(bins); else bins.fill(0);
    detectHit(now, (bins[0] + bins[1] + bins[2]) / 765);
    const punch = still || el('beats').value === 'off' || !source ? 0 : hit;
    rx.fillStyle = '#000';
    rx.fillRect(0, 0, 720, 1280);
    rx.save();
    rx.translate(360 + (Math.random() - 0.5) * 16 * punch, 640 + (Math.random() - 0.5) * 16 * punch);
    rx.scale(1 + 0.05 * punch, 1 + 0.05 * punch);
    rx.translate(-360, -640);
    drawScene(now);
    rx.restore();
    if (punch > 0.05) {
      rx.globalAlpha = 0.16 * punch;
      rx.fillStyle = d.accent || '#ffb627';
      rx.fillRect(0, 0, 720, 1280);
      rx.globalAlpha = 1;
    }
    progress();
  }

  function drawScene(now) {
    const w = 720, h = 1280, t = now / 1000, th = theme(), accent = th.mark;
    const beat = still ? 0 : (bins[1] + bins[2] + bins[3] + bins[4]) / 1020;
    if (el('look').value === 'film') { drawFilm(t, beat); return; }
    paintBack(rx, w, h, 1.15 + beat * 0.12);
    weather(rx, w, h, t, beat);

    const cx = w / 2, cy = 500, size = 500 * (1 + beat * 0.05);
    rx.save();
    rx.shadowColor = accent;
    rx.shadowBlur = 30 + beat * 90;
    if (el('look').value === 'vinyl') {
      rx.translate(cx, cy);
      for (let i = 0; i < 96; i++) {
        const k = i % 24, a = (i / 96) * Math.PI * 2, v = bins[(k < 12 ? k : 23 - k) + 1] / 255;
        rx.save();
        rx.rotate(a);
        rx.fillStyle = i % 2 ? accent : (d.theme === 'bold' || d.theme === 'clean' ? th.accent === th.bg ? th.ink : th.accent : '#ff3d7f');
        rx.fillRect(-4, -(size / 2 + 14) - v * 90, 8, 6 + v * 90);
        rx.restore();
      }
      rx.rotate(still ? 0 : t * 0.6);
      rx.beginPath();
      rx.arc(0, 0, size / 2, 0, 7);
      rx.fillStyle = '#0b0720';
      rx.fill();
      rx.shadowBlur = 0;
      rx.clip();
      if (art) rx.drawImage(art, -size / 2, -size / 2, size, size);
      rx.fillStyle = '#140f3a';
      rx.beginPath();
      rx.arc(0, 0, 26, 0, 7);
      rx.fill();
    } else {
      const x = cx - size / 2, y = cy - size / 2;
      rx.fillStyle = '#241d5c';
      rx.fillRect(x, y, size, size);
      rx.shadowBlur = 0;
      if (art) rx.drawImage(art, x, y, size, size);
    }
    rx.restore();

    rx.textAlign = 'center';
    rx.fillStyle = th.ink;
    const sung = lines().length > 0, top = sung ? 852 : 890;
    const name = fit(rx, d.title || 'Your title', 640, sung ? 72 : 104, 2, th.font);
    name.lines.forEach((line, i) => rx.fillText(line, cx, top + i * name.size));
    rx.fillStyle = accent;
    rx.font = `600 36px ${DISPLAY}`;
    rx.fillText(d.studio || '', cx, top + name.lines.length * name.size, 640);
    drawLyric(1064);

    if (el('look').value !== 'vinyl') {
      for (let i = 0; i < 48; i++) {
        const v = bins[i + 1] / 255;
        rx.fillStyle = i % 2 ? accent : (d.theme === 'bold' || d.theme === 'clean' ? th.accent === th.bg ? th.ink : th.accent : '#ff3d7f');
        rx.fillRect(48 + i * 13, 1200 - v * 110, 8, 6 + v * 110);
      }
    }
  }

  function drawThumb() {
    const th = theme();
    paintBack(tx, 1280, 720, 1.1);
    if (art) {
      tx.save();
      tx.translate(970, 360);
      tx.rotate(0.05);
      tx.shadowColor = '#000a';
      tx.shadowBlur = 50;
      tx.drawImage(art, -255, -255, 510, 510);
      tx.restore();
    }
    const width = art ? 610 : 1140;
    const name = fit(tx, d.title || 'Your title', width, 150, 3, th.font);
    let y = 360 - ((name.lines.length - 1) * name.size) / 2;
    tx.textAlign = 'left';
    tx.fillStyle = th.ink;
    tx.shadowColor = '#000a';
    tx.shadowBlur = th.blur ? 24 : 0;
    name.lines.forEach((line) => { tx.fillText(line, 70, y); y += name.size; });
    tx.shadowBlur = 0;
    tx.fillStyle = th.mark;
    tx.fillRect(70, y - name.size * 0.65, 160, 14);
    tx.font = `600 40px ${DISPLAY}`;
    tx.fillText([d.kind === 'film' ? 'Short film' : 'Official music video', d.studio].filter(Boolean).join(' by '), 70, y - name.size * 0.65 + 75, width);
  }

  function update(next) {
    d = next;
    if (d.cover !== artSrc) {
      artSrc = d.cover;
      if (!d.cover) { art = null; makeBackdrop(); }
      else {
        const img = new Image();
        img.onload = () => { art = img; makeBackdrop(); drawThumb(); drawCard(); };
        img.src = d.cover;
      }
    }
    drawThumb();
    drawCard();
  }

  function stop() {
    if (source) { source.onended = null; source.stop(); source = null; }
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    el('play').textContent = 'Play';
    el('record').disabled = false;
    if (tapping) {
      tapping = false;
      el('tap').textContent = 'Time the lyrics';
      lyricSay(times.length + ' of ' + lines().length + ' lines timed.');
    }
  }

  async function start(whole) {
    stop();
    await ctx().resume();
    offset = Math.max(0, Math.min(+el('start').value || 0, buffer.duration - 1));
    source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    source.onended = stop;
    startedAt = audio.currentTime;
    whole ? source.start(0, offset) : source.start(0, offset, +el('length').value);
    el('play').textContent = 'Stop';
  }

  const lyricSay = (m) => { el('lyricStatus').textContent = m; };
  function mark() {
    times.push(offset + audio.currentTime - startedAt);
    if (times.length >= lines().length) {
      tapping = false;
      el('tap').textContent = 'Time the lyrics';
      lyricSay('All lines timed. Press Play to check.');
    } else lyricSay('Next: ' + lines()[times.length]);
  }
  el('tap').onclick = async () => {
    if (tapping) return mark();
    if (!buffer) return lyricSay('Add a song first, or try the example.');
    if (!lines().length) return lyricSay('Paste your lyrics first.');
    document.querySelector('[data-tab=reel]').click();
    times = [];
    await start(true); // lyrics can be timed through the whole song
    tapping = true;
    el('tap').textContent = 'Show next line';
    el('tap').blur();
    lyricSay('Press Space when you hear: ' + lines()[0]);
  };
  addEventListener('keydown', (e) => {
    if (!tapping || e.code !== 'Space' || e.repeat) return;
    e.preventDefault();
    mark();
  });

  el('play').onclick = () => {
    if (!buffer) return say('Add a song first, or try the example.', true);
    source ? stop() : start();
  };

  el('record').onclick = async () => {
    if (!buffer) return say('Add a song first, or try the example.', true);
    if (!window.MediaRecorder) return say('This browser cannot record video. Use Chrome or Edge.', true);
    await start();
    const type = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    const stream = new MediaStream([...reel.captureStream(30).getVideoTracks(), ...tape.stream.getAudioTracks()]);
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6000000 });
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(chunks, { type }));
      a.download = 'reel.' + ext;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say('Saved reel.' + ext + ' to your downloads.');
    };
    recorder.start(250);
    el('record').disabled = true;
    say('Recording. Keep this tab visible until it finishes.');
  };

  el('audioFile').onchange = () => load(el('audioFile').files[0]);
  async function load(file) {
    if (!file) return false;
    stop();
    try {
      buffer = await ctx().decodeAudioData(await file.arrayBuffer());
      songFile = file;
      songUrl = '';
      times = [];
      say('Song ready. Press Play.');
      return true;
    } catch {
      say('That audio file could not be read. Try an MP3 or WAV.', true);
      return false;
    }
  }

  // A short original loop made in code, so the example needs no audio file.
  function demoTrack() {
    stop();
    const rate = 44100, secs = 32, out = ctx().createBuffer(1, rate * secs, rate), a = out.getChannelData(0);
    const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
    for (let i = 0; i < a.length; i++) {
      const t = i / rate, beat = t % 0.6, chord = chords[Math.floor(t / 2.4) % 4];
      const kick = Math.sin(2 * Math.PI * (50 * beat + 3 * (1 - Math.exp(-beat * 30)))) * Math.exp(-beat * 9);
      const pad = chord.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) * 0.07;
      const step = t % 0.3, note = chord[Math.floor(t / 0.3) % 3] * 4;
      a[i] = kick * 0.55 + pad + Math.sin(2 * Math.PI * note * step) * Math.exp(-step * 14) * 0.14;
    }
    buffer = out;
    songFile = null;
    songUrl = '';
    say('Example song ready. Press Play.');
  }

  let songFile = null, songUrl = '';
  const dataUrl = (blob) => new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });

  // The built-in example has no file, so write it out as a small WAV.
  function wav() {
    const all = buffer.getChannelData(0), rate = buffer.sampleRate / 2, n = Math.floor(all.length / 2);
    const out = new DataView(new ArrayBuffer(44 + n * 2));
    const text = (at, s) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); out.setUint32(16, 16, true);
    out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true);
    out.setUint16(32, 2, true); out.setUint16(34, 16, true); text(36, 'data'); out.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, all[i * 2])) * 32767, true);
    return new Blob([out], { type: 'audio/wav' });
  }

  // Returns a message if the song cannot go inside the page.
  async function prepareSong() {
    if (!buffer) return 'Add a song first.';
    const blob = songFile || wav();
    if (blob.size > 15e6) return 'That song file is over 15 MB. Use an MP3 to put it in the page.';
    const url = await dataUrl(blob);
    songUrl = url.startsWith('data:audio/') ? url : url.replace(/^data:[^;]*/, 'data:audio/mpeg');
    return '';
  }

  const pageExtras = () => ({
    song: el('living').value === 'on' ? songUrl : '',
    lines: lines().map((text, i) => ({ text, t: times[i] }))
  });

  // ----- lyric card -----
  const card = el('card'), cx = card.getContext('2d');
  function drawCard() {
    const all = lines();
    const pick = el('cardLine');
    if (pick.dataset.lines !== all.join('\n')) {
      const keep = pick.value;
      pick.dataset.lines = all.join('\n');
      pick.replaceChildren(...(all.length ? all : ['']).map((l, i) => new Option(l || 'Add lyrics first', i)));
      if (all[keep]) pick.value = keep;
    }
    const th = theme();
    paintBack(cx, 1080, 1350, 1.15);
    cx.textAlign = 'center';
    cx.fillStyle = th.ink;
    const words = fit(cx, all[+pick.value] || d.tagline || 'Your best line goes here', 900, 130, 4, th.font);
    let y = 500 - ((words.lines.length - 1) * words.size * 1.1) / 2;
    words.lines.forEach((l) => { cx.fillText(l, 540, y); y += words.size * 1.1; });
    cx.fillStyle = th.mark;
    cx.fillRect(460, 800, 160, 12);
    if (art) cx.drawImage(art, 90, 1040, 220, 220);
    cx.textAlign = 'left';
    cx.fillStyle = th.ink;
    const x = art ? 350 : 90;
    const name = fit(cx, d.title || 'Your title', 1000 - x, 64, 1, th.font);
    cx.fillText(name.lines[0], x, 1140);
    cx.font = `600 40px ${DISPLAY}`;
    cx.fillStyle = th.mark;
    cx.fillText(d.studio || '', x, 1205, 1000 - x);
  }
  el('cardLine').onchange = drawCard;
  el('saveCard').onclick = () => {
    const a = document.createElement('a');
    a.href = card.toDataURL('image/png');
    a.download = 'lyric-card.png';
    a.click();
  };

  document.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-selected', t === tab));
      ['reel', 'thumb', 'page', 'card'].forEach((n) => (el(n + 'Panel').hidden = n !== tab.dataset.tab));
      drawCard();
    };
  });

  el('saveThumb').onclick = () => {
    const a = document.createElement('a');
    a.href = thumb.toDataURL('image/png');
    a.download = 'thumbnail.png';
    a.click();
  };

  makeBackdrop();
  document.fonts.load(`800 100px Display`).then(drawThumb);
  (function loop(now) { if (!el('reelPanel').hidden) drawReel(now || 0); requestAnimationFrame(loop); })();

  // Used by the Magic button: choose the best part and a matching style, then play it.
  async function magic() {
    if (!buffer) return 'Add a song first.';
    const length = Math.min(15, Math.floor(buffer.duration));
    const samples = buffer.getChannelData(0);
    const at = Kit.pickHook(samples, buffer.sampleRate, length);
    // Loudness of the chosen part and how often it jumps decide the look.
    const step = Math.floor(buffer.sampleRate / 20);
    let jumps = 0, sum = 0, last = 0, n = 0;
    for (let i = Math.floor(at * buffer.sampleRate); i + step < Math.min(samples.length, (at + length) * buffer.sampleRate); i += step, n++) {
      let e = 0;
      for (let j = i; j < i + step; j += 8) e += samples[j] * samples[j];
      e = Math.sqrt(e / (step / 8));
      if (e > last * 1.35 && e > 0.05) jumps++;
      last = e; sum += e;
    }
    const loud = sum / n, busy = jumps / length;
    const look = d.kind === 'film' || loud < 0.08 ? 'film' : busy > 1.2 ? 'vinyl' : 'poster';
    const hex = d.accent || '#ffb627';
    const air = parseInt(hex.slice(1, 3), 16) > parseInt(hex.slice(5, 7), 16) ? 'embers' : 'rain';
    el('start').value = at;
    el('length').value = [...el('length').options].some((o) => +o.value === length) ? length : 15;
    el('look').value = look;
    el('air').value = air;
    el('beats').value = 'on';
    el('air').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-tab=reel]').click();
    await start();
    return `Loudest part starts at ${at}s. ${look[0].toUpperCase() + look.slice(1)} look with ${air}. Press Record reel to save it.`;
  }

  return { update, demoTrack, magic, prepareSong, pageExtras, load, hasSong: () => !!buffer, resetTiming: () => { times = []; el('lyricStatus').textContent = 'Untimed lines are spread evenly.'; } };
})();
