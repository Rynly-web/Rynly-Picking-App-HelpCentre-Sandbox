#!/usr/bin/env python3
"""Add one independently orderable support notice to V30. No dependencies beyond Python and Node."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

FIELDS = '''  - name: supportNotice
    label: Support notice (optional)
    type: object
    description: Independent notice using the operational reminder styling. Move it using Support page section order.
    fields:
    - name: published
      label: Show support notice
      type: boolean
      default: false
    - name: title
      label: Notice heading (optional)
      type: string
    - name: text
      label: Notice text
      type: text
    - name: icon
      label: Notice icon
      type: select
      default: alert
      options:
        values:
        - { name: alert, label: Warning triangle }
        - { name: help, label: Help / information }
        - { name: check, label: Check mark }
        - { name: phone, label: Telephone }
        - { name: headset, label: Headset }
        - { name: book, label: Guide / book }
        - { name: file, label: Document }
        - { name: clock, label: Clock }
'''
OLD_SECTIONS = '    const sections = {contacts: grid, email, reminder};'
NEW_SECTIONS = '''    const sections = {contacts: grid, email, reminder};
    // V31: independent, opt-in support notice. Reuse the existing notice style.
    const customNotice = supportSettings.supportNotice;
    if (customNotice?.published === true) {
      const title = cleanText(customNotice.title);
      const text = cleanText(customNotice.text);
      if (title || text) {
        const allowedIcons = new Set(["alert", "help", "check", "phone", "headset", "book", "file", "clock"]);
        const icon = allowedIcons.has(customNotice.icon) ? customNotice.icon : "alert";
        const box = notice(title, text);
        box.firstElementChild.replaceWith(svg(icon));
        const copy = box.lastElementChild;
        if (!title) copy.querySelector("h3")?.remove();
        if (!text) copy.querySelector("p")?.remove();
        sections.supportNotice = box;
      }
    }'''
OLD_ORDER = 'const order = [...new Set([...requested, "contacts", "email", "reminder"])];'
NEW_ORDER = 'const order = [...new Set([...requested, "contacts", "email", "reminder", "supportNotice"])];'
SEARCH_ANCHOR = "    data.supportSettings?.operationalReminderText || '',"
SEARCH_NEW = SEARCH_ANCHOR + "\n    ...(data.supportSettings?.supportNotice?.published === true ? [data.supportSettings.supportNotice.title || '', data.supportSettings.supportNotice.text || ''] : []),"

def once(text, old, new, label):
    if text.count(old) != 1:
        raise ValueError('Expected exactly one '+label+'; no files written.')
    return text.replace(old,new,1)

def schema(text):
    m = re.search(r'^- name: support\s*\n(?=  label:)',text,re.M)
    if not m: raise ValueError('Support schema not found')
    end = re.search(r'^- name: ',text[m.end():],re.M)
    finish = m.end()+end.start() if end else len(text)
    part = text[m.start():finish]
    if 'path: content/support.json' not in part or '    - name: asNotice\n' not in part:
        raise ValueError('Expected V30 support schema; check that V30 is installed')
    if '  - name: supportNotice\n' in part:
        if FIELDS not in part or '      - name: supportNotice\n' not in part or '      max: 4\n' not in part:
            raise ValueError('Existing support notice schema differs; inspect before updating')
        return text
    order_start = part.index('  - name: sectionOrder\n')
    order_end = part.index('  - name: items\n',order_start)
    order=part[order_start:order_end]
    order=once(order,'      max: 3\n','      max: 4\n','section order maximum')
    order=once(order,'Drag the three sections into the desired website order. Each section appears once; missing sections are appended automatically.', 'Drag sections into the desired website order. Each section appears once; missing sections are appended automatically. The support notice only appears when enabled and populated.', 'section order guidance')
    order=once(order,'      - name: reminder\n        label: Operational reminder\n','      - name: reminder\n        label: Operational reminder\n      - name: supportNotice\n        label: Support notice\n','section order choices')
    return text[:m.start()]+part[:order_start]+order+FIELDS+part[order_end:]+text[finish:]

def update_support(text):
    obj=json.loads(text)
    if not isinstance(obj,dict) or not isinstance(obj.get('items'),list):
        raise ValueError('Unexpected support data layout')
    order=obj.get('sectionOrder',['contacts','reminder','email'])
    if not isinstance(order,list) or any(not isinstance(k,str) for k in order):
        raise ValueError('Unexpected section order')
    if 'supportNotice' not in order:
        obj['sectionOrder']=[*order,'supportNotice']
    if 'supportNotice' not in obj:
        obj['supportNotice']={'published':False,'title':'','text':'','icon':'alert'}
    elif not isinstance(obj['supportNotice'],dict):
        raise ValueError('Unexpected support notice data')
    return text if obj==json.loads(text) else json.dumps(obj,ensure_ascii=False,indent=2)+'\n'

def cache(text,token,old):
    if text.count(token+'31')==1: return text
    return once(text,token+old,token+'31','cache version '+token)

def plan(root):
    paths=['.pages.yml','content/support.json','assets/js/app.js','assets/js/search.js','assets/js/content-loader.js','index.html']
    old={p:(root/p).read_text(encoding='utf-8') for p in paths}; new=dict(old)
    new['.pages.yml']=schema(old['.pages.yml'])
    new['content/support.json']=update_support(old['content/support.json'])
    app=old['assets/js/app.js']
    if 'item.asNotice === true' not in app or 'function notice(title, message, neutral = false)' not in app:
        raise ValueError('Expected V30 renderer')
    if NEW_SECTIONS not in app:
        if 'sections.supportNotice' in app: raise ValueError('Unexpected existing notice renderer')
        app=once(app,OLD_SECTIONS,NEW_SECTIONS,'support section renderer')
    if NEW_ORDER not in app: app=once(app,OLD_ORDER,NEW_ORDER,'support section order')
    new['assets/js/app.js']=app
    search=old['assets/js/search.js']
    if SEARCH_NEW not in search: search=once(search,SEARCH_ANCHOR,SEARCH_NEW,'support search index')
    new['assets/js/search.js']=search
    loader=cache(old['assets/js/content-loader.js'],'assets/js/app.js?v=','30')
    new['assets/js/content-loader.js']=cache(loader,'assets/js/search.js?v=','22')
    new['index.html']=cache(old['index.html'],'assets/js/content-loader.js?v=','30')
    # Verify existing record values and other settings were not altered.
    a=json.loads(old['content/support.json']); b=json.loads(new['content/support.json'])
    for k,v in a.items():
        if k!='sectionOrder' and b.get(k)!=v: raise ValueError('Existing support setting changed: '+k)
    with tempfile.TemporaryDirectory() as d:
        for p in ['assets/js/app.js','assets/js/search.js','assets/js/content-loader.js']:
            f=Path(d)/Path(p).name; f.write_text(new[p],encoding='utf-8'); subprocess.run(['node','--check',str(f)],check=True)
    return {p:v for p,v in new.items() if v!=old[p]}

def main():
    parser=argparse.ArgumentParser(); modes=parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--check',action='store_true'); modes.add_argument('--apply',action='store_true')
    args=parser.parse_args(); root=Path.cwd(); changes=plan(root)
    print('V31 files to update: '+(', '.join(changes) or 'already applied'))
    print('Existing partner contacts and settings preserved. New notice starts disabled. No CSS or other CMS content changes.')
    if not args.apply: print('Preview only; no files written.'); return
    for p,v in changes.items():
        target=root/p; tmp=target.with_name(target.name+'.v31tmp'); tmp.write_text(v,encoding='utf-8'); tmp.replace(target)
    print('V31 applied locally. Validate and test before committing.')

if __name__=='__main__':
    try: main()
    except Exception as exc: print('Update stopped: '+str(exc),file=sys.stderr); sys.exit(1)
