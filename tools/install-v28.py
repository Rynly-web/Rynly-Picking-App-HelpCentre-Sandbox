#!/usr/bin/env python3
"""Patch the current V27 checkout; preview is read-only. Requires ruamel.yaml."""
import argparse, copy, io, json, re, subprocess, sys, tempfile
from pathlib import Path
try:
    from ruamel.yaml import YAML
except ImportError:
    sys.exit('Install the local YAML dependency first: python3 -m pip install ruamel.yaml')

def once(s,a,b):
    if s.count(a)!=1: raise ValueError('Unexpected source anchor: '+a[:110])
    return s.replace(a,b,1)
def clone(value):
    # Plain copies avoid duplicating existing YAML anchor names when defining a second block.
    if isinstance(value,dict): return {k:clone(v) for k,v in value.items()}
    if isinstance(value,list): return [clone(v) for v in value]
    return copy.deepcopy(value)
def schema(raw):
    y=YAML(); y.preserve_quotes=True; y.width=1000; y.indent(mapping=2,sequence=2,offset=0)
    cfg=y.load(raw); before=clone(cfg)
    if cfg.get('settings',{}).get('content',{}).get('merge') is not True: raise ValueError('CMS content merge must be enabled')
    guide=next(x for x in cfg['content'] if x['name']=='videos')
    site=next(x for x in cfg['content'] if x['name']=='site')
    items=next(x for x in guide['fields'] if x['name']=='items')
    if items.get('type')!='object': raise ValueError('Expected V27 guide object list; no files changed')
    oldfields=items['fields']; names=[x['name'] for x in oldfields]
    needed={'published','title','id','autoId','description','videos','video','videoText','extraInfo','pdf','slide','relatedFaq','icon','iconColour','topics','searchTerms'}
    if set(names)!=needed or len(names)!=len(needed): raise ValueError('Unexpected guide fields; inspect schema instead of risking data loss: '+str(names))
    byname={f['name']:f for f in oldfields}; common={'published','title','id','autoId','description','icon','iconColour','topics','searchTerms'}
    # Group retains original objects (and original YAML anchors referenced elsewhere).
    # Every legacy parent field stays configured but hidden. No record data is deleted.
    group_fields=[]
    for f in oldfields:
        if f['name']=='videos':
            f['label']='Individual videos in this group'
            f['description']='Add or reorder individual tutorials. A group appears only when at least one visible tutorial has a configured video.'
        elif f['name'] not in common:
            f['hidden']=True
        group_fields.append(f)
    # Copy the original definitions for standalone guides. No unused child list is shown.
    source_before=next(x for x in before['content'] if x['name']=='videos')['fields'][0]['fields']
    single_fields=[clone(f) for f in source_before if f['name']!='videos']
    single_video=next(f for f in single_fields if f['name']=='video')
    single_video['label']='Video link and orientation'
    single_video['description']='Choose a video provider, enter its link and select the orientation.'
    # Keep list collapse/order behaviour; explicit type stored alongside original fields.
    items['type']='block';items['blockKey']='guideKind'
    items['description']='Add a Single video or a Video group. Drag items to reorder. Expand an existing item to edit it. Do not change the type of existing items or delete them to convert them; ask the maintainer to preserve their IDs and content.'
    del items['fields']
    items['blocks']=[{'name':'group','label':'Video group','fields':group_fields},{'name':'single','label':'Single video','fields':single_fields}]
    # Keep settings global and separate from individual videos.
    sf=site['fields']; index=next(i for i,f in enumerate(sf) if f['name']=='videoPlaybackGuidance')+1
    sf.insert(index,{'name':'youtubeCaptionsDefault','label':'YouTube captions on by default (all videos)','type':'boolean','default':True,'description':'Requests captions automatically when a YouTube video plays, if a caption track exists. Off follows the viewer’s YouTube preference. Does not autoplay videos.'})
    sf.insert(index+1,{'name':'youtubeCaptionSize','label':'YouTube default caption size (all videos)','type':'select','default':'2','description':'Applies to every embedded YouTube video when the caption controls are available. Viewers can still change the size. No effect on Vimeo or local videos.','options':{'values':[{'name':str(v),'label':label} for v,label in [(-1,'Smaller (-1)'),(0,'Standard (0)'),(1,'Medium (1)'),(2,'Large (2)'),(3,'Extra large (3)')]]}})
    output=io.StringIO(); y.dump(cfg,output); result=output.getvalue()
    # Reparse and verify all unrelated content definitions and root config are semantically unchanged.
    verified=YAML(typ='safe').load(result); expected=clone(cfg)
    if verified!=expected: raise ValueError('YAML round-trip failed')
    vg=next(x for x in verified['content'] if x['name']=='videos')['fields'][0]
    variants={b['name']:{f['name']:f for f in b['fields']} for b in vg['blocks']}
    if vg['blockKey']!='guideKind' or set(variants)!= {'single','group'}: raise ValueError('Invalid guide block definitions')
    for key in ('video','videoText','extraInfo','pdf','slide','relatedFaq'):
        if variants['group'][key].get('hidden') is not True: raise ValueError('Legacy group field not hidden: '+key)
    for kind in variants.values():
        if not kind['id'].get('hidden') or not kind['autoId'].get('hidden'): raise ValueError('Protected IDs must stay hidden')
    if 'videos' in variants['single'] or variants['single']['video'].get('hidden'): raise ValueError('Incorrect standalone editor')
    for k,v in before.items():
        if k!='content' and verified[k]!=v: raise ValueError('Unrelated CMS settings changed: '+k)
    for old,new in zip(before['content'],verified['content']):
        if old['name'] not in ('videos','site') and old!=new: raise ValueError('Unrelated CMS schema changed: '+old['name'])
    # Preserve the original formatting and comments outside the two changed areas.
    # If the YAML emitter changed cross-section anchors, keep its full verified output.
    def guide_bounds(text):
        start=text.index('\n- name: videos\n',text.index('\ncontent:\n'))
        return start,text.index('\n- name: faqs\n',start)
    a,b=guide_bounds(raw); c,d=guide_bounds(result)
    caption_start=result.index('\n  - name: youtubeCaptionsDefault\n'); caption_end=result.index('\n  - name: home\n',caption_start)
    hybrid=raw[:a]+result[c:d]+raw[b:]
    pos=hybrid.index('\n  - name: home\n',hybrid.index('\n- name: site\n'))
    hybrid=hybrid[:pos]+result[caption_start:caption_end]+hybrid[pos:]
    try:
        if YAML(typ='safe').load(hybrid)==expected: return hybrid
    except Exception:
        pass
    return result

def plan(root):
    read=lambda f:(root/f).read_text(encoding='utf-8')
    files=['.pages.yml','content/guides.json','content/site.json','assets/js/app.js','assets/js/content-loader.js','index.html','tools/check-content.cjs','tools/restore-uat-history.cjs','tools/restore-uat-content.cjs','tools/test-v26.py']
    old={f:read(f) for f in files}; new={}
    if 'assets/js/content-loader.js?v=27' not in old['index.html']: raise ValueError('Expected installed V27. For V28 already installed, do not rerun the installer.')
    new['.pages.yml']=schema(old['.pages.yml'])
    raw=subprocess.check_output(['node',str(root/'tools/guide-layout.cjs'),str(root/'content/guides.json')],text=True)
    original=json.loads(old['content/guides.json']); migrated=json.loads(raw)
    check=copy.deepcopy(migrated)
    for before,after in zip(original['items'],check['items']):
        if 'guideKind' not in before: after.pop('guideKind')
    if check!=original: raise ValueError('Migration would alter original guide data')
    print('Guide migration: '+str(len(migrated['items']))+' rows, '+str(sum(len(x.get('videos') or []) for x in migrated['items']))+' child records. All original data verified identical.')
    for g in migrated['items']: print('  '+g['guideKind']+': '+g.get('title',''))
    new['content/guides.json']=raw
    site=json.loads(old['content/site.json']);site.setdefault('youtubeCaptionsDefault',True);site.setdefault('youtubeCaptionSize','2')
    new['content/site.json']=json.dumps(site,indent=2,ensure_ascii=False)+'\n'
    loader=old['assets/js/content-loader.js']
    loader=once(loader,'if (Array.isArray(g.videos) && g.videos.length > 0) {',"if (g.guideKind === 'group' || (Array.isArray(g.videos) && g.videos.length > 0)) {")
    loader=once(loader,'g.videos = g.videos.filter(v => v.published !== false)', 'g.videos = (Array.isArray(g.videos) ? g.videos : []).filter(v => v.published !== false)')
    new['assets/js/content-loader.js']=once(loader,'assets/js/app.js?v=27','assets/js/app.js?v=28')
    app=old['assets/js/app.js']; code=read('tools/v28-youtube-captions.js')
    app=once(app,'  function videoMedia(guide) {',code+'\n  function videoMedia(guide) {')
    app=once(app,'player = makeFrame("https://www.youtube-nocookie.com/embed/" + media.id + "?rel=0", guide.title + " video (YouTube)");','player = makeFrame(youtubeEmbedUrl(media.id), guide.title + " video (YouTube)");\n      attachYoutubeCaptions(player);')
    new['assets/js/app.js']=once(app,'    app.replaceChildren();','    disposeYoutubePlayers();\n    app.replaceChildren();')
    new['index.html']=once(old['index.html'],'assets/js/content-loader.js?v=27','assets/js/content-loader.js?v=28')
    check=old['tools/check-content.cjs']; anchor='const videos=guides.flatMap(g=>Array.isArray(g.videos)&&g.videos.length?g.videos:[g]);'
    check=once(check,anchor,'''for(const g of guides){
   if(!['single','group'].includes(g.guideKind))fail('Missing or unknown guide type: '+g.id);
   if(g.videos!=null&&!Array.isArray(g.videos))fail('Invalid child video list: '+g.id);
   if(g.guideKind==='single'&&Array.isArray(g.videos)&&g.videos.length)fail('Single video contains child videos: '+g.id);
  }
  const videos=guides.flatMap(g=>g.guideKind==='group'||(Array.isArray(g.videos)&&g.videos.length)?(Array.isArray(g.videos)?g.videos:[]):[g]);''')
    check=once(check,'guides.flatMap(g=>Array.isArray(g.videos)&&g.videos.length?g.videos:[g]).length','guides.flatMap(g=>g.guideKind===\'group\'||(Array.isArray(g.videos)&&g.videos.length)?(Array.isArray(g.videos)?g.videos:[]):[g]).length')
    new['tools/check-content.cjs']=check
    hist=once(old['tools/restore-uat-history.cjs'],"const {convert,grouped}=require('./faq-layout.cjs');", "const {convert,grouped}=require('./faq-layout.cjs');\nconst {migrateGuides}=require('./guide-layout.cjs');")
    hist=once(hist,'let restored=JSON.parse(raw);', '''let restored=JSON.parse(raw);
if(i.section==='guides'){
 restored=migrateGuides(restored);
 raw=JSON.stringify(restored,null,2)+'\\n';
}
if(i.section==='site'){
 for(const key of ['youtubeCaptionsDefault','youtubeCaptionSize']) if(!Object.hasOwn(restored,key)&&Object.hasOwn(before,key))restored[key]=before[key];
 raw=JSON.stringify(restored,null,2)+'\\n';
}''')
    new['tools/restore-uat-history.cjs']=hist
    restore=old['tools/restore-uat-content.cjs']; anchor="const replacements={site:prodSite};"
    new['tools/restore-uat-content.cjs']=once(restore,anchor,"for(const key of ['youtubeCaptionsDefault','youtubeCaptionSize']) {\n if(Object.hasOwn(uatSite,key))prodSite[key]=uatSite[key]; else delete prodSite[key];\n}\n"+anchor)
    # V26 counted one guide icon field. V28 deliberately has two block variants.
    new['tools/test-v26.py']=once(old['tools/test-v26.py'],"schema,re.M))==6", "schema,re.M))==(7 if 'blockKey: guideKind' in schema else 6)")
    with tempfile.TemporaryDirectory() as d:
        for name,value in new.items():
            if name.endswith(('.js','.cjs')):
                p=Path(d)/Path(name).name;p.write_text(value,encoding='utf-8');subprocess.run(['node','--check',str(p)],check=True)
    return new

def main():
    p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True);g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true');a=p.parse_args();root=Path.cwd()
    new=plan(root)
    print('V28 files to update: '+', '.join(new))
    if not a.apply: print('Preview only; no files written.');return
    for f,text in new.items():
        p=root/f;tmp=p.with_name(p.name+'.v28tmp');tmp.write_text(text,encoding='utf-8');tmp.replace(p)
    print('V28 applied locally. No FAQs, media or workflows overwritten. Validate before publishing.')
if __name__=='__main__':
    try:main()
    except Exception as e: print('V28 stopped: '+str(e),file=sys.stderr);sys.exit(1)
