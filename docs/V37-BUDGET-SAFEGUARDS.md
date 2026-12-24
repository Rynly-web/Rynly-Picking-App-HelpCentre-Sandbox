# V37.1 — Translation budget safeguard (Sandbox)

Apply after V37 Google. This adds only a Python guard and tests, and **replaces** the previous automatic workflow. It does not modify any English or translated content or website files. Do not enable the old workflow. No Google API requests were made while testing this package.

## Safeguards and limitations

- The total reserved across the preceding 32 days is limited to 400,000 encoded characters, with a maximum 50,000 per invocation. This conservative rolling period covers any 31-day calendar month, with an extra day for timing differences. The provider free credit is monthly, not rolling; this intentionally stops earlier. A reservation counts in full including retry headroom even when the run fails or is cancelled. There are no refunds; entries age out automatically.
- An orphan branch `helpcentre-translation-budget` stores only `translation-budget.json` (timestamped reservation records and input fingerprints). A non-force Git push must succeed before making Google requests. Missing ledger, invalid ledger, failed push, stale concurrent push, insufficient budget, unknown plan or changed inputs blocks requests. Do not delete, rewrite or manually edit the budget branch. Protect it against deletion and force pushes without blocking ordinary bot pushes. A planned preview never calls Google or reserves characters.
- Only already-published languages are updated automatically. To add a new language, dispatch an explicit code or comma-separated codes. `all` is blocked. New CMS strings are translated, not existing reviewed strings. If a validation error occurs, the run fails; completed dictionaries may still be opened as a review PR. Identical paid inputs are not automatically retried; use `retry` only after investigating. Changes to any inputs can make a new plan eligible.
- A fixed `helpcentre-translation-review` branch prevents repeated billable generation while review is pending. Merge or close the PR, then delete that branch. If PR creation failed after push, manually create a PR from the branch; don't regenerate. A human merge deploys Pages, never auto-merge. The daily scheduled run is a backup for missed CMS-triggered events; GitHub may disable schedules on inactive public repos.
- This is an application-level usage ceiling, **not a provider-guaranteed £0 billing cap**. It does not protect requests made directly with the key, other projects sharing the free credit, malicious changes to the workflow/ledger or changed Google pricing. Use a dedicated project, rotate/revoke old keys, store the new restricted key only in GitHub Actions, never run the old generator with a real key after switching to automation, and check that the entire free allowance remains available to this project. Set billing alerts and monitor usage. If no billing risk is acceptable, do not enable the paid API workflow; use locally generated/manual translations instead.

## Install

After merging the original V37 + Spanish PR, turn off the old workflow (repository Actions variable `HELP_CENTRE_TRANSLATIONS_ENABLED` must be `false` or absent). Create a new branch on updated Sandbox main. From the repo root on macOS:

```sh
stage="$(mktemp -d)"
unzip -q "$HOME/Downloads/Rynly-V37.1-Translation-Budget-Safeguards.zip" -d "$stage"
cp "$stage/tools/translation-budget-v37.py" tools/
cp "$stage/tools/test-v37-budget.py" tools/
cp "$stage/docs/V37-BUDGET-SAFEGUARDS.md" docs/
cp "$stage/.github/workflows/helpcentre-translations.yml" .github/workflows/
python3 tools/test-v37-budget.py
python3 tools/test-v37-generator.py
node tools/test-v37.cjs
git add tools/translation-budget-v37.py tools/test-v37-budget.py docs/V37-BUDGET-SAFEGUARDS.md .github/workflows/helpcentre-translations.yml
git diff --cached --check
git commit -m "Guard automated Help Centre translations with a persistent budget"
git push -u origin HEAD
```

Review and merge this second PR into main. The new workflow is inactive while the enable variable is absent or false. Do not add any content JSON or unrelated changes in this PR.

## Initialise exactly once

Rotate/revoke the previously used key and cease all local API requests. Confirm billing/usage across the last 32 days (including Spanish, failed Urdu, retries and any other translation use); provider metrics can lag. Seed the ledger with an upper bound for ALL prior usage, conservatively rounded up. If uncertain or prior usage is at/over the cap, seed 400000 (blocks additional requests for 32 days). If verified usage including all recent requests is no more than 375000, for example, `--used 375000` leaves no more than 25000 available initially. Do not seed zero unless verified there has been no usage in that window. Never initialise again to reset spending. Use this command on a local copy of the patched main (repository root), with normal Git authentication:

```sh
unset GOOGLE_TRANSLATE_API_KEY
python3 tools/translation-budget-v37.py init --used 400000
python3 tools/translation-budget-v37.py status
python3 tools/translation-budget-v37.py preview --languages published
```

This does not call Google. If the plan is larger than available budget, preview exits nonzero before any API calls. Once seeded, no further manual monthly reset is needed. You can check status any time.

## Enable GitHub Actions

On GitHub go to repository Settings → Secrets and variables → Actions. Add repository secret `GOOGLE_TRANSLATE_API_KEY` using the **new** Cloud Translation API-only restricted key. Add repository variable `HELP_CENTRE_TRANSLATIONS_ENABLED` with value `true` only after budget initialisation and configuration. Do not put keys in repository variables or source files. Under Settings → Actions → General → Workflow permissions enable creation of pull requests if allowed by your organisation. Under Settings → General → Pull Requests, consider Automatically delete head branches. Under Settings → Rules or Branches, protect the budget branch against deletion/force push without requiring PRs for its reservations. Do not use this branch for Pages.

Under Actions → Refresh Help Centre translations → Run workflow, choose `main`, languages `published`, preview checked, retry unchecked. Read the log. After reviewing, uncheck preview and run again (will reserve only if work is needed and allowance remains; may wait if seeded at cap). To test with a small new CMS edit, merge its normal English change, observe the run and review the translation PR. English source and old translations always remain available. A changed source falls back to English until its new translation is merged. Do not submit CMS drafts or sensitive content to Google without approval. This patch does not change video captions.

## Emergency stop

Set the enable variable to `false`, cancel any in-progress translation runs, and revoke/disable the Cloud Translation API key if concerned about spend. Setting the variable alone does not stop an already-running job. Reserved amounts are never refunded. The website stays available in English and all previously published languages.

## Verification

Nine local tests cover rolling accounting, run cap, malformed ledger, persistence against a local bare Git repository, rejection of a concurrent stale reservation, fail-closed preflight, failed push blocking the generator, repeated-input suppression, successful grant passed to the generator, and zero-plan runs without credentials. The original V37 tests are unchanged. This package has not been executed on GitHub or against live Google Cloud; inspect the first Actions preview, and verify repo permissions and actual billing before enabling real requests.
