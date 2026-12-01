# V26 — Brand refinement and unified FAQ media

Install only in the Sandbox/UAT repository. Pull the latest CMS changes with a clean working tree and create a backup branch. Copy `tools/install-v26.py`, `tools/v26-brand.css`, `tools/test-v26.py` and this note from the ZIP. Run `python3 tools/install-v26.py --check` then `--apply`. No third-party Python dependencies are required. Node is required for syntax checks. The installer stops on an unexpected anchor and stages all text changes in memory before writing.

## Changes

- Brand White #F9F4ED (already the base background); brighter white reading surfaces. Teal 800 #1D4146 toolbar; existing logo alpha mask provides orange badge/light wordmark, with monochrome fallback. Existing font and SVG icon shapes retained. No external libraries or fonts added.
- Icon colour dropdowns: homepage cards, top-level guides, individual videos and FAQ rows. Automatic uses existing default palette; children can inherit their parent. Ten brand swatches only. Background automatically contrasts with the selected icon. Navigation and utility icons remain consistent.
- FAQ Screenshot/image block now handles images, PDF and first directly uploaded screenshot from another FAQ. Choose one source. If more than one is entered, image takes priority, then PDF, then reuse. Existing screenshot field and file references are kept. Additional supporting material hidden; populated legacy slides appended to article blocks with captions and bullets preserved. Old empty slide objects retained. The 41-slide guide and special contact support route are excluded from migration. Guided video resources unchanged. Older saves remain readable via existing legacy renderer; if a historic restore reintroduces populated legacy `slide`, rerun the installer after syncing to make it editable in the block list. Existing related-FAQ dropdown options remain static; reused screenshot must refer to a visible FAQ with a direct image. PDFs open separately.
- Both UAT restore scripts keep their existing scope: historical media checking includes new PDF field; restore from production retains UAT guided-video icon colour and playback note. No publishing workflow or production visibility change. The validator now counts standalone records with empty CMS videos arrays correctly.

## Checks

`python3 tools/test-v26.py`; `node tools/test-guide-visibility.cjs`; `node tools/check-content.cjs`; `git diff --check`. Review any changed FAQ JSON; only actual legacy attachments should move. Run `python3 -m http.server 8000`; inspect home/support/FAQ/guide/search, existing images, 41-slide guide and video controls at 360×720 and desktop. Test save in Pages CMS after UAT push; select one icon colour and test one screenshot/PDF/reuse block (visibility off while preparing). No production action needed.

The package was tested against a reconstructed V25 project and sample migrations; actual live checkout and authenticated Pages CMS save require local verification. Do not force-push over new CMS saves. The brand palette in the supplied book uses warm off-white; pure #FFFFFF is used only for clear reading cards/search surfaces.
