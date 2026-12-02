# V32 — Optional bullet points in notices and support guidance

Requires the existing V31 Sandbox checkout. This package contains only an additive installer, a scoped stylesheet and a renderer test. It does not replace editorial JSON files or the existing CMS configuration, change the video player, alter IDs, or touch the release workflows.

## Editor fields

Under **Support contacts & Rynly email**:

- Operational reminder: `operationalReminderBullets`.
- Independent Support notice: `supportNotice.bullets`. Its existing visibility, icon and position controls remain intact. A visible notice can contain only bullets, only text, or both.
- Each Partner contact: `items[].bullets`. The list works both on regular contact cards and entries using the V30 operational-reminder style.
- Rynly support email: `supportEmailBullets`.

Under Help centre articles, add/edit an **Important note** block: `blocks[].bullets`. Both grouped and ungrouped FAQs share the same editor schema. Existing independent Bullet list blocks, image instructions and guide topics are unchanged.

All fields are optional string lists. Add one point per entry, reorder using CMS list controls, or leave the list blank. Missing/null/empty lists and whitespace-only entries produce no list. Existing text and legacy reminder/email fallbacks remain unless explicit reminder text is blank and bullets are supplied. Lists use safe textContent, native HTML list semantics, existing colours and logical indentation for mobile/translation. Visible bullet content is searchable; disabled notices and hidden contacts remain excluded.

## Install from Rider terminal (Sandbox only)

Start at the repository root on main, with a clean working tree. Pull current CMS saves first; make a backup branch. Stage the ZIP outside the repository, then copy its individual files into place:

```sh
git status --short
git pull --ff-only origin main
git branch backup-before-v32
stage="$(mktemp -d)"
unzip -q "$HOME/Downloads/Rynly-V32-Optional-Notice-Bullets.zip" -d "$stage"
mkdir -p tools docs assets/css
cp "$stage/tools/install-v32.py" tools/
cp "$stage/tools/test-v32.cjs" tools/
cp "$stage/docs/V32-OPTIONAL-NOTICE-BULLETS.md" docs/
cp "$stage/assets/css/v32-notice-bullets.css" assets/css/
python3 tools/install-v32.py --check
```

Only continue if the preview succeeds. If it reports an unexpected anchor or a partial install, stop and inspect the error; no existing files are written during the preflight. Do not force changes or copy old versions of app.js/.pages.yml over the current project.

```sh
python3 tools/install-v32.py --apply
node tools/test-v32.cjs
node tools/check-content.cjs
git diff --check
git diff --stat
git status --short
python3 -m http.server 8000
```

Open http://localhost:8000/ (stop server with Ctrl+C). Before adding bullets, confirm unchanged layout/content. Existing content JSON remains untouched by the installer. Test example bullets in CMS after pushing to Sandbox; if testing with temporary local JSON edits, do not commit them unless desired.

```sh
git add .pages.yml index.html assets/js/app.js assets/js/search.js assets/js/content-loader.js assets/css/v32-notice-bullets.css tools/install-v32.py tools/test-v32.cjs docs/V32-OPTIONAL-NOTICE-BULLETS.md
git commit -m "Add optional bullet points to notices and support guidance"
git push origin main
```

After the Sandbox deployment, reload Pages CMS, open support settings or a FAQ Important note, add sample bullets, save and confirm the page renders and search finds the new terms. Test text-only, text plus bullets, bullets-only support notice, clearing all bullets, disabled notice, contact phone rendering and section order on Zebra. No production publish until confirmed. Later CMS saves can change content JSON, so preserve them when reverting code. Do not reset the branch or overwrite content files.

## Verification scope

Installer anchors were checked against historical source from V17 and recovered V22/V30/V31 changes, with a reconstructed test fixture. YAML parsing, JS syntax, idempotence and renderer unit tests passed on that fixture. The current local checkout and physical devices were not accessible; preflight plus local/Sandbox checks are required before production use.
