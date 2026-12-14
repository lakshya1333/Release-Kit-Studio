const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

test('first run stays quiet, later runs post only new videos, once', async () => {
  const { run } = await import('../bot/release-bot.mjs');
  const entry = (id, title) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title></entry>`;
  let xml = entry('old', 'Old');
  const posts = [];
  const fetch = async (url, opts) => {
    if (opts) posts.push(JSON.parse(opts.body).content);
    return { ok: true, text: async () => xml };
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-'));
  const args = { channel: 'UCx', webhook: 'https://discord.test', stateFile: path.join(dir, 'seen.json'), fetch };
  assert.equal(await run(args), 0);
  xml = entry('new', 'Rain &amp; Boats') + xml;
  assert.equal(await run(args), 1);
  assert.equal(await run(args), 0);
  assert.equal(posts.length, 1);
  assert.match(posts[0], /Rain & Boats[\s\S]*youtu\.be\/new/);
});
