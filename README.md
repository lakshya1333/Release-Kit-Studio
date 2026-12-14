# Release Kit

**Drop in a cover and a song. Get a release.**

Release Kit is a browser tool for independent musicians and small film studios. It turns two files into a vertical reel, a YouTube thumbnail, a release page and a lyric card. No account, no server, no build step.

**Live:** https://releasekit-studio.vercel.app/

Made by [**Lakshya Jain**](https://www.linkedin.com/in/lakshya-jain-490ab9211/).

![The start screen](docs/start.png)

## What you get

| | |
|---|---|
| **Reel** | A 720x1280 video that moves with your music: poster, vinyl or film look, beat effects and timed lyrics |
| **Thumbnail** | A 1280x720 PNG for YouTube |
| **Release page** | One HTML file with your trailer, links, credits, countdown and an optional 3, 2, 1 premiere opening |
| **Living page** | The page plays your song, the cover pulses and the lyrics light up like karaoke |
| **Lyric card** | Your best line as a 1080x1350 image |
| **YouTube copy** | Titles, description, hashtags and an Instagram caption in English, Hindi or Hinglish (Google Gemini) |
| **Announcements** | One-click Discord post, plus a bot that posts new YouTube uploads by itself |

![The ready screen](docs/ready.png)

Four templates (**Night, Cinema, Bold poster, Clean**) restyle the reel, thumbnail, page and card together.

![A lyric card in the Bold poster template](docs/templates.png)

## How to use it

1. Drop your cover art and song, then press **Make my release**. It finds the loudest part of the song and builds the reel.
2. Pick a template.
3. Download what you need.
4. Want more? Add lyrics, AI titles, links and credits, or announce it, from the cards on the same screen.

No files handy? Press **See an example**.

## Run it on your computer

    python3 -m http.server 8000      # Windows: py -m http.server 8000

Then open http://localhost:8000 in Chrome or Edge.

**AI features (optional):** get a free key from [Google AI Studio](https://aistudio.google.com/apikey) and paste it under Edit details → Idea → AI settings.

## Put it online

GitHub repo → Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`.

## Release bot: YouTube to Discord

1. Discord: channel settings → Integrations → Webhooks → New webhook → copy the link.
2. GitHub: Settings → Secrets and variables → Actions. Add the **secret** `DISCORD_WEBHOOK_URL` and the **variable** `YT_CHANNEL_ID` (starts with `UC`).
3. Actions → Release bot → Run workflow. The first run only notes existing videos. Later uploads are posted.

It checks about every 30 minutes. GitHub can delay scheduled runs.

## Privacy and keys

- No key or webhook is stored in this repository.
- Your Gemini key is sent only to Google. It is saved in your browser only if you tick "Remember".
- Your cover and song stay on your device. The exception: the AI art director sends the cover to Google when you ask it to.
- The living page contains your song, so anyone with that file can save it.

## Good to know

- The reel records in real time, so keep the tab visible. It saves as MP4 where the browser supports it, otherwise WebM.
- The song is not kept after a page refresh.
- For the living page, use an audio file under 15 MB (MP3 is best).
- Use only music and artwork you have the rights to.

## How it is built

Plain HTML, CSS and JavaScript. Canvas and Web Audio draw the reel, MediaRecorder saves it and GitHub Actions runs the bot.

| File | What it does |
|---|---|
| `lib.js` | Page builder, link and text safety, templates, loudest-part finder |
| `studio.js` | Reel, thumbnail, lyric card and audio |
| `app.js`, `ui.js`, `start.js`, `magic.js` | Forms, screens, first visit, AI art director |
| `bot/` | The YouTube to Discord bot |
| `tests/` | Run with `node --test` (Node 18+) |

Fonts: Bricolage Grotesque and Instrument Sans (see `fonts/LICENSE.txt`).
