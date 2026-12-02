# V34 — Consistent Help Centre editorial formatting

## Scope

Requires V33 already installed. This update changes presentation only. It reuses the V33 safe plain-text formatter for FAQ paragraphs, guide list and homepage summaries, page intros, the description below each video, What this video covers, supporting material text, and FAQ related-video introductions and conclusions. Existing FAQ and media bullet lists use matching local body typography. Support guidance and Important notes continue to use V33. The shared playback note uses the same formatting while preserving its direct-video link (first occurrence of “open the video directly”, or a fallback link when absent).

Text entered as multiple lines retains line breaks. Blank lines create paragraph spacing; repeated blank lines are normalised as in V33. Lines beginning with a hyphen, asterisk or bullet followed by a space become semantic bullet lists. Existing dedicated list entries remain separate, in their original order. Numbered lines remain literal text; this is not a Markdown or HTML editor. Titles remain titles and links remain links. Text is rendered using DOM text nodes, never inserted as HTML. Empty optional body fields produce no new visible content. The existing publication/visibility and media-selection conditions remain unchanged; search terms, IDs, URLs, alt text and other technical fields are not converted to rich text.

## Installation (macOS / Rider)

From the Sandbox CMS project root, check `git status --short` and `git remote -v`. Stop if there are uncommitted changes or the remote is not the intended Sandbox repository. Then:

```sh
git pull --ff-only origin main
git branch backup-before-v34
stage="$(mktemp -d)"
unzip -q "$HOME/Downloads/Rynly-V34-Editorial-Formatting.zip" -d "$stage"
mkdir -p tools docs assets/css
cp "$stage/tools/install-v34.py" tools/
cp "$stage/tools/test-v34.cjs" tools/
cp "$stage/docs/V34-EDITORIAL-FORMATTING.md" docs/
cp "$stage/assets/css/v34-editorial-formatting.css" assets/css/
python3 tools/install-v34.py --check
```

If the read-only check passes, apply and test:

```sh
python3 tools/install-v34.py --apply
node tools/test-v34.cjs
node tools/test-v33.cjs
node tools/test-v32.cjs
node tools/check-content.cjs
git diff --check
git diff --exit-code -- content/ .pages.yml assets/js/search.js .github/
git status --short
git diff --stat
```

Stop if a check fails. Inspect the output before proceeding. `--check` verifies exact source anchors and Node syntax; it makes no writes to existing files. The installer changes only `assets/js/app.js`, the app cache reference in `assets/js/content-loader.js`, and the stylesheet/loader references in `index.html`. All current content JSON and `.pages.yml` remain untouched. No dependencies besides Python 3 and Node are needed. Repeating the installer is safe when the previous install completed normally.

Start the site using `python3 -m http.server 8000` and open `http://localhost:8000/`. Check support cards, guide group and child rows, standalone video, video description, What this video covers, direct playback link, FAQ paragraph and bullet blocks, notices, screenshots/PDFs, related links, search, and hidden/blank optional sections. Test on a physical Zebra before production publishing. Do not alter existing CMS text simply to install the update.

After testing, stop the server (Ctrl+C) and run:

```sh
git add assets/js/app.js assets/js/content-loader.js index.html \
  assets/css/v34-editorial-formatting.css tools/install-v34.py \
  tools/test-v34.cjs docs/V34-EDITORIAL-FORMATTING.md
git diff --cached --stat
git diff --cached --exit-code -- content/ .pages.yml assets/js/search.js .github/
git commit -m "Apply consistent editorial formatting across Help Centre"
git push origin main
```

Use the existing deployment and promotion workflow; no production actions were changed. If a rollback is required after committing, use `git revert <V34 commit SHA>` on the Sandbox branch (check the commit first), then push. Do not reset or restore the entire content directory from a backup, as that could discard subsequent editor changes.

## Validation and limitations

The update was checked against a reconstructed V33 source fixture built from archived V17, V22, V23, V28, V32 and V33 source/patch files. The local live checkout is not available here. Syntax, strict preflight, repeat installation, unchanged non-target files, V32/V33 regression tests and V34 renderer tests passed. Chromium fixture tests with archived styles at 320, 360 and 920 CSS pixels verified matching paragraph/list typography, wrapping, link preservation and literal HTML safety. These are not a full live-site regression or physical Zebra test. The installer stops on unexpected source anchors rather than guessing or overwriting local edits.
