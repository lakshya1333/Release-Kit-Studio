// Magic button and AI art director.
$('magic').onclick = async () => {
  const say = (m) => ($('magicStatus').textContent = m);
  if (!cover) return say('Add a cover image first.');
  say(await Studio.magic());
};

$('director').onclick = async () => {
  const say = (m, bad) => { $('artStatus').textContent = m; $('artStatus').className = bad ? 'status error' : 'status'; };
  const key = $('key').value.trim();
  if (!cover.startsWith('data:image/jpeg;base64,')) return say('Add a cover image first.', true);
  if (!key) return say('Add your Gemini key in step 1, under AI settings.', true);
  $('director').disabled = true;
  say('Looking at your cover…');
  try {
    const prompt = `You are the art director for the release of a ${$('kind').value === 'film' ? 'short film' : 'song'} called "${$('title').value}". Topic: ${$('topic').value}. Study the cover. Reply with JSON only: "accent": a bright hex colour from or matching the art that reads well on dark navy; "atmosphere": rain, embers or none; "look": poster, vinyl or film; "tagline": under 90 characters in ${$('language').value}; "reason": one short sentence.`;
    const text = await askGemini($('model').value.trim(), key, [
      { type: 'text', text: prompt },
      { type: 'image', data: cover.split(',')[1], mime_type: 'image/jpeg' }
    ]);
    const art = Kit.parseArt(text);
    for (const id of ['accent', 'air', 'look', 'tagline']) if (art[id]) $(id).value = art[id];
    render();
    say(art.reason || 'Style applied.');
  } catch (err) {
    say(err.message, true);
  } finally {
    $('director').disabled = false;
  }
};
