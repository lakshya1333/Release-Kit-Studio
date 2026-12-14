// Posts new uploads from a YouTube channel to Discord. No dependencies.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

export function parseFeed(xml) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: (e.match(/<yt:videoId>([\w-]+)<\/yt:videoId>/) || [])[1],
    title: decode((e.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '')
  })).filter((v) => v.id);
}

export async function run({ channel, webhook, stateFile, fetch = globalThis.fetch }) {
  if (!channel || !webhook) throw new Error('Set YT_CHANNEL_ID and DISCORD_WEBHOOK_URL.');
  const feed = await fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + encodeURIComponent(channel));
  if (!feed.ok) throw new Error('YouTube feed failed: ' + feed.status);
  const videos = parseFeed(await feed.text());
  const saved = await readFile(stateFile, 'utf8').then(JSON.parse).catch(() => null);
  const seen = new Set(saved || []);
  let posted = 0;
  const save = () => writeFile(stateFile, JSON.stringify([...seen].slice(-200)) + '\n');
  // First run only remembers what exists, so old videos are not posted.
  if (!saved) {
    videos.forEach((v) => seen.add(v.id));
    await save();
    return posted;
  }
  for (const v of videos.filter((x) => !seen.has(x.id)).reverse()) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: `New release: **${v.title}**\nhttps://youtu.be/${v.id}`.slice(0, 2000), allowed_mentions: { parse: [] } })
    });
    if (!res.ok) throw new Error('Discord post failed: ' + res.status);
    seen.add(v.id);
    await save();
    posted++;
  }
  return posted;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = await run({ channel: process.env.YT_CHANNEL_ID, webhook: process.env.DISCORD_WEBHOOK_URL, stateFile: new URL('./seen.json', import.meta.url) });
  console.log(`Posted ${n} new video(s).`);
}
