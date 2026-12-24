#!/usr/bin/env python3
"""V37.2: integrate the existing native language select into its original footer."""
import argparse
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = ('index.html','assets/css/v37-localisation.css','assets/js/v37-localisation.js')
OLD_CSS = '''/* V37: compact native selector for touch, keyboard and screen readers. */
:root { --rynly-language-height: 72px; }
.site-shell { padding-bottom: calc(var(--rynly-language-height) + 8px); }
html { scroll-padding-bottom: calc(var(--rynly-language-height) + 12px); }
.rynly-language-bar {
 position: fixed; inset-inline: 0; bottom: 0; z-index: 20;
 background: #f9f4ed; color: #1d4146; border-top: 1px solid #b7d2d7;
 padding: 7px max(12px, env(safe-area-inset-right)) calc(7px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
 box-shadow: 0 -2px 10px rgba(29,65,70,.08);
}
.rynly-language-inner { max-width: 760px; margin-inline: auto; display: flex; align-items:center; gap: 10px; flex-wrap: wrap; }
.rynly-language-label { display:flex; align-items:center; gap:7px; font-size:.875rem; font-weight:600; flex:0 1 auto; min-width:0; }
.rynly-language-label svg { width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6; }
.rynly-language-select { flex:1 1 145px; min-width:0; max-width:100%; min-height:44px; box-sizing:border-box; padding:7px 12px; border:1px solid #729fa6; border-radius:8px; background:#fff; color:#1d4146; font:inherit; font-size:16px; }
.rynly-language-select:focus-visible { outline:3px solid #357680; outline-offset:2px; }
.rynly-locale-status { flex:1 0 100%; font-size:.75rem; line-height:1.35; margin:0; overflow-wrap:anywhere; }
.rynly-locale-status[hidden] { display:none; }
'''
NEW_CSS = '''/* V37.2: language selection belongs to the normal site footer. */
footer.site-footer {
 display:grid;
 grid-template-columns:minmax(0,1fr) auto;
 align-items:center;
 gap:12px;
}
footer.site-footer > .footer-brand { min-width:0; max-width:100%; justify-self:start; text-align:start; }
footer.site-footer > .footer-brand span { min-width:0; overflow-wrap:anywhere; }
footer.site-footer > a { min-width:0; justify-self:end; text-align:end; }
footer.site-footer > .rynly-language-bar {
 grid-column:1 / -1;
 min-width:0;
 color:inherit;
}
.rynly-language-inner {
 display:grid; grid-template-columns:minmax(0,1fr) minmax(0,2fr);
 align-items:center; gap:8px 10px; min-width:0;
}
.rynly-language-label { display:flex; align-items:center; gap:7px; font-size:.875rem; font-weight:600; min-width:0; }
.rynly-language-label span { min-width:0; overflow-wrap:anywhere; }
.rynly-language-label svg { width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6; }
.rynly-language-select {
 min-width:0; width:100%; max-width:100%; min-height:44px; box-sizing:border-box;
 padding:7px 10px; border:1px solid #729fa6; border-radius:8px;
 background:#fff; color:#1d4146; font:inherit; font-size:16px;
}
.rynly-language-select:focus-visible { outline:3px solid #357680; outline-offset:2px; }
.rynly-locale-status { grid-column:1 / -1; font-size:.75rem; line-height:1.35; margin:0; overflow-wrap:anywhere; text-align:start; }
.rynly-locale-status[hidden] { display:none; }
'''
OLD_MEDIA = '@media(min-width:760px){.rynly-language-select{flex:0 1 260px}.rynly-language-inner{justify-content:center}.rynly-locale-status{text-align:center}}'
NEW_MEDIA = '''@media (min-width:760px) {
 footer.site-footer { grid-template-columns:minmax(0,1fr) auto minmax(220px,330px); }
 footer.site-footer > .rynly-language-bar { grid-column:auto; }
}'''
FLAGS = '''  // Representative regional flags; language names and ISO codes remain authoritative.
  const LANGUAGE_FLAGS = Object.freeze({
    en:'🇬🇧', pl:'🇵🇱', ro:'🇷🇴', pa:'🇮🇳', ur:'🇵🇰', hi:'🇮🇳', bn:'🇧🇩',
    gu:'🇮🇳', ta:'🇮🇳', te:'🇮🇳', ml:'🇮🇳', ne:'🇳🇵', ar:'🇸🇦', fa:'🇮🇷',
    so:'🇸🇴', tr:'🇹🇷', pt:'🇵🇹', es:'🇪🇸', fr:'🇫🇷', it:'🇮🇹', lt:'🇱🇹',
    lv:'🇱🇻', bg:'🇧🇬', hu:'🇭🇺', uk:'🇺🇦', ru:'🇷🇺', sk:'🇸🇰',
    cy:'\U0001F3F4\U000E0067\U000E0062\U000E0077\U000E006C\U000E0073\U000E007F', 'zh-Hans':'🇨🇳', fil:'🇵🇭'
  });
  const optionName = row => own(LANGUAGE_FLAGS,row[0]) ? LANGUAGE_FLAGS[row[0]]+' '+row[1] : row[1];
'''
OLD_OPTION = "      const opt=document.createElement('option');opt.value=row[0];opt.textContent=row[1];opt.lang=row[0];opt.dir=row[3]||'ltr';select.append(opt);"
NEW_OPTION = "      const opt=document.createElement('option');opt.value=row[0];opt.textContent=optionName(row);opt.lang=row[0];opt.dir=row[3]||'ltr';select.append(opt);"
OLD_OBSERVER = "    const bar=document.getElementById('rynly-language-bar');\n    if(bar&&typeof ResizeObserver==='function')new ResizeObserver(()=>document.documentElement.style.setProperty('--rynly-language-height',bar.offsetHeight+'px')).observe(bar);\n"


def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f'Expected one V37 anchor; found {source.count(old)}: {old[:100]!r}')
    return source.replace(old,new,1)


def plan(root):
    old = {name:(root/name).read_text(encoding='utf-8') for name in FILES}
    html,css,js = (old[name] for name in FILES)
    footers = re.findall(r'<footer\b[^>]*>.*?</footer\s*>',html,flags=re.S|re.I)
    containing = [f for f in footers if 'id="rynly-language-bar"' in f and re.search(r'<footer\b[^>]*\bsite-footer\b[^>]*>', f, re.I)]
    if len(containing)!=1 or html.count('id="rynly-language-bar"')!=1 or html.count('id="rynly-language"')!=1:
        raise ValueError('Expected exactly one installed V37 selector inside the existing site footer. No files changed.')
    marks = ['v37-localisation.css?v=372' in html and 'v37-localisation.js?v=372' in html,
             NEW_CSS in css and NEW_MEDIA in css, FLAGS in js and NEW_OPTION in js]
    if all(marks):
        if OLD_OBSERVER in js or '--rynly-language-height' in css or '<option value="en">🇬🇧 English</option>' not in html:
            raise ValueError('Incomplete V37.2 marker state; inspect before continuing.')
        return {}
    if any(marks) or 'V37.2:' in css or 'LANGUAGE_FLAGS' in js or '?v=372' in html:
        raise ValueError('Partial or custom installation; inspect local changes instead of overwriting them.')
    html = once(html,'assets/css/v37-localisation.css?v=37','assets/css/v37-localisation.css?v=372')
    html = once(html,'assets/js/v37-localisation.js?v=37','assets/js/v37-localisation.js?v=372')
    html = once(html,'<option value="en">English</option>','<option value="en">🇬🇧 English</option>')
    css = once(css,OLD_CSS,NEW_CSS)
    css = once(css,OLD_MEDIA,NEW_MEDIA)
    js = once(js,"  const english = ['en','English','English'];\n","  const english = ['en','English','English'];\n"+FLAGS)
    js = once(js,OLD_OPTION,NEW_OPTION)
    js = once(js,OLD_OBSERVER,'')
    return dict(zip(FILES,(html,css,js)))


def main():
    p=argparse.ArgumentParser(); g=p.add_mutually_exclusive_group(required=True)
    g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true');a=p.parse_args()
    changes=plan(ROOT)
    with tempfile.TemporaryDirectory() as directory:
        file=Path(directory)/'v37-localisation.js'
        file.write_text(changes.get(FILES[2],(ROOT/FILES[2]).read_text(encoding='utf-8')),encoding='utf-8')
        subprocess.run(['node','--check',str(file)],check=True)
    if a.apply:
        originals={name:(ROOT/name).read_bytes() for name in changes}; written=[]
        try:
            for name,value in changes.items():
                written.append(name);(ROOT/name).write_text(value,encoding='utf-8')
        except Exception:
            for name in written:(ROOT/name).write_bytes(originals[name])
            raise
    print(('Applied' if a.apply else 'Compatible')+': '+(', '.join(changes) or 'already installed'))

if __name__=='__main__': main()
