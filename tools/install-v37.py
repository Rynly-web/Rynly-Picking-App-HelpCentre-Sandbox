#!/usr/bin/env python3
"""Patch only the existing V36 entry points; fail closed on incompatible source."""
import argparse, re, subprocess, tempfile, os
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BAR='''      <div class="rynly-language-bar" id="rynly-language-bar">
        <div class="rynly-language-inner">
          <label class="rynly-language-label" id="rynly-language-label" for="rynly-language">
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>Language
          </label>
          <select class="rynly-language-select" id="rynly-language" aria-describedby="rynly-language-hint" disabled><option value="en">English</option></select>
          <span id="rynly-language-hint" class="sr-only">Changing language reloads this page and stops video playback.</span>
          <p class="rynly-locale-status" id="rynly-locale-status" role="status" hidden></p>
        </div>
      </div>'''
# Preserve exact existing file text except insertion points and version strings.
def once(s,a,b):
 if s.count(a)!=1: raise ValueError(f'Expected exactly one anchor: {a[:100]!r}; found {s.count(a)}')
 return s.replace(a,b,1)
def cache(s,path,v):
 pat=re.escape(path)+r'\?v=\d+'
 if len(re.findall(pat,s))!=1: raise ValueError('Cache anchor missing/ambiguous: '+path)
 return re.sub(pat,path+'?v='+str(v),s,count=1)
def plan(root):
 files=['index.html','assets/js/content-loader.js','assets/js/search.js']; old={p:(root/p).read_text() for p in files}
 html,loader,search=[old[p] for p in files]
 if 'v36-image-sizing.css?v=36' not in html: raise ValueError('Expected V36 installed first.')
 for p in ['assets/js/v37-localisation.js','assets/css/v37-localisation.css','localisation/languages.json','localisation/fields.json','localisation/ui.json']:
  if not (root/p).is_file():raise ValueError('Missing supplied file: '+p)
 # Installation is idempotent, but fail on a partial install.
 marks=['id="rynly-language-bar"' in html,'window.RynlyLocale.apply();' in loader,'V37 bilingual search' in search]
 if all(marks): return {}
 if any(marks):raise ValueError('Partial V37 installation; inspect local diff.')
 html=once(html,'  <script src="assets/js/content-loader.js?v=36" defer></script>','  <script src="assets/js/v37-localisation.js?v=37" defer></script>\n  <script src="assets/js/content-loader.js?v=37" defer></script>')
 html=once(html,'</head>','  <link rel="stylesheet" href="assets/css/v37-localisation.css?v=37">\n</head>')
 html=once(html,'    </footer>',BAR+'\n    </footer>')
 # Put globe outside replaceable label text, keeping it when label is translated.
 html=html.replace('</svg>Language\n          </label>','</svg><span id="rynly-language-label-text">Language</span>\n          </label>')
 loader=once(loader,'    window.RYNLY_FAQ_SECTIONS = sections;','    window.RYNLY_FAQ_SECTIONS = sections;\n    // V37: translate the filtered in-memory view only.\n    if (window.RynlyLocale) {\n      await window.RynlyLocale.init();\n      window.RynlyLocale.apply();\n    }')
 # app.js unchanged in V37; retain its original cache version.
 loader=cache(loader,'assets/js/search.js',37)
 search=once(search,"  const normalise = value => String(value ?? '').toLowerCase()", "  // V37 bilingual search: keep English tokenisation unchanged; support non-Latin scripts.\n  const locale = window.RynlyLocale;\n  const isLocalised = locale && locale.language !== 'en';\n  const normalise = value => String(value ?? '').toLowerCase()")
 search=once(search,".replace(/[^a-z0-9]+/g, ' ')",".replace(isLocalised ? /[^\\p{L}\\p{M}\\p{N}]+/gu : /[^a-z0-9]+/g, ' ')")
 search=once(search,"  const tokens = value => normalise(value).split(' ')\n    .filter(word => word && !stopWords.has(word)).map(canonical);", "  const segmenter = isLocalised && typeof Intl.Segmenter === 'function' && locale.language.startsWith('zh') ? new Intl.Segmenter(locale.language,{granularity:'word'}) : null;\n  const tokens = value => {\n    const normal = normalise(value);\n    const words = segmenter ? [...segmenter.segment(normal)].filter(x=>x.isWordLike).map(x=>x.segment) : normal.split(' ');\n    return words.filter(word => word && !stopWords.has(word)).map(word=>/^[a-z]+$/.test(word)?canonical(word):word);\n  };")
 search=once(search,"    const keywords = [...phrases(extra[route]), ...phrases(additionalKeywords)];", "    const englishTitle = title;\n    if (isLocalised) { title=locale.text(title); description=locale.text(description); }\n    const keywords = [...phrases(extra[route]), ...phrases(additionalKeywords), ...(isLocalised ? [englishTitle] : [])];")
 search=once(search,"descriptionField:field(description), bodyField:field(body)","descriptionField:field(description), bodyField:field(isLocalised ? [body,locale.localText(route),locale.englishText(route)].join(' ') : body)")
 result=dict(zip(files,[html,loader,search]));result={k:v for k,v in result.items() if v!=old[k]}
 return relax_cache_tests(root,result)
def relax_cache_tests(root,changes):
 # Keep old regression checks meaningful after the entry-point cache version advances.
 for name in ['tools/test-v35.cjs']:
  path=root/name
  if not path.is_file():continue
  old=path.read_text();new=old
  for asset in ['assets/js/content-loader.js']:
   pattern=r"\.includes\('"+re.escape(asset)+r"\?v=(\d+)'\)"
   new=re.sub(pattern,lambda m: ".match(/"+asset.replace('/','\\/').replace('.','\\.')+r"\?v=(\d+)/)?.[1] >= "+m[1],new)
  if new!=old:changes[name]=new
 return changes
def main():
 p=argparse.ArgumentParser(); g=p.add_mutually_exclusive_group(required=True);g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true');a=p.parse_args()
 changes=plan(ROOT)
 with tempfile.TemporaryDirectory() as tmp:
  for name,data in changes.items():
   if name.endswith(('.js','.cjs')):
    f=Path(tmp)/Path(name).name;f.write_text(data);subprocess.run(['node','--check',str(f)],check=True)
  subprocess.run(['node','--check',str(ROOT/'assets/js/v37-localisation.js')],check=True)
 if a.apply:
  originals={k:(ROOT/k).read_bytes() for k in changes}; written=[]
  try:
   for name,data in changes.items(): (ROOT/name).write_text(data);written.append(name)
  except Exception:
   for name in written:(ROOT/name).write_bytes(originals[name])
   raise
 print(('Applied' if a.apply else 'Compatible')+': '+(', '.join(changes) or 'already installed'))
if __name__=='__main__':main()
