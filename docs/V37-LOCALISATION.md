# V37 — Help Centre website localisation

Install on the **Sandbox/UAT** repository after V36. The update keeps English as the source of truth, patches only the current entry points, and adds a separate generated translation directory. It does not translate screenshots, PDFs, video audio or YouTube captions (V38 is separate).

## Install on macOS / Rider

Confirm `git remote -v`, `git branch --show-current` and `git status --short`. On a clean Sandbox main branch:

```sh
git pull --ff-only origin main
git switch -c feature/helpcentre-localisation
stage="$(mktemp -d)"
unzip -q "$HOME/Downloads/Rynly-V37-Website-Localisation-Google.zip" -d "$stage"
mkdir -p tools docs assets/js assets/css localisation content/i18n .github/workflows
cp "$stage/tools/"*.py tools/
cp "$stage/tools/test-v37.cjs" tools/
cp "$stage/docs/V37-LOCALISATION.md" docs/
cp "$stage/assets/js/v37-localisation.js" assets/js/
cp "$stage/assets/css/v37-localisation.css" assets/css/
cp "$stage/localisation/"*.json localisation/
cp "$stage/.github/workflows/helpcentre-translations.yml" .github/workflows/
[ -f content/i18n/manifest.json ] || cp "$stage/content/i18n/manifest.json" content/i18n/
python3 tools/install-v37.py --check
python3 tools/install-v37.py --apply
node tools/test-v37.cjs
python3 tools/test-v37-generator.py
node tools/check-content.cjs
git diff --check
```

The initial selector is English-only until translation files are generated. Install does not change English JSON or CMS schema. If compatibility checking fails, stop and inspect; do not substitute an old copy of the app.

## Google Cloud Translation Basic (one-time setup)

Use a dedicated Help Centre Google Cloud project, independent of the picking app. Open https://console.cloud.google.com/, create the project, attach an approved billing account, and enable **Cloud Translation API**. Under APIs & Services → Credentials, create an API key restricted to the Cloud Translation API. Do not use HTTP referrer restrictions for this terminal/GitHub Actions key; prefer an IP restriction when your approved runner has a stable outbound IP. Keep the key private and configure quota limits and billing alerts. A billing alert is not a spending cap. Check https://cloud.google.com/products/translate/pricing for current NMT pricing. Google Cloud Translation Basic v2 accepts API keys; no SDK is required. This project is separate from Rynly Azure and the site remains on GitHub Pages. Obtain approval before sending operational guidance to Google.

```sh
printf 'Google Translation API key: '; read -rs GOOGLE_TRANSLATE_API_KEY; printf '\n'
export GOOGLE_TRANSLATE_API_KEY
python3 tools/translate-v37.py --languages pl,ro,ur --plan
python3 tools/translate-v37.py --languages pl,ro,ur
```

`--plan` does not make API calls. It counts encoded request characters (including protection markup), excludes retries and reuses existing exact-source entries. New dictionaries appear under `content/i18n/`. A failure does not publish an incomplete language; completed languages are retained and listed in the manifest. Protected text is masked and checked on return. This is machine translation, not a linguistic review. Review with bilingual colleagues before enabling production use. `--refresh` discards existing cached/manual translations for selected languages; avoid routine use.

After pilot approval:

```sh
python3 tools/translate-v37.py --languages all --plan
# If the plan fits the default 400,000-character invocation limit:
python3 tools/translate-v37.py --languages all
# Otherwise choose smaller batches, for example:
python3 tools/translate-v37.py --languages pa,hi,bn,gu,ta,te,ml,ne
# Or explicitly raise --max-characters only after checking cost and project quota.
unset GOOGLE_TRANSLATE_API_KEY
```

The invocation cap includes retries but is not a monthly cap. The 30-language catalogue maps `zh-Hans` to Google's `zh-CN`; test live supported languages before publication. A rejected translation or changed placeholder stops the affected language; do not disable validation to force a successful run. An English exact-source fallback remains available. If you already generated translations using another provider, they are retained unless you explicitly refresh; the new version makes no requests to Azure.

## Local checks and publishing

```sh
node tools/test-v37.cjs
python3 tools/test-v37-generator.py
node tools/check-content.cjs
node --check assets/js/search.js
node --check assets/js/v37-localisation.js
git diff --exit-code -- .pages.yml content/site.json content/support.json content/guides.json content/faqs.json content/sections.json assets/js/app.js assets/uploads images/
git diff --check
python3 -m http.server 8000
```

Open http://localhost:8000/#/ and check English, Polish, Romanian and Urdu, FAQ sections and articles, grouped and standalone videos, support, search (English + selected language), image zoom and V35 mute. On a narrow Zebra, scroll a long page and verify the footer remains visible and does not hide content. Switch languages while on a nested route; a full page reload deliberately stops any playing video and keeps the hash. Refresh retains the chosen language. Close the actual tab and open a fresh one: English. Browser restoration or opener copying session storage is an exception; test actual managed Zebra behaviour. The full-screen image dialog and native fullscreen player take precedence over the footer. If a new UI string appears in English, add it to `localisation/ui.json`; for a new editorial field add its name to `localisation/fields.json` after verifying it is not a technical identifier. The UI catalog is deliberately explicit, not arbitrary machine translation of DOM HTML.

Stop server (Ctrl+C), then:

```sh
git add index.html assets/js/content-loader.js assets/js/search.js assets/js/v37-localisation.js assets/css/v37-localisation.css localisation/ content/i18n/ tools/install-v37.py tools/translate-v37.py tools/test-v37.cjs tools/test-v37-generator.py docs/V37-LOCALISATION.md .github/workflows/helpcentre-translations.yml
# If present and changed, stage the old test's cache-assertion adjustment too:
[ ! -f tools/test-v35.cjs ] || git add tools/test-v35.cjs
git diff --cached --stat
git diff --cached --exit-code -- .pages.yml content/site.json content/support.json content/guides.json content/faqs.json content/sections.json
git commit -m "Add session-based Help Centre localisation"
git push -u origin feature/helpcentre-localisation
```

Review/merge a PR to Sandbox main. This is the existing Pages branch-deployment path. No direct production push.

## Optional automatic translation refresh

After pilot approval, configure repository Settings → Secrets and variables → Actions: secret `GOOGLE_TRANSLATE_API_KEY`, variable `HELP_CENTRE_TRANSLATIONS_ENABLED` = `true`. Enable Actions permission to create pull requests if permitted by org policy. The included workflow has a 400,000-character cap per run; split language batches using manual dispatch if needed. It detects edits to English CMS content and localization catalogs on main, or runs manually. It generates exact-source translations, creates a review branch and opens a PR. Merge only after checking the latest source and translations. GitHub does not trigger normal branch Pages deployments from a GITHUB_TOKEN push; a human merge avoids that issue and provides review. If repository policy prevents bot PRs, run the local generator and submit a normal PR instead. Do not add a long-lived personal access token without security approval. English content remains available even if the generation workflow fails; newly changed untranslated text falls back to English rather than displaying stale instructions. Do not auto-merge operational translations without review.

## Production considerations

The existing production-preparation script may copy assets but not the root `localisation/` folder or generated translations. After approved promotion, copy the three localization catalog files and generator into the production checkout using individual files, and generate translations **against the production English JSON**, after its existing `showGuides=false` / draft-guide exclusions. Never blindly copy the UAT `content/i18n/` directory into production, because dictionaries contain English source keys, including guide text. Audit the production diff, including its visibility settings and DNS configuration. This package intentionally does not change production promotion or restoration scripts.

## Verification boundaries

Source entry points were inspected in public V36; installer was exercised against archived compatible loader/search fixtures, not a complete fresh checkout. Offline Python/Node tests use mocks; live Google Cloud credentials and physical device/browser-session restoration remain untested. Exact UI coverage is an explicit catalog and should be checked on the deployed site. No translated content is pre-generated in the archive.
