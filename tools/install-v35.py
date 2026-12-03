#!/usr/bin/env python3
"""V35: add global initial YouTube mute; preserve V34 and CMS data."""
import argparse, copy, json, os, re, subprocess, sys, tempfile
from pathlib import Path
try:
    from ruamel.yaml import YAML
except ImportError:
    sys.exit('Install the local YAML parser: python3 -m pip install ruamel.yaml')
KEY='youtubeMuteDefault'
APP='assets/js/app.js'; LOADER='assets/js/content-loader.js'; INDEX='index.html'
SCHEMA='.pages.yml'; SITE='content/site.json'
RESTORES=('tools/restore-uat-history.cjs','tools/restore-uat-content.cjs')
FILES=(APP,LOADER,INDEX,SCHEMA,SITE,*RESTORES)
MARK='// V35: initial mute only; never override the viewer after readiness.'
FIELD={'name':KEY,'label':'YouTube videos muted by default (all videos)','type':'boolean','default':True,'description':'Start embedded YouTube videos muted when the player API is ready. Viewers can unmute using the player controls. Off leaves normal YouTube audio behaviour. Does not change Vimeo, local videos or order alerts.'}
OLD='''        const player = new YT.Player(iframe, {events:{onReady:setSize,onApiChange:setSize}});'''
NEW='''        // V35: initial mute only; never override the viewer after readiness.
        const muteByDefault = site.youtubeMuteDefault !== false;
        let initialAudioApplied = false;
        function onReady(event) {
          if (!iframe.isConnected) return;
          if (!initialAudioApplied) {
            initialAudioApplied = true;
            if (muteByDefault) {
              try { event.target.mute(); } catch (_) { /* Keep the embed usable. */ }
            }
          }
          setSize(event);
        }
        const player = new YT.Player(iframe, {events:{onReady,onApiChange:setSize}});'''
def once(s,a,b,label):
    if s.count(a)!=1: raise ValueError(f'{label}: expected one anchor; found {s.count(a)}')
    return s.replace(a,b,1)
def parse_yaml(s): return YAML(typ='safe').load(s)
def schema(raw):
    original=parse_yaml(raw)
    if original.get('settings',{}).get('content',{}).get('merge') is not True: raise ValueError('Expected CMS content merge enabled')
    expected=copy.deepcopy(original)
    sites=[x for x in expected['content'] if x.get('name')=='site']
    if len(sites)!=1 or sites[0].get('path')!='content/site.json': raise ValueError('Unexpected site schema')
    fields=sites[0]['fields']; names=[f.get('name') for f in fields]
    if names.count('youtubeCaptionsDefault')!=1 or names.count('youtubeCaptionSize')!=1: raise ValueError('Expected V28 caption settings')
    if KEY in names:
        if names.count(KEY)!=1 or fields[names.index(KEY)]!=FIELD: raise ValueError('Existing mute field differs; review instead of overwriting')
        return raw
    fields.insert(names.index('youtubeCaptionSize')+1,FIELD)
    # Find next top-level field in the site section; retain all other YAML bytes.
    starts=list(re.finditer(r'(?m)^- name: site[ \t]*$',raw))
    if len(starts)!=1: raise ValueError('Could not find unique site section')
    start=starts[0].end(); end=re.search(r'(?m)^- name: ',raw[start:]); stop=start+end.start() if end else len(raw)
    part=raw[start:stop]; anchors=list(re.finditer(r'(?m)^  - name: youtubeCaptionSize[ \t]*$',part))
    if len(anchors)!=1: raise ValueError('Unexpected caption size layout')
    nxt=re.search(r'(?m)^  - name: ',part[anchors[0].end():]); pos=start+anchors[0].end()+nxt.start() if nxt else stop
    if pos and raw[pos-1]!='\n': raise ValueError('Unexpected schema field boundary')
    block=''.join('  - name: '+KEY+'\n' if k=='name' else '    '+k+': '+('true' if v is True else json.dumps(v,ensure_ascii=False))+'\n' for k,v in FIELD.items())
    out=raw[:pos]+block+raw[pos:]
    if parse_yaml(out)!=expected: raise ValueError('Schema semantic verification failed')
    return out
def site(raw):
    orig=json.loads(raw)
    if not isinstance(orig,dict) or not isinstance(orig.get('home'),dict): raise ValueError('Unexpected site.json')
    if KEY in orig:
        if type(orig[KEY]) is not bool: raise ValueError('Existing mute setting is not boolean')
        return raw
    # Insert one root key after opening brace, preserving all existing text.
    m=re.match(r'(\s*\{)(\s*)',raw)
    if not m: raise ValueError('Unexpected JSON layout')
    whitespace=m.group(2); sep=whitespace if '\n' in whitespace else ' '
    out=raw[:m.end(1)]+sep+'"'+KEY+'": true,'+raw[m.end(1):]
    if json.loads(out)!={**orig,KEY:True}: raise ValueError('Site settings semantic verification failed')
    return out
def plan(root):
    raw={f:(root/f).read_bytes().decode('utf-8') for f in FILES}
    old={f:s.replace('\r\n','\n') for f,s in raw.items()}; new=dict(old)
    if '// V34: format public editorial text' not in old[APP] or 'assets/css/v34-editorial-formatting.css?v=34' not in old[INDEX]: raise ValueError('Expected V34 installed')
    if 'attachYoutubeCaptions(player);' not in old[APP] or 'function disposeYoutubePlayers()' not in old[APP]: raise ValueError('Expected V28 shared YouTube integration')
    installed=MARK in old[APP]
    if installed:
        if NEW not in old[APP] or 'assets/js/app.js?v=35' not in old[LOADER] or 'assets/js/content-loader.js?v=35' not in old[INDEX]: raise ValueError('Partial or modified V35 source; review before proceeding')
    else:
        new[APP]=once(old[APP],OLD,NEW,'YouTube player ready handler')
        new[LOADER]=once(old[LOADER],'assets/js/app.js?v=34','assets/js/app.js?v=35','app cache version')
        new[INDEX]=once(old[INDEX],'assets/js/content-loader.js?v=34','assets/js/content-loader.js?v=35','loader cache version')
    new[SCHEMA]=schema(old[SCHEMA]);new[SITE]=site(old[SITE])
    # V28 already treats global video settings specially in both restoration scripts.
    for f in RESTORES:
        before="['youtubeCaptionsDefault','youtubeCaptionSize']"; after="['youtubeCaptionsDefault','youtubeCaptionSize','youtubeMuteDefault']"
        if after in old[f]:
            if old[f].count(after)!=1 or before in old[f]: raise ValueError('Unexpected restore list: '+f)
        else: new[f]=once(old[f],before,after,f)
    # Preserve line endings, stage and syntax-check every planned JS change.
    for f in FILES:
        if '\r\n' in raw[f]: new[f]=new[f].replace('\n','\r\n')
    changes={f:s for f,s in new.items() if s!=raw[f]}
    with tempfile.TemporaryDirectory() as d:
        for f,s in changes.items():
            if f.endswith(('.js','.cjs')):
                p=Path(d)/Path(f).name; p.write_bytes(s.encode());subprocess.run(['node','--check',str(p)],check=True)
    return changes

def main():
    p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true');args=p.parse_args();root=Path.cwd()
    changes=plan(root); print('V35 files to update: '+(', '.join(changes) or 'already applied'))
    print('Only the new global mute setting is added to CMS data. Existing values, guide/FAQ/support content and V34 styles are retained.')
    if args.check: print('Read-only check passed.');return
    original={f:(root/f).read_bytes() for f in changes};staged={};applied=[]
    try:
        for f,s in changes.items():
            target=root/f
            with tempfile.NamedTemporaryFile(dir=target.parent,prefix='.v35-',delete=False) as t: staged[f]=Path(t.name);t.write(s.encode())
            os.chmod(staged[f],target.stat().st_mode & 0o777)
        for f in staged:
            if (root/f).read_bytes()!=original[f]: raise ValueError(f'{f} changed during installation')
        for f,tmp in staged.items(): os.replace(tmp,root/f);applied.append(f)
    except Exception:
        for f in applied: (root/f).write_bytes(original[f])
        raise
    finally:
        for p in staged.values(): p.unlink(missing_ok=True)
    print('V35 applied locally. Run regression tests before committing.')
if __name__=='__main__':
    try: main()
    except Exception as e: print('V35 stopped: '+str(e),file=sys.stderr);sys.exit(1)
