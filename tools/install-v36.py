#!/usr/bin/env python3
"""Add opt-in display sizes to existing FAQ and guided-video images."""
import argparse, re, subprocess, sys, tempfile
from pathlib import Path
try:
    from ruamel.yaml import YAML
except ImportError:
    sys.exit('Missing ruamel.yaml. Install with python3 -m pip install ruamel.yaml')

KEY = 'imageDisplaySize'
CSS = 'assets/css/v36-image-sizing.css'
APP = 'assets/js/app.js'
LOADER = 'assets/js/content-loader.js'
INDEX = 'index.html'
FILES = ('.pages.yml', APP, LOADER, INDEX)
V35_TEST = 'tools/test-v35.cjs'
MARK = '// V36: opt-in image display size; legacy sizing is untouched.'
FIELD = '''- name: imageDisplaySize
  label: Image display size (optional)
  type: select
  description: Changes only this image preview, not the uploaded file. Existing keeps the current layout. Sizes fit smaller screens automatically. Ignored for PDFs.
  options:
    values:
    - name: original
      label: Existing size (unchanged)
    - name: compact
      label: Compact (up to 320 px)
    - name: standard
      label: Standard (up to 480 px)
    - name: large
      label: Large (up to 640 px)
    - name: full
      label: Full available width
'''

def yaml_load(text):
    return YAML(typ='rt').load(text)

def targets(cfg):
    """Only schema field lists, not select choices; traverse shared YAML aliases once."""
    found=[]; seen=set()
    for section_name in ('videos','faqs'):
        matches=[x for x in cfg['content'] if x.get('name')==section_name]
        if len(matches)!=1: raise ValueError(f'Expected one CMS {section_name} section')
        def walk(node):
            if not isinstance(node,dict) or id(node) in seen: return
            seen.add(id(node))
            fields=node.get('fields')
            if isinstance(fields,list):
                names=[f.get('name') for f in fields if isinstance(f,dict)]
                if node.get('name') in (('slide',) if section_name=='videos' else ('image','slide')) and 'src' in names and 'alt' in names:
                    if names.count('alt')!=1 or names.count(KEY)>1: raise ValueError('Unexpected duplicate image fields')
                    if not any(id(fields)==id(x[2]) for x in found): found.append((section_name,node.get('name'),fields))
                for child in fields: walk(child)
            blocks=node.get('blocks')
            if isinstance(blocks,list):
                for child in blocks: walk(child)
        walk(matches[0])
    if not any(a=='videos' for a,b,c in found) or not any(a=='faqs' and b=='image' for a,b,c in found):
        raise ValueError('Could not locate both guided-video and FAQ image schemas')
    return found

def schema(raw):
    cfg=yaml_load(raw); lists=targets(cfg); field=yaml_load(FIELD)[0]
    edits=[]; lines=raw.splitlines(keepends=True); newline='\r\n' if '\r\n' in raw else '\n'
    for section,name,fields in lists:
        existing=[f for f in fields if f.get('name')==KEY]
        if existing:
            if existing[0]!=field: raise ValueError('Existing imageDisplaySize has a different definition; review before proceeding')
            continue
        index=next(i for i,f in enumerate(fields) if f.get('name')=='alt')
        line,_=fields.lc.item(index)
        match=re.fullmatch(r'( *)- name: alt\s*',lines[line].rstrip('\r\n'))
        if not match: raise ValueError('Unexpected YAML layout near alt field; no changes applied')
        indent=match.group(1)
        edits.append((line,''.join(indent+x+newline for x in FIELD.splitlines())))
        fields.insert(index,yaml_load(FIELD)[0])
    if len({p for p,_ in edits})!=len(edits): raise ValueError('Ambiguous YAML alias location')
    for line,value in sorted(edits,reverse=True): lines.insert(line,value)
    result=''.join(lines)
    if yaml_load(result)!=cfg: raise ValueError('Schema changed beyond intended fields')
    return result,len(edits),len(lists)

def once(s,a,b):
    if s.count(a)!=1: raise ValueError('Expected exactly one source anchor: '+a)
    return s.replace(a,b,1)

OLD='  function zoomableImage(img, label) {\n    const button = n("button", "zoomable-image");'
NEW='''  function zoomableImage(img, label, imageDisplaySize) {
    const button = n("button", "zoomable-image");
    // V36: opt-in image display size; legacy sizing is untouched.
    if (["compact", "standard", "large", "full"].includes(imageDisplaySize)) {
      button.dataset.imageDisplaySize = imageDisplaySize;
    }'''
CALLS=[('figure.append(zoomableImage(img, img.alt));','figure.append(zoomableImage(img, img.alt, item.slide?.imageDisplaySize));'),('figure.append(zoomableImage(image, image.alt));','figure.append(zoomableImage(image, image.alt, block.imageDisplaySize));')]

def renderer(raw):
    s=raw.replace('\r\n','\n')
    if MARK in s:
        if NEW not in s or any(s.count(b)!=1 for a,b in CALLS): raise ValueError('Partial V36 renderer')
        return raw
    # Scope calls to the existing image-only paths. The fixed legacy slide deck is untouched.
    if 'function slideMedia(item, isFaq = false)' not in s or 'case "image": {' not in s:
        raise ValueError('Expected shared supporting-material and FAQ image renderers')
    s=once(s,OLD,NEW)
    for a,b in CALLS: s=once(s,a,b)
    return s.replace('\n','\r\n') if '\r\n' in raw else s

def cache(s,path):
    pattern=re.escape(path)+r'\?v=(\d+)'
    matches=list(re.finditer(pattern,s))
    if len(matches)!=1: raise ValueError('Unexpected cache reference: '+path)
    v=int(matches[0].group(1))
    if v not in (35,36): raise ValueError(f'Expected V35 or V36, found v{v} in {path}. Review local source first.')
    return re.sub(pattern,path+'?v=36',s,count=1)

def plan(root):
    old={f:(root/f).read_bytes().decode('utf-8') for f in FILES}
    css=(root/CSS).read_text(encoding='utf-8')
    if not css.startswith('/* V36:'): raise ValueError('Copy the supplied V36 stylesheet first')
    new=dict(old)
    new['.pages.yml'],count,total=schema(old['.pages.yml'])
    new[APP]=renderer(old[APP]); new[LOADER]=cache(old[LOADER],APP)
    html=cache(old[INDEX],LOADER); link='  <link rel="stylesheet" href="'+CSS+'?v=36">'
    if CSS not in html:
        html=once(html,'</head>',link+('\r\n' if '\r\n' in html else '\n')+'</head>')
    elif html.count(link)!=1: raise ValueError('Unexpected V36 stylesheet reference')
    new[INDEX]=html
    # V35 regression test pins the old cache number; adjust only those two assertions.
    if (root/V35_TEST).is_file():
        old[V35_TEST]=(root/V35_TEST).read_bytes().decode('utf-8')
        new[V35_TEST]=cache(cache(old[V35_TEST],LOADER),APP)
    if 'V35: initial mute only' not in old[APP] or 'V34: format public editorial text' not in old[APP]:
        raise ValueError('Expected V34 editorial formatting and V35 mute implementation. No source files changed.')
    with tempfile.TemporaryDirectory() as d:
        for f in (APP,LOADER):
            p=Path(d)/Path(f).name; p.write_bytes(new[f].encode()); subprocess.run(['node','--check',str(p)],check=True)
    print(f'Image schema definitions: {total}; new optional fields: {count}. Shared aliases preserved.')
    return {f:v for f,v in new.items() if v!=old[f]}

def main():
    p=argparse.ArgumentParser(description=__doc__); g=p.add_mutually_exclusive_group(required=True); g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true');a=p.parse_args(); root=Path.cwd()
    try:
        new=plan(root)
        print('Files to patch: '+(', '.join(new) or 'none (already installed)'))
        if a.check: print('Read-only check passed; no project files modified.'); return
        for f,value in new.items():
            path=root/f; tmp=path.with_name(path.name+'.v36tmp'); tmp.write_bytes(value.encode()); tmp.replace(path)
        print('V36 applied. No content JSON or media files written. Review the diff and test before committing.')
    except (ValueError, OSError, subprocess.CalledProcessError) as e:
        sys.exit('V36 stopped: '+str(e))
if __name__=='__main__': main()
