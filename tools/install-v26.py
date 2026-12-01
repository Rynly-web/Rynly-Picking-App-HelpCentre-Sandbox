#!/usr/bin/env python3
"""V26: additive brand styling and unified FAQ media editing. Stdlib + Node."""
import argparse, json, re, subprocess, tempfile, sys
from pathlib import Path

COLORS = [('','Automatic (recommended)'), ('orange','Orange (#FF663E)'), ('teal-100','Teal 100 (#D7E4E6)'), ('teal-200','Teal 200 (#B7D2D7)'), ('teal-300','Teal 300 (#729FA6)'), ('teal-500','Teal 500 (#357680)'), ('teal-700','Teal 700 (#285960)'), ('teal-800','Teal 800 (#1D4146)'), ('teal-900','Teal 900 (#13292D)'), ('white','White (#F9F4ED)'), ('black','Black (#1C1919)')]

def once(s, a, b, label):
    if s.count(a) != 1: raise ValueError(f'{label}: expected one anchor, found {s.count(a)}')
    return s.replace(a,b,1)

def sub(s, pattern, replacement, label):
    result,count=re.subn(pattern,replacement,s,flags=re.M)
    if count!=1: raise ValueError(f'{label}: expected one anchor, found {count}')
    return result

def scope(s,a,b):
    i=s.index(a); j=s.index(b,i+len(a)); return s[:i],s[i:j],s[j:]

def color_field(indent, key='iconColour', label='Icon colour'):
    p=' '*indent
    result=[f'{p}- name: {key}', f'{p}  label: {label}', f'{p}  type: select',f'{p}  description: Rynly brand colours only. Automatic uses the standard colour; lighter icons receive a dark tile for contrast.',f'{p}  options:',f'{p}    values:']
    for val,name in COLORS:
        result.extend([f'{p}    - name: {val or chr(39)*2}',f'{p}      label: {name}'])
    return '\n'.join(result)+'\n'

def text(x): return x.strip() if isinstance(x,str) else ''

def migrate_faqs(raw):
    data=json.loads(raw)
    if not isinstance(data,dict) or not isinstance(data.get('items'),list): raise ValueError('Expected current FAQ items object')
    migrated=[]
    for faq in data['items']:
        ident=faq.get('id') or faq.get('autoId')
        if ident in ('complete-picking-guide','contact-support-faq'): continue # special original routes are untouched
        slide=faq.get('slide')
        if not isinstance(slide,dict) or not (text(slide.get('src')) or text(slide.get('faqId'))): continue
        # Preserve every original field, including caption and alternative choice.
        block=dict(slide); block['type']='image'
        if re.search(r'\.pdf(?:#page=\d+)?$',text(block.get('src')),re.I):
            if text(block.get('pdfSrc')) and block['pdfSrc']!=block['src']: raise ValueError(f'{ident}: conflicting PDF sources')
            block['pdfSrc']=block.pop('src')
        if faq.get('blocks') is None: faq['blocks']=[]
        if not isinstance(faq.get('blocks'),list): raise ValueError(f'{ident}: existing blocks are not a list')
        if block not in faq['blocks']: faq['blocks'].append(block)
        del faq['slide'] # only after preserving it in the block
        migrated.append(ident)
    return (json.dumps(data,ensure_ascii=False,indent=2)+'\n' if migrated else raw), migrated

def main():
    p=argparse.ArgumentParser(description=__doc__); m=p.add_mutually_exclusive_group(required=True); m.add_argument('--check',action='store_true');m.add_argument('--apply',action='store_true');a=p.parse_args()
    files=['.pages.yml','assets/js/app.js','assets/js/content-loader.js','index.html','tools/check-content.cjs','tools/restore-uat-history.cjs','tools/restore-uat-content.cjs','content/faqs.json']
    old={f:Path(f).read_text(encoding='utf-8') for f in files}; new=dict(old)
    csspath='assets/css/v26-brand.css'; css=(Path(__file__).resolve().parent/'v26-brand.css').read_text(encoding='utf-8')
    markers={'.pages.yml':'# V26 brand and FAQ media', 'assets/js/app.js':'// V26 brand icon palette', 'assets/js/content-loader.js':'// V26 unified FAQ media', 'index.html':'assets/css/v26-brand.css?v=26','tools/check-content.cjs':'// V26 FAQ media options','tools/restore-uat-history.cjs':"['src','poster','pdfSrc']",'tools/restore-uat-content.cjs':"'guidesIconColour'"}
    installed=[k for k,v in markers.items() if v in old[k]]
    if installed and len(installed)!=len(markers): raise ValueError('Partial V26 installation; inspect before continuing: '+', '.join(installed))
    if not installed:
        y=old['.pages.yml']; a0, faq, b0=scope(y,'- name: faqs\n','- name: support\n')
        # Use the existing select's exact options, preserving aliases and existing FAQ IDs.
        _, legacy, _=scope(faq,'    - name: slide\n','    - name: relatedVideosIntro\n')
        _, reuse, _=scope(legacy,'      - name: faqId\n','      - name: alt\n')
        reuse=''.join('  '+line+'\n' for line in reuse.splitlines())
        reuse=reuse.replace('label: Reuse screenshot from FAQ','label: Or reuse screenshot from FAQ').replace('Choose an existing FAQ screenshot instead of uploading the same file twice.','Choose the first directly uploaded screenshot from another FAQ. Leave blank when an image or PDF is selected.')
        faq=once(faq,'        label: Screenshot / image\n','        label: Image / PDF / reused screenshot\n','image block label')
        faq=once(faq,'          label: Image\n          type: image\n          options:\n            media: faq-images\n','''          label: Image (optional)
          type: image
          description: Choose one source per block. An uploaded image takes priority over a PDF or reused screenshot.
          options:
            media: faq-images
        - name: pdfSrc
          label: Or PDF file (optional)
          type: file
          description: Leave empty when using an image. PDF opens in a separate tab.
          options:
            media: attachments
            extensions:
            - pdf
'''+reuse,'image source fields')
        faq=once(faq,'label: Text above image (optional)','label: Text above material (optional)','above label')
        faq=once(faq,'label: Text below image (optional)','label: Text below material (optional)','below label')
        faq=once(faq,'label: Bullet points below image (optional)','label: Bullet points below material (optional)','bullet label')
        faq=once(faq,'description: Add blocks in reading order. Drag to move them. Use a screenshot block for an image with optional instructions.','description: Add blocks in reading order. Drag to move them. Use Image / PDF / reused screenshot for supporting material.','article instructions')
        faq=once(faq,'      label: Additional supporting material (optional)\n      type: object\n','      label: Legacy supporting material (retained for older saves)\n      type: object\n      hidden: true\n      readonly: true\n','legacy field')
        faq=once(faq,'    - name: icon\n',color_field(4)+'    - name: icon\n','FAQ icon colour')
        y=a0+faq+b0
        a0, guides, b0=scope(y,'- name: videos\n','- name: faqs\n')
        guides=once(guides,'      - name: icon\n',color_field(6)+'      - name: icon\n','child icon colour')
        # Match indent at line start, not a substring of the child field.
        guides=sub(guides,r'^    - name: icon\n',color_field(4)+'    - name: icon\n','guide icon colour')
        y=a0+guides+b0
        a0, site, b0=scope(y,'- name: site\n','- name: faq-sections\n')
        for field,label in [('contact','Contact support icon colour'),('guides','Guided videos icon colour'),('faq','FAQ homepage icon colour')]:
            anchor=f'    - name: {field}Title\n'
            site=once(site,anchor,color_field(4,field+'IconColour',label)+anchor,'home '+field+' colour')
        new['.pages.yml']=a0+'# V26 brand and FAQ media\n'+site+b0
        app=old['assets/js/app.js']
        helper='''  // V26 brand icon palette: only named, allowlisted brand colours are applied.
  const brandIconColours = new Set(["orange", "teal-100", "teal-200", "teal-300", "teal-500", "teal-700", "teal-800", "teal-900", "white", "black"]);
  function iconTile(className, icon, colour, fallback, size = "") {
    const tile = n("span", className);
    tile.dataset.iconColour = brandIconColours.has(colour) ? colour : fallback;
    tile.append(svg(icon, size));
    return tile;
  }
'''
        app=once(app,'  function row(route, title, desc, icon, meta) {',helper+'  function row(route, title, desc, icon, meta, colour) {','row helper')
        app=once(app,'    if (icon) append(link, append(n("span", "row-icon"), svg(icon)));','    if (icon) append(link, iconTile("row-icon", icon, colour, "teal-700"));','row colour')
        app=once(app,'append(n("span", "feature-icon"), svg(item.icon, "large")),','iconTile("feature-icon", item.icon, site.home?.[item.route === "support" ? "contactIconColour" : item.route === "guides" ? "guidesIconColour" : "faqIconColour"], item.route === "support" ? "orange" : "teal-700", "large"),','home colour')
        app=once(app,'guide.title, guide.description, guide.icon));','guide.title, guide.description, guide.icon, null, guide.iconColour));','guide row')
        app=once(app,'        video.icon || guide.icon\n','        video.icon || guide.icon, null, video.iconColour || guide.iconColour\n','child row')
        if app.count('faq.title, null, faq.icon || "help")')!=2: raise ValueError('Unexpected FAQ row anchors')
        app=app.replace('faq.title, null, faq.icon || "help")','faq.title, null, faq.icon || "help", null, faq.iconColour)')
        # Reuse only directly uploaded images, not PDF-only blocks or chains of references.
        app=once(app,'relatedFaq?.blocks?.filter(block => block.type === "image")','relatedFaq?.blocks?.filter(block => block.type === "image" && typeof block.src === "string" && /\\.(png|jpe?g|webp)$/i.test(block.src))','reused image selector')
        app=once(app,'      case "image": {\n        const group = n("div", "faq-image-block");','''      case "image": {
        // V26: one reorderable block; direct image > PDF > reused screenshot.
        const source = cleanText(block.src);
        const pdfSource = cleanText(block.pdfSrc);
        if ((!source && (pdfSource || cleanText(block.faqId))) || mediaUrl(source, "pdf")) {
          const resource = slideMedia({slide: {...block, src: source || pdfSource}}, true);
          if (resource) return resource;
          const unavailable = n("div", "faq-image-block");
          mediaText(unavailable, block.textAbove);
          unavailable.append(n("p", "figure-placeholder", "Supporting material unavailable"));
          mediaText(unavailable, block.textBelow);
          mediaBullets(unavailable, block.bullets);
          return unavailable;
        }
        if (!source) return null;
        const group = n("div", "faq-image-block");''','unified block renderer')
        app=once(app,'const sources = faqImageCandidates(block.src);','const sources = faqImageCandidates(block.src);\n        if (!sources.length && mediaUrl(source, \"slide-image\")) sources.push(mediaUrl(source, \"slide-image\"));','legacy nested slide paths')
        new['assets/js/app.js']=app
        loader=old['assets/js/content-loader.js']
        loader=once(loader,"      if (block?.type === 'image') block.src = assetPath(block.src);","""      // V26 unified FAQ media: normalise both image and PDF paths.
      if (block?.type === 'image') {
        block.src = assetPath(block.src);
        block.pdfSrc = assetPath(block.pdfSrc);
      }""",'normalise FAQ media')
        new['assets/js/content-loader.js']=sub(loader,r'assets/js/app\.js\?v=\d+','assets/js/app.js?v=26','app cache version')
        html=sub(old['index.html'],r'assets/js/content-loader\.js\?v=\d+','assets/js/content-loader.js?v=26','loader cache version')
        html=sub(html,r'(<meta name="theme-color" content=")[^"]+("[^>]*>)',r'\g<1>#1D4146\2','theme colour')
        new['index.html']=once(html,'</head>','  <link rel="stylesheet" href="assets/css/v26-brand.css?v=26">\n</head>','new CSS link')
        check=old['tools/check-content.cjs']
        check=once(check,"    if(b.type==='image')media(b.src,'Image '+f.id);","""    // V26 FAQ media options: preserve existing image paths and support optional PDF/reuse.
    if(b.type==='image') {
      media(b.src,'Image '+f.id); media(b.pdfSrc,'FAQ PDF '+f.id);
      if(b.faqId&&!faqIDs.has(b.faqId))warn('FAQ '+f.id+' references a missing supporting FAQ '+b.faqId);
      if(b.pdfSrc&&!/\\.pdf(?:#page=\\d+)?$/i.test(b.pdfSrc))fail('FAQ '+f.id+' PDF field must reference a PDF');
      if([b.src,b.pdfSrc,b.faqId].filter(x=>typeof x==='string'&&x.trim()).length>1)warn('FAQ '+f.id+' media block has multiple sources; image takes priority, then PDF, then reuse');
    }""",'validator media')
        # V25 hid unfinished videos but the validator still needs to know their IDs.
        if 'const videos=guides.flatMap(g=>Array.isArray(g.videos)?g.videos:[g]);' in check:
            check=once(check,'const videos=guides.flatMap(g=>Array.isArray(g.videos)?g.videos:[g]);','const videos=guides.flatMap(g=>Array.isArray(g.videos)&&g.videos.length?g.videos:[g]);','standalone IDs with empty CMS arrays')
        if 'guides.flatMap(g=>g.videos||[g]).length' in check:
            check=once(check,'guides.flatMap(g=>g.videos||[g]).length','guides.flatMap(g=>Array.isArray(g.videos)&&g.videos.length?g.videos:[g]).length','video count with empty CMS arrays')
        new['tools/check-content.cjs']=check
        new['tools/restore-uat-history.cjs']=once(old['tools/restore-uat-history.cjs'],"['src','poster'].includes(k)","['src','poster','pdfSrc'].includes(k)",'history asset validation')
        restore=once(old['tools/restore-uat-content.cjs'],"['guidesTitle','guidesSubtitle']","['guidesTitle','guidesSubtitle','guidesIconColour']",'restore UAT video icon colour')
        if 'videoPlaybackGuidance' not in restore:
            restore=once(restore,'const replacements={site:prodSite};',"if (Object.hasOwn(uatSite,'videoPlaybackGuidance')) prodSite.videoPlaybackGuidance=uatSite.videoPlaybackGuidance;\nconst replacements={site:prodSite};",'preserve video guidance')
        new['tools/restore-uat-content.cjs']=restore
    new['content/faqs.json'], migrated=migrate_faqs(old['content/faqs.json'])
    target=Path(csspath)
    if target.exists() and target.read_text(encoding='utf-8')!=css: raise ValueError('Existing brand stylesheet differs; refusing to overwrite it')
    new[csspath]=css
    if installed and not target.exists(): raise ValueError('Partial V26: brand stylesheet missing')
    # Verify JS syntax before writing any destination file.
    with tempfile.TemporaryDirectory() as d:
        for f,v in new.items():
            if f.endswith(('.js','.cjs')):
                temp=Path(d)/Path(f).name;temp.write_text(v,encoding='utf-8');subprocess.run(['node','--check',str(temp)],check=True)
    changed=[f for f in new if (Path(f).read_text(encoding='utf-8') if Path(f).exists() else None)!=new[f]]
    print('V26 files to update: '+(', '.join(changed) if changed else 'none'))
    print('Existing FAQ supporting resources to move into article blocks: '+str(len(migrated)))
    if migrated: print('  '+', '.join(migrated))
    print('Existing image paths, IDs, guide content, video visibility and action workflow definitions preserved.')
    if a.apply:
        for f in changed:
            path=Path(f);path.parent.mkdir(parents=True,exist_ok=True);temp=path.with_name(path.name+'.v26tmp');temp.write_text(new[f],encoding='utf-8');temp.replace(path)
        print('V26 applied locally. Validate and test UAT before committing.')
    else: print('Preview only; no files written.')

if __name__=='__main__':
    try: main()
    except (ValueError, OSError, subprocess.CalledProcessError) as e:
        print(f'V26 stopped: {e}',file=sys.stderr);sys.exit(1)
