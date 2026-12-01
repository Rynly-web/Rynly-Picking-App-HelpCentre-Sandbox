#!/usr/bin/env python3
"""V27 additive installer; standard Python + Node. Run from the Sandbox project root."""
import argparse, json, re, subprocess, tempfile, sys, textwrap
from pathlib import Path

def once(s,a,b):
    if s.count(a)!=1: raise ValueError('Expected exactly one anchor: '+a[:100])
    return s.replace(a,b,1)
def part(s,name,next_name):
    start=s.index('\n- name: '+name+'\n')+1
    end=s.index('\n'+next_name+'\n',start)+1
    return s[:start],s[start:end],s[end:]
def transform(root):
    read=lambda f:(root/f).read_text(encoding='utf-8')
    old={f:read(f) for f in ['.pages.yml','assets/js/app.js','assets/js/content-loader.js','index.html','tools/check-content.cjs','tools/restore-uat-history.cjs','tools/restore-uat-content.cjs','content/faqs.json','content/sections.json','content/site.json']}
    if 'assets/css/v26-brand.css?v=26' not in old['index.html']: raise ValueError('V26 must be installed first')
    y=old['.pages.yml']; new={}
    if 'faqLayout' in y or 'assets/css/v27-brand.css' in old['index.html']:
        if 'faqLayout' not in y or 'assets/css/v27-brand.css' not in old['index.html']: raise ValueError('Partial V27 installation; inspect Git diff')
        print('V27 appears already installed; nothing changed.');return {}
    # Preserve all existing field definitions, anchors, CMS actions and media paths.
    if not re.search(r'^\s+merge: true\s*$',y,re.M): raise ValueError('CMS content merge must be enabled')
    y,n=re.subn(r'(?m)^( +)- name: orange\n\1  label: Orange \(#FF663E\)\s*$',lambda m: m[1]+'- name: orange\n'+m[1]+'  label: Orange icon on teal\n'+m[1]+'- name: orange-accent\n'+m[1]+'  label: White icon on teal — orange outline\n'+m[1]+'- name: orange-outline\n'+m[1]+'  label: Teal icon on warm white — orange outline',y)
    if n!=6: raise ValueError(f'Expected six icon colour selectors; found {n}')
    y=y.replace('Rynly brand colours only. Automatic uses the standard colour; lighter icons receive a dark tile for contrast.','Brand palette only. Automatic uses the recommended treatment; icon and tile contrast adapt together.')
    pre,faq,post=part(y,'faqs','- name: support')
    header,record=faq.split('  - name: items\n',1)
    record='  - name: items\n'+record
    # Refresh the related-video dropdown with current group/child IDs while retaining legacy choices.
    guide_file=json.loads(read('content/guides.json'))
    guides=guide_file if isinstance(guide_file,list) else guide_file['items']
    choices={}
    for g in guides:
        for v in [g]+(g.get('videos') or []):
            vid=v.get('id') or v.get('autoId')
            if isinstance(vid,str) and re.fullmatch(r'[a-z0-9-]+',vid):
                title=v.get('title') or vid
                choices[vid]=str(title)+(' (guide group)' if v is g and g.get('videos') else '')
    match=re.search(r'(?ms)(^    - name: relatedGuides\n.*?^        values:\n)(.*?)(^        multiple: true\n)',record)
    if not match: raise ValueError('Unexpected related-video selector structure')
    legacy=dict(re.findall(r'(?m)^        - name: ([a-z0-9-]+)\n          label: (.+)$',match[2]))
    if not legacy: raise ValueError('No existing related-video selector options found')
    for vid,label in legacy.items():
        if vid not in choices: choices[vid]=label.strip("\"'")+' (previous link — unavailable)'
    options=''.join('        - name: '+vid+'\n          label: '+json.dumps(label,ensure_ascii=False)+'\n' for vid,label in choices.items())
    record=record[:match.start(2)]+options+record[match.end(2):]
    # One shared YAML anchor avoids duplicate IDs/anchors and keeps both article editors identical.
    nested=record.replace('  - name: items\n','  - name: articles\n',1).replace('    label: FAQ articles\n','    label: Articles in this section\n',1)
    nested=once(nested,'\n    fields:\n','\n    fields: &v27_article_fields\n')
    grouped='''  - name: faqLayout
    label: FAQ layout version
    type: string
    hidden: true
    readonly: true
  - name: groups
    label: FAQ sections
    type: object
    description: Expand a section to edit its articles. Drag sections or articles to reorder. Turning a section off hides all its articles. Deleting a section also deletes its articles; hide it instead if unsure.
    list:
      collapsible:
        collapsed: true
        summary: '{fields.title} · Visible on site: {fields.published}'
    fields:
    - name: published
      label: Visible on the Help Centre
      type: boolean
    - name: title
      label: Section heading
      type: string
      required: true
'''+textwrap.indent(nested,'  ')+'''  - name: items
    label: Ungrouped articles (More questions)
    type: object
    description: Articles without a section appear under More questions. Add new articles inside the appropriate section where possible.
    list:
      collapsible:
        collapsed: true
        summary: '{fields.title} · Visible on site: {fields.published}'
    fields: *v27_article_fields
'''
    y=pre+header+grouped+post
    pre,_,post=part(y,'faq-sections','settings:')
    y=pre+post
    y=once(y,'          - { label: FAQ section headings and order, value: sections }\n','')
    y=once(y,'Help centre articles (all FAQs), value: faqs','Help centre articles and sections (all FAQs), value: faqs')
    pre,site,post=part(y,'site','settings:')
    order='''    - name: cardOrder
      label: Homepage card order
      type: select
      description: Drag the three cards to reorder them. Missing cards are appended automatically. Guided videos visibility remains controlled separately.
      list:
        max: 3
      options:
        values:
        - { name: support, label: Contact support }
        - { name: guides, label: Guided videos }
        - { name: faq, label: Find an answer / FAQs }
    - name: toolbarTitle
      label: Toolbar title
      type: string
      description: Short heading shown beside the Rynly logo. Keep it short on mobile.
    - name: searchPlaceholder
      label: Search field placeholder
      type: string
      description: Optional text displayed before a search is entered.
'''
    site=once(site,'    - name: contactIconColour\n',order+'    - name: contactIconColour\n')
    for key,label in [('contact','Contact support'),('guides','Guided videos'),('faq','Find an answer')]:
        field=f'''    - name: {key}Icon
      label: {label} icon shape
      type: select
      description: Leave blank to keep the standard icon.
      options:
        values:
        - {{name: '', label: Automatic}}
        - {{name: headset, label: Headset}}
        - {{name: phone, label: Phone}}
        - {{name: book, label: Book}}
        - {{name: play, label: Play}}
        - {{name: help, label: Question mark}}
        - {{name: file, label: Document}}
        - {{name: list, label: List}}
        - {{name: bag, label: Bag}}
'''
        site=once(site,f'    - name: {key}IconColour\n',field+f'    - name: {key}IconColour\n')
    y=pre+site+post
    # Existing editor schema may contain trailing spaces from earlier updates.
    new['.pages.yml']='\n'.join(l.rstrip() for l in y.splitlines())+'\n'
    # Convert the current checkout only; no content shipped in the ZIP.
    helper=root/'tools/faq-layout.cjs'
    raw=subprocess.check_output(['node',str(helper),str(root/'content/faqs.json'),str(root/'content/sections.json')],text=True)
    new['content/faqs.json']=raw
    f=json.loads(raw); print(f"FAQ migration: {len(f.get('groups',[]))} sections, {sum(len(g.get('articles',[])) for g in f.get('groups',[]))+len(f.get('items',[]))} articles; all original fields and membership verified.")
    site_data=json.loads(old['content/site.json']); home=site_data['home'];home.setdefault('cardOrder',['support','guides','faq']);home.setdefault('toolbarTitle','Help Centre');home.setdefault('searchPlaceholder','Search help, guides and issues')
    new['content/site.json']=json.dumps(site_data,indent=2,ensure_ascii=False)+'\n'
    loader=old['assets/js/content-loader.js']
    anchor="    for (const name of ['faqs','guides','support','sections']) content[name] = records(content[name],name);"
    loader=once(loader,anchor,'''    // V27: one grouped FAQ file in CMS; flatten in memory to preserve all existing routes.
    const faqFile = content.faqs;
    if (faqFile?.faqLayout === 'grouped-v27' || Array.isArray(faqFile?.groups)) {
      if (faqFile.groups !== undefined && !Array.isArray(faqFile.groups)) throw Error('Invalid FAQ groups');
      if (faqFile.items !== undefined && !Array.isArray(faqFile.items)) throw Error('Invalid ungrouped FAQs');
      const items = [], sections = [];
      for (const group of faqFile.groups || []) {
        const {articles = [], ...section} = group;
        if (!Array.isArray(articles)) throw Error('Invalid group articles');
        items.push(...articles);
        sections.push({...section, ids: articles.map(a => a.id || a.autoId)});
      }
      items.push(...(faqFile.items || []));
      content.faqs = {items}; content.sections = {items:sections};
    }
'''+anchor)
    new['assets/js/content-loader.js']=once(loader,'assets/js/app.js?v=26','assets/js/app.js?v=27')
    app=old['assets/js/app.js']
    app=once(app,'new Set(["orange", "teal-100"','new Set(["orange", "orange-accent", "orange-outline", "teal-100"')
    app=once(app,'    features.forEach(item => {','''    // V27: use the saved card order, ignore duplicates/unknown keys, append missing cards.
    const requested = Array.isArray(site.home?.cardOrder) ? site.home.cardOrder : [];
    const ordered = [...new Set([...requested, "support", "guides", "faq"])].map(key => features.find(f => f.route === key)).filter(Boolean);
    const allowedHomeIcons = new Set(["headset", "phone", "book", "play", "help", "file", "list", "bag"]);
    ordered.forEach(item => {
      const key = item.route === "support" ? "contact" : item.route;
      const shape = site.home?.[key + "Icon"];
      if (allowedHomeIcons.has(shape)) item.icon = shape;''')
    app=once(app,'item.route === "support" ? "orange" : "teal-700", "large"','item.route === "support" ? "orange-accent" : "white", "large"')
    # A related FAQ may target a guide that was converted to a group by an editor.
    app=once(app,'    if (Array.isArray(guide.videos)) {\n      guide.videos.forEach(video => videosById.set(video.id, {','''    if (Array.isArray(guide.videos)) {
      // Keep old links to a guide when it becomes a video group.
      videosById.set(guide.id, {video:guide, parent:null, route:"guides/" + guide.id});
      guide.videos.forEach(video => videosById.set(video.id, {''')
    app=once(app,'  installFooterExit();\n','''  const toolbarTitle = cleanText(site.home?.toolbarTitle);
  const toolbar = document.querySelector(".site-title");
  if (toolbar && toolbarTitle) toolbar.textContent = toolbarTitle;
  const search = document.getElementById("site-search");
  const placeholder = cleanText(site.home?.searchPlaceholder);
  if (search && placeholder) search.placeholder = placeholder;
  installFooterExit();
''')
    new['assets/js/app.js']=app
    html=once(old['index.html'],'assets/js/content-loader.js?v=26','assets/js/content-loader.js?v=27')
    new['index.html']=once(html,'</head>','  <link rel="stylesheet" href="assets/css/v27-brand.css?v=27">\n</head>')
    new['assets/css/v27-brand.css']=read('tools/v27-brand.css')
    check=old['tools/check-content.cjs']
    check=once(check,"const [faqs,guides,support,sections]=['faqs','guides','support','sections'].map(name=>list(read(name),name));",'''const {flatten}=require('./faq-layout.cjs');
const {faqs,sections}=flatten(read('faqs'),read('sections'));
const [guides,support]=['guides','support'].map(name=>list(read(name),name));''')
    check=once(check,"if(!videoIDs.has(id))fail('FAQ '+f.id+' links to missing video '+id)","if(!videoIDs.has(id)&&!guideIDs.has(id))fail('FAQ '+f.id+' links to missing video '+id)")
    new['tools/check-content.cjs']=check
    hist=old['tools/restore-uat-history.cjs']
    hist=once(hist,"const fs=require('node:fs');","const fs=require('node:fs');\nconst {convert,grouped}=require('./faq-layout.cjs');")
    hist=once(hist,"const file=files[i.section];","if(i.section==='sections')throw Error('FAQ sections are now restored together with Help centre articles');\nconst file=files[i.section];")
    hist=once(hist,"const raw=git('show',revision+':'+file)+'\\n';\nconst before=JSON.parse(fs.readFileSync(file,'utf8')), restored=JSON.parse(raw);",'''let raw=git('show',revision+':'+file)+'\\n';
const before=JSON.parse(fs.readFileSync(file,'utf8'));
let restored=JSON.parse(raw);
if(i.section==='faqs'&&grouped(before)){
 const oldSections=JSON.parse(git('show',revision+':content/sections.json'));
 restored=convert(restored,oldSections);
 raw=JSON.stringify(restored,null,2)+'\\n';
}''')
    hist=once(hist,"if(i.section!=='site'&&!Array.isArray(restored.items))", "if(i.section!=='site'&&i.section!=='faqs'&&!Array.isArray(restored.items))")
    hist=once(hist,"for(const key of Object.keys(before))if(!Object.hasOwn(restored,key))", "for(const key of Object.keys(before))if(!(i.section==='faqs'&&['items','groups'].includes(key))&&!Object.hasOwn(restored,key))")
    new['tools/restore-uat-history.cjs']=hist
    rest=old['tools/restore-uat-content.cjs']
    rest=once(rest,"const fs = require('node:fs');","const fs = require('node:fs');\nconst {convert,grouped}=require('./faq-layout.cjs');")
    rest=once(rest,"['guidesTitle','guidesSubtitle','guidesIconColour']","['guidesTitle','guidesSubtitle','guidesIconColour','guidesIcon']")
    rest=once(rest,"  const data=parse(prod,name);\n  if (!data || !Array.isArray(data.items))",'''  let data=parse(prod,name);
  if(name==='faqs'&&grouped(parse(root,'faqs'))) data=convert(data,parse(prod,'sections'));
  if (!data || (!(name==='faqs'&&grouped(data))&&!Array.isArray(data.items)))''')
    new['tools/restore-uat-content.cjs']=rest
    # Do not modify any workflow, guide, support, section archive or media file.
    with tempfile.TemporaryDirectory() as d:
        for name,value in new.items():
            if name.endswith(('.js','.cjs')):
                temp=Path(d)/Path(name).name;temp.write_text(value,encoding='utf-8');subprocess.run(['node','--check',str(temp)],check=True)
    return new

def main():
    p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True);g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true');a=p.parse_args();root=Path.cwd()
    new=transform(root)
    if not new:return
    changed=[name for name,v in new.items() if not (root/name).exists() or (root/name).read_text(encoding='utf-8')!=v]
    print('V27 files to update: '+', '.join(changed))
    if not a.apply: print('Preview only; no files written.');return
    for name in changed:
        dst=root/name;dst.parent.mkdir(parents=True,exist_ok=True);tmp=dst.with_name(dst.name+'.v27tmp');tmp.write_text(new[name],encoding='utf-8');tmp.replace(dst)
    print('V27 applied locally. Original guide/support data, section archive and media untouched. Review Git diff and validate before pushing.')
if __name__=='__main__':
    try: main()
    except (ValueError, OSError, subprocess.CalledProcessError) as e:
        print('V27 stopped: '+str(e),file=sys.stderr);sys.exit(1)
