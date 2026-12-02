# Optional support notice (V30)

This replaces the proposed V29 layout update, not the existing V28 layout. Do not install V29. The installer modifies only `.pages.yml`, `assets/js/app.js`, `assets/js/content-loader.js` and `index.html`. No JSON, CSS, IDs or publishing workflows are changed. Preview using `python3 tools/install-support-notice.py --check`, then apply using `--apply`.

Under Support contacts & Rynly email, expand any partner entry and switch on **Display as an operational reminder** to use the existing reminder design instead of the contact card. If contact guidance is blank, the name is displayed as notice text rather than as a heading; otherwise the name is the heading and guidance is the body. A populated telephone number remains displayed. Leave the switch off to retain the original style. The visibility switch and drag ordering are unchanged. A notice spans the contact grid on desktop.

After a successful UAT test, commit the installer, this document and the four modified files to Sandbox only. To undo the style on a single entry, switch it off in CMS and save. To remove the feature, revert the code commit (after checking for subsequent conflicts). Existing CMS records need no migration.
