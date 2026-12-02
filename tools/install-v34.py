#!/usr/bin/env python3
"""V34: extend V33 plain-text presentation without changing stored content."""
import argparse, os, subprocess, sys, tempfile
from pathlib import Path

CSS='assets/css/v34-editorial-formatting.css'
FILES=('assets/js/app.js','assets/js/content-loader.js','index.html')
MARK='// V34: format public editorial text without changing CMS data.'

def once(s,a,b,label):
    if s.count(a)!=1:
        raise ValueError(f'{label}: expected one anchor, found {s.count(a)}. Stop and review local source.')
    return s.replace(a,b,1)

HELPER='''  // V34: format public editorial text without changing CMS data.
  function formattedPlaybackGuidance(value, url) {
    const copy = formattedGuidance("video-fallback editorial-playback", value);
    // Preserve the existing V23 link wording and fallback behavior. Only text
    // nodes produced by the safe formatter are inspected; no HTML is parsed.
    for (const line of copy.querySelectorAll("p, li")) {
      const text = line.textContent;
      const match = /open the video directly/i.exec(text);
      if (!match) continue;
      const link = n("a", "", match[0]);
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      line.replaceChildren(text.slice(0, match.index), link,
        text.slice(match.index + match[0].length));
      return copy;
    }
    const link = n("a", "", "Open the video directly");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    copy.append(append(n("p", "editorial-paragraph editorial-direct-link"), link, "."));
    return copy;
  }
'''
PLAYBACK_OLD='''      const fallback = n("p", "video-fallback");
      fallback.style.whiteSpace = "pre-line";
      const match = /open the video directly/i.exec(guidance);
      const link = n("a", "", match ? match[0] : "Open the video directly");
      link.href = openUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (match) {
        append(fallback, guidance.slice(0, match.index), link,
          guidance.slice(match.index + match[0].length));
      } else {
        if (guidance) append(fallback, guidance, "\\n");
        append(fallback, link, ".");
      }
      card.append(fallback);'''
REPLACEMENTS=[
 ('  function videoMedia(guide) {',HELPER+'  function videoMedia(guide) {','video helper'),
 ('if (intro) box.append(n("p", "page-intro", intro));','if (cleanText(intro)) box.append(formattedGuidance("page-intro editorial-intro", intro));','page intro'),
 ('append(n("span", "row-copy"), n("span", "row-title", title))','append(n("div", "row-copy"), n("span", "row-title", title))','row copy container'),
 ('if (desc) copy.append(n("span", "row-description", desc));','if (cleanText(desc)) copy.append(formattedGuidance("row-description editorial-summary", desc));','guide row descriptions'),
 ('append(n("span", "feature-copy"), n("span", "feature-title", item.title), n("span", "feature-subtitle", item.desc))','append(n("div", "feature-copy"), n("span", "feature-title", item.title), cleanText(item.desc) ? formattedGuidance("feature-subtitle editorial-summary", item.desc) : null)','home summaries'),
 ('if (description) card.append(n("p", "video-description", description));','if (description) card.append(formattedGuidance("video-description editorial-video-copy", description));','video description'),
 ('outline.append(n("p", "video-description", extraInfo));','outline.append(formattedGuidance("video-description editorial-video-copy", extraInfo));','what video covers'),
 ('case "paragraph": return n("p", "", block.text);','case "paragraph": return cleanText(block.text) ? formattedGuidance("editorial-article-copy", block.text) : null;','FAQ paragraph'),
 ('case "heading": return n("h2", "", block.text);','case "heading": return n("h2", "editorial-label", block.text);','FAQ heading'),
 ('const list = n("ul");\n        (block.items || []).forEach(item => list.append(n("li", "", item)));','const list = n("ul", "editorial-structured-list");\n        (block.items || []).forEach(item => list.append(n("li", "", item)));','FAQ structured list'),
 ('if (text) parent.append(n("p", "media-explanation", text));','if (text) parent.append(formattedGuidance("media-explanation editorial-media-copy", value));','media and related-video text'),
 ('const list = n("ul", "media-bullets");','const list = n("ul", "media-bullets editorial-structured-list");','media structured list'),
 (PLAYBACK_OLD,'      card.append(formattedPlaybackGuidance(guidance, openUrl));','V23 shared playback note'),
]

def renderer(s):
    if '// V33: preserve CMS guidance structure' not in s or 'formattedGuidance("support-description", item.description, item.bullets)' not in s:
        raise ValueError('Expected installed V33 support formatting.')
    for a,b,label in REPLACEMENTS: s=once(s,a,b,label)
    return s

def plan(root):
    old={f:(root/f).read_bytes().decode('utf-8') for f in FILES}
    if not (root/CSS).is_file() or not (root/CSS).read_text().startswith('/* V34:'):
        raise ValueError('Copy the supplied V34 stylesheet first.')
    if 'assets/css/v33-guidance-formatting.css?v=33' not in old['index.html']:
        raise ValueError('Expected V33 stylesheet reference.')
    if MARK in old[FILES[0]]:
        if not all(b in old[FILES[0]].replace('\r\n','\n') for _,b,_ in REPLACEMENTS) or 'assets/js/app.js?v=34' not in old[FILES[1]] or 'assets/js/content-loader.js?v=34' not in old[FILES[2]] or CSS+'?v=34' not in old[FILES[2]]:
            raise ValueError('Partial V34 installation. Review local diff.')
        return {}
    new=dict(old)
    app=old[FILES[0]]; new[FILES[0]]=renderer(app.replace('\r\n','\n'))
    if '\r\n' in app: new[FILES[0]]=new[FILES[0]].replace('\n','\r\n')
    new[FILES[1]]=once(old[FILES[1]],'assets/js/app.js?v=33','assets/js/app.js?v=34','app cache version')
    index=once(old[FILES[2]],'assets/js/content-loader.js?v=33','assets/js/content-loader.js?v=34','loader cache version')
    nl='\r\n' if '\r\n' in index else '\n'
    new[FILES[2]]=once(index,'</head>','  <link rel="stylesheet" href="'+CSS+'?v=34">'+nl+'</head>','HTML head')
    with tempfile.TemporaryDirectory() as d:
        for f in FILES[:2]:
            p=Path(d)/Path(f).name;p.write_bytes(new[f].encode());subprocess.run(['node','--check',str(p)],check=True)
    return {f:v for f,v in new.items() if v!=old[f]}

def main():
    p=argparse.ArgumentParser(description=__doc__);m=p.add_mutually_exclusive_group(required=True);m.add_argument('--check',action='store_true');m.add_argument('--apply',action='store_true');args=p.parse_args(); root=Path.cwd()
    changes=plan(root)
    print('V34 files to update: '+(', '.join(changes) or 'already applied'))
    print('No writes to content/, .pages.yml, search, IDs, media, player configuration or workflows.')
    if args.check: print('Read-only check passed.'); return
    # Stage all files before replacing any. Restore originals if a replacement fails.
    original={f:(root/f).read_bytes() for f in changes}; staged={}; applied=[]
    try:
        for f,v in changes.items():
            target=root/f
            with tempfile.NamedTemporaryFile(dir=target.parent,prefix='.v34-',delete=False) as tmp:
                staged[f]=Path(tmp.name);tmp.write(v.encode())
            os.chmod(staged[f],target.stat().st_mode & 0o777)
        for f,path in staged.items():
            if (root/f).read_bytes()!=original[f]: raise ValueError(f'{f} changed during installation')
            os.replace(path,root/f);applied.append(f)
    except Exception:
        for f in applied: (root/f).write_bytes(original[f])
        raise
    finally:
        for path in staged.values(): path.unlink(missing_ok=True)
    print('V34 applied locally. Run tests before committing.')
if __name__=='__main__':
    try: main()
    except Exception as e: print('V34 stopped: '+str(e),file=sys.stderr);sys.exit(1)
