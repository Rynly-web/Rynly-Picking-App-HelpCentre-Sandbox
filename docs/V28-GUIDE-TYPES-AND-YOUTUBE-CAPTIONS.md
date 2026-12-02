# V28: Guided video types and YouTube captions

Run from the existing Sandbox V27 project root, not the production checkout.

- `python3 -m pip install ruamel.yaml` installs the YAML parser used only by the local installer. No runtime package is needed.
- `python3 tools/install-v28.py --check` previews the guide migration and checks all patch anchors. No files are written.
- `python3 tools/install-v28.py --apply` applies the migration. All existing guide data is retained; only `guideKind` is added to each guide. Existing group-level legacy video fields are hidden, not deleted. Existing IDs, child URLs, FAQ data, assets and workflows remain intact.
- Run `node tools/test-v28.cjs`, `node tools/test-v27.cjs`, `node tools/test-guide-visibility.cjs`, `python3 tools/test-v26.py`, `node tools/check-content.cjs`, `git diff --check` before committing.
- In Pages CMS, choose Single video or Video group when creating a guide. Existing items are classified using the presence of child videos. Do not change an existing block type or delete/recreate an item to convert it: ask a maintainer to migrate the record and preserve its ID and data.
- In Homepage & search settings, YouTube captions on by default requests CC at playback. YouTube default caption size uses -1 through 3 (initially 2). Off respects viewer preference rather than forcing CC off. Available caption tracks and actual rendering are controlled by YouTube. No changes to Vimeo/local players, autoplay, video guidance text, privacy-enhanced embed host or direct-video links.
- The IFrame API is requested only when opening a YouTube video. If unavailable, normal embedded playback and the direct link remain usable; the custom size might not be applied. The `cc_load_policy=1` parameter still requests captions.
- Restoration scripts convert old guide snapshots to the new editor structure and retain UAT caption settings when restoring published content from production. Existing backup and publication workflows are unchanged.
- Verify real Pages CMS saves (including hidden legacy fields and generated IDs) and actual YouTube caption size/default behaviour on a Zebra before production. Automated tests use a reconstructed V27 project and a mock YouTube API; they do not verify the hosted CMS or actual video player.
