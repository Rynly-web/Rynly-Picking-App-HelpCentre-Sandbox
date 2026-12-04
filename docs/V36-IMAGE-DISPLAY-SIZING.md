# V36 – Responsive image display sizing

## Behaviour

Optional `imageDisplaySize` on FAQ image/PDF/reuse blocks and guided-video `slide` objects (single videos and child videos). A shared FAQ screenshot has an independent display setting at each placement. Missing, blank, `original`, or unrecognised values use the existing renderer without any new CSS attribute. The CMS dropdown offers Existing size, Compact (320 CSS px), Standard (480 CSS px), Large (640 CSS px), Full available width. The explicit choices fill the available space up to their caps, centred, with automatic height and no cropping. The caps are not fixed physical device pixels; on narrow screens multiple options may look identical. Explicit choices may enlarge low-resolution images, so use an appropriate preset. Reset to Existing size to recover the previous layout. No image is re-encoded or replaced. Zoom opens the same original file. PDF links, local video posters, fixed legacy slide deck, brand logos, and video players are unchanged. Hidden legacy slide definitions remain hidden; sizing is supported by the renderer if the optional field is present. No migration or legacy field exposure is performed.

## Installation (Sandbox, from repo root)

Check `git status --short`, `git remote -v`, and `git branch --show-current`. Stop if the branch is not main, the remote is not the intended Sandbox, or there are uncommitted edits. Pull with `git pull --ff-only origin main` and create a backup with `git branch backup-before-v36`.

```sh
stage="$(mktemp -d)"
unzip -q "$HOME/Downloads/Rynly-V36-Image-Display-Sizing.zip" -d "$stage"
mkdir -p tools docs assets/css
cp "$stage/tools/install-v36.py" tools/
cp "$stage/tools/test-v36.cjs" tools/
cp "$stage/docs/V36-IMAGE-DISPLAY-SIZING.md" docs/
cp "$stage/assets/css/v36-image-sizing.css" assets/css/
python3 tools/install-v36.py --check
```

If ruamel.yaml is unavailable, use the project's existing Python virtual environment or create one outside the repository and install `ruamel.yaml` with `python3 -m pip install ruamel.yaml`. Node is required for syntax checks. Only apply if the preflight succeeds.

```sh
python3 tools/install-v36.py --apply
node tools/test-v36.cjs
node tools/test-v35.cjs
node tools/test-v34.cjs
node tools/test-v33.cjs
node tools/test-v32.cjs
node tools/check-content.cjs
git diff --check
git diff --exit-code -- content/ images/ assets/images/ assets/uploads/ assets/pdf/ assets/videos/ assets/js/search.js .github/
git status --short
git diff --stat
```

The installer touches `.pages.yml`, `assets/js/app.js`, `assets/js/content-loader.js`, `index.html`, and (if present) the two cache assertions in `tools/test-v35.cjs`. It checks the schema, JS syntax and expected V35 source before writing, preserves all non-target schema fields and aliases, and is repeatable. No content/media writes. The CSS is new and scoped. The content validator may still report previously existing issues; do not publish with unexplained errors.

Preview using `python3 -m http.server 8000` and open `http://localhost:8000/`. Before testing any new values, compare current screenshots with existing site. To test a new value locally before pushing, change a single existing FAQ block or guide slide in a disposable copy of the JSON, then restore the test-only edit before staging. Alternatively push the code to Sandbox, then edit an existing image in Pages CMS and verify the rendered page. Test grouped and standalone videos, FAQ images, reused screenshots, PDFs, missing image fallback, original zoom and navigation. Check phone portrait, landscape, desktop and physical Zebra. Verify captions and mute setting, search and visibility, and no unexpected content diffs.

```sh
git add .pages.yml index.html assets/js/app.js assets/js/content-loader.js assets/css/v36-image-sizing.css tools/install-v36.py tools/test-v36.cjs docs/V36-IMAGE-DISPLAY-SIZING.md
# Only if the existing test was patched:
git add tools/test-v35.cjs
git diff --cached --stat
git diff --cached --exit-code -- content/ images/ assets/images/ assets/uploads/ assets/pdf/ assets/videos/ assets/js/search.js .github/
git commit -m "Add optional responsive image display sizes"
git push origin main
```

Refresh Pages CMS after deployment. Expand a FAQ article's Image / PDF / reused screenshot block or a guide's Supporting material section. Choose Image display size (optional), save, and check the deployed Sandbox. Do not re-upload the image. Use the normal tested UAT-to-production workflow; do not promote until the checks pass.

## Verification scope

Reviewed the public Sandbox repository's current V35 renderer, schema and base CSS via GitHub raw source. The deployed live page and latest full checkout could not be loaded directly in this environment. Local tests used archived renderer/CSS, V35-compatible source anchors and sample content, including a grouped/aliased schema fixture. Chromium self-contained fixture at 360, 430, 844, 1280 CSS pixels compared unchanged default geometry, explicit widths, reused images, PDF links, zoom and horizontal overflow; physical devices and actual CMS saves remain unverified. No live repository modifications performed.
