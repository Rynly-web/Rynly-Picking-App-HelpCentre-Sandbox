# V33 — CMS guidance formatting

Requires V32 already installed in the Sandbox Help Centre repository. This update leaves the existing CMS schema, all JSON values, search index, videos, images, IDs, visibility, contact numbers, notice ordering and publishing workflows untouched.

## Behaviour

- Single newlines in guidance remain visible; blank lines separate paragraphs and list items. Repeated blank lines are normalised to one consistent visual gap.
- Lines beginning with a hyphen, asterisk or bullet followed by whitespace and content become semantic unordered list items. Other text remains literal (including numbered lines, URLs, email addresses and HTML-looking text). No general Markdown or HTML processing is added.
- Existing optional bullet fields remain editable, and render below the guidance in their original order. Do not enter the same content in both fields unless you want it displayed twice.
- Contact-card paragraphs and lists use the existing contact guidance font and colour. Email guidance and shared notices retain their respective typography. Empty lists and blank guidance are not displayed. Phone numbers, icons, headings and card/grid layouts are unchanged.
- Applies to ordinary support contacts, per-contact operational reminders, the separate Support notice, Operational reminder, Rynly support email, and FAQ Important note blocks (via the shared notice renderer). It does not change video or FAQ media-specific lists.

## Install on Mac / Rider

From the existing Sandbox repository root, confirm that `git status --short` is empty and that `git remote -v` identifies the intended repository. If not, stop and review the local changes. With a clean tree:

```sh
git pull --ff-only origin main
git branch backup-before-v33
```

Download the ZIP to Downloads, then copy only the supplied files (not whole folders):

```sh
stage="$(mktemp -d)"
unzip -q "$HOME/Downloads/Rynly-V33-Guidance-Formatting.zip" -d "$stage"
mkdir -p tools docs assets/css
cp "$stage/tools/install-v33.py" tools/
cp "$stage/tools/test-v33.cjs" tools/
cp "$stage/docs/V33-GUIDANCE-FORMATTING.md" docs/
cp "$stage/assets/css/v33-guidance-formatting.css" assets/css/
```

Run each command separately; only continue if the previous command succeeds:

```sh
python3 tools/install-v33.py --check
python3 tools/install-v33.py --apply
node tools/test-v33.cjs
node tools/test-v32.cjs
node tools/check-content.cjs
git diff --check
git diff --stat
git status --short
```

Only three existing files should be modified: `assets/js/app.js`, `assets/js/content-loader.js`, `index.html`. The four copied files are new. The installer refuses unexpected V32 anchors, validates JavaScript syntax before writing, and does not touch content or CMS schema. If the preflight fails, stop and share its output rather than editing the anchors or forcing the install.

To confirm there are no changes to content or CMS schema, this should print nothing:

```sh
git diff -- content/ .pages.yml
```

Preview locally with:

```sh
python3 -m http.server 8000
```

Visit `http://localhost:8000/#/support` and check Uber Eats, JS Tech Service Desk, Just Eat, the independent Support notice, Operational reminder and Rynly support email. Open an FAQ Important note if present. Check the layout at Zebra width and desktop width. Stop the local server with Ctrl+C when finished.

Commit and push to Sandbox:

```sh
git add assets/js/app.js assets/js/content-loader.js index.html \
  assets/css/v33-guidance-formatting.css tools/install-v33.py \
  tools/test-v33.cjs docs/V33-GUIDANCE-FORMATTING.md
git commit -m "Preserve CMS guidance formatting and match bullet typography"
git push origin main
```

After GitHub Pages deploys, hard-refresh the website. No Pages CMS schema change or content re-entry is required. Existing text and separate bullet fields are both preserved.

## Validation and limitations

Tested against a reconstructed V32 fixture built from the archived V17/V30/V31/V32 update files. Node syntax and V32/V33 regression tests passed; preflight was read-only, applying twice produced no further changes, and fixture JSON/schema/search were byte-identical. Chromium computed-style tests with the recovered base and V22/V26/V27/V32 styles plus V33 confirmed matching paragraph and list typography, no page overflow at 360/920px and preserved line breaks. The current local checkout, live Pages CMS and physical Zebra devices were not accessible; test locally before pushing. No change has been made to production.
