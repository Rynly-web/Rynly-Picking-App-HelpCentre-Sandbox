# V35 — YouTube mute by default

Install from the existing **V34 Sandbox** checkout. Do not overwrite folders, change production settings, or modify the picking app. The installer requires Python 3, Node and the local `ruamel.yaml` package (also used by V28). No runtime dependency, API key or backend is added.

## Install

1. Verify `git status --short`, `git remote -v`, and `git branch --show-current`. Stop if there are unsaved changes or the checkout is not Sandbox main. `git pull --ff-only origin main`; `git branch backup-before-v35`.
2. From the root, extract the ZIP to a temporary directory and copy only `tools/install-v35.py`, `tools/test-v35.cjs` and `docs/V35-YOUTUBE-MUTE-DEFAULT.md` into their respective folders.
3. `python3 tools/install-v35.py --check` (read-only), then `python3 tools/install-v35.py --apply` if successful. If any expected anchor is missing, stop and review the actual local files; do not force the update.
4. `node tools/test-v35.cjs`, `node tools/test-v28.cjs`, `node tools/test-v32.cjs`, `node tools/test-v33.cjs`, `node tools/test-v34.cjs`, `node tools/check-content.cjs`, `git diff --check`.
5. `git diff -- .pages.yml content/site.json` — only the new field/setting should appear. `git diff --exit-code -- content/guides.json content/faqs.json content/support.json content/sections.json assets/css/ assets/js/search.js .github/` should produce no output.
6. `python3 -m http.server 8000`; open http://localhost:8000/ and test the actual YouTube player. Stop the server after testing. Stage only the changed files listed by `git status`; commit and push to Sandbox main after reviewing the diff.

## Editor use

Open **Homepage & search settings** in Pages CMS. The boolean **YouTube videos muted by default (all videos)** is initially ON. Save OFF to stop requesting mute; normal YouTube audio preferences then apply (not forced unmute). The setting is independent of captions and caption size. Every newly instantiated YouTube player applies it once on `onReady`, not on play/pause/seek/caption changes. A viewer can manually unmute using the native controls; navigating away and back creates a new player and reapplies the global default. There is no automatic resume, volume polling or forced unmute. No autoplay is added. Existing direct links open YouTube outside the Help Centre's control. Vimeo and local video playback are not changed by this YouTube-specific option.

The setting defaults to ON if missing in older content. The installer seeds only `youtubeMuteDefault: true`, preserves an existing boolean value, verifies JSON equivalence and verifies the YAML change semantically. The two existing restore scripts include the new key alongside V28 caption settings; existing workflows themselves are unchanged. V34 styling is not changed. GitHub Pages serves site content as before.

## Validation

Check standalone, grouped child and FAQ-related video routes (where they lead to an embedded player), portrait and landscape. On Zebra and iPhone, test muted playback for the full duration with the picking app active, create a test order and verify alerts remain audible before, during and after viewing. Unmute manually and confirm that play/pause/seek does not remute; audio focus conflict can return. Test setting OFF, then ON again, and verify captions and direct links. Check a fresh page load and return navigation. If a device does not expose native volume controls, or the API is blocked/slow, mute or manual unmute may not work as expected. The code leaves the existing fallback player usable if the API fails; muted start is not guaranteed until `onReady` has fired. No claim is made that order audio is guaranteed. For guaranteed silent content, use an audio-free source instead.

Tests use the recovered V28 player code and a reconstructed compatibility fixture based on archived source and V34 integration anchors, not a live V34 checkout. The supplied regression test uses a mock YouTube API; it cannot validate audio focus or actual hardware. The installer check and live regression tests must pass before production promotion.

Official API reference: https://developers.google.com/youtube/iframe_api_reference
