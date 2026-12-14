# How I built it

**Choice:** release day for a studio means copy, a reel, a thumbnail, a page and an announcement. So I built one tool that covers all three task options.

**Build:** plain HTML, CSS and JavaScript. Canvas and Web Audio draw the reel, MediaRecorder saves it, GitHub Actions runs the bot. No server, so hosting is free and no secret sits in the repo.

**Tools:** Claude for writing and testing the code, Google Gemini API for the AI features.

**What changed along the way:** the first screens were too much for a new user, so it now starts with two files and one button, and shows the extras afterwards as named cards.

**Trade-offs:** reels record in real time, users bring their own Gemini key, and the release page has to be hosted by the user.

**Next:**
- A Publish button that gives the release page a link
- AI features without needing a key (a small server with usage limits)
- Keep the song after a refresh
- Faster-than-real-time video export
