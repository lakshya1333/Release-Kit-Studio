const test = require('node:test');
const assert = require('node:assert');
const Kit = require('../lib.js');

test('accepts the common YouTube and Vimeo link shapes', () => {
  const want = 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ';
  for (const u of ['https://youtu.be/aqz-KE-bpKQ?si=x', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    'https://youtube.com/shorts/aqz-KE-bpKQ', 'https://m.youtube.com/live/aqz-KE-bpKQ']) assert.equal(Kit.embedUrl(u), want);
  assert.equal(Kit.embedUrl('https://vimeo.com/76979871'), 'https://player.vimeo.com/video/76979871');
  assert.equal(Kit.embedUrl('https://evil.example/watch?v=aqz-KE-bpKQ'), '');
});

test('user text cannot inject markup or script links', () => {
  const html = Kit.buildPage({ title: '<img src=x onerror=alert(1)>', links: 'Bad: javascript:alert(1)', cover: '"><script>', accent: 'red;}</style>' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('"><script>'));
  assert.ok(!html.includes('red;}'));
});

test('reads AI JSON wrapped in code fences and cleans hashtags', () => {
  const r = Kit.parseIdeas('```json\n{"titles":["A"],"hashtags":["#New Music","newmusic","बारिश"]}\n```');
  assert.deepEqual(r.hashtags, ['#NewMusic', '#बारिश']);
  assert.throws(() => Kit.parseIdeas('sorry'), /no JSON/);
});

test('credits split on the first "colon space"', () => {
  assert.deepEqual(Kit.parsePairs('Music: A B\nSite: https://x.com'), [['Music', 'A B'], ['Site', 'https://x.com']]);
});

test('finds the loudest part of a song', () => {
  const rate = 1000, song = new Float32Array(rate * 40).fill(0.1);
  song.fill(0.9, rate * 20, rate * 30);
  assert.equal(Kit.pickHook(song, rate, 10), 20);
  assert.equal(Kit.pickHook(new Float32Array(rate * 3), rate, 15), 0);
});

test('art director reply is limited to known values', () => {
  const a = Kit.parseArt('{"accent":"red","atmosphere":"snow","look":"vinyl","tagline":"Hi"}');
  assert.deepEqual([a.accent, a.air, a.look, a.tagline], ['', '', 'vinyl', 'Hi']);
});

test('templates keep text readable on any accent', () => {
  assert.equal(Kit.themeFor('bold', '#ffee00').ink, '#120a2a');
  assert.equal(Kit.themeFor('bold', '#220055').ink, '#ffffff');
  assert.equal(Kit.themeFor('nope', 'bad').bg, '#140f3a');
});

test('living page embeds only real audio and escapes lyrics', () => {
  const lines = [{ text: '<b>hi</b>', t: 1.5 }, { text: 'later' }];
  const html = Kit.buildPage({ song: 'data:audio/wav;base64,AAAA', lines });
  assert.ok(html.includes('<li data-t="1.5">&lt;b&gt;hi&lt;/b&gt;</li><li>later</li>'));
  assert.ok(!Kit.buildPage({ song: '"><script>', lines }).includes('<audio class="song"'));
});
