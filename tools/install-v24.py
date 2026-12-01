#!/usr/bin/env python3
"""Patch the current Sandbox checkout; never replace CMS content."""
import argparse
import re
import json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
g=p.add_mutually_exclusive_group(required=True)
g.add_argument('--check',action='store_true');g.add_argument('--apply',action='store_true')
a=p.parse_args()
files=['assets/js/app.js','assets/js/content-loader.js','index.html','.pages.yml','tools/check-content.cjs']
old={x:Path(x).read_text(encoding='utf-8') for x in files}; new=dict(old)
def replace(name,before,after):
    if after in new[name]: return
    if new[name].count(before)!=1: raise SystemExit('Unexpected anchor in '+name+'; nothing written.')
    new[name]=new[name].replace(before,after,1)
# Only the original full-guide page may use the numbered legacy deck. An empty
# CMS object must never cause a normal FAQ to skip its answer blocks.
replace('assets/js/app.js','    if (faq.slideDeck) {\n      app.append(renderFullSlideDeck(faq.slideDeck));', '''    // V24: Pages CMS may materialise an empty slideDeck object on every FAQ.
    // Only the original full picking guide uses numbered legacy slides.
    if (faq.id === "complete-picking-guide") {
      const deck = faq.slideDeck || {};
      const first = deck.first, last = deck.last;
      const valid = Number.isInteger(first) && Number.isInteger(last) &&
        first >= 1 && last >= first && last <= 42 &&
        (deck.skip === undefined || (Array.isArray(deck.skip) && deck.skip.every(Number.isInteger))) &&
        Array.from({length: last - first + 1}, (_, i) => first + i).some(i => !(deck.skip || []).includes(i));
      app.append(renderFullSlideDeck(valid ? deck : {first:1, last:42, skip:[2]}));''')
for name, target in [('assets/js/content-loader.js','assets/js/app.js'),('index.html','assets/js/content-loader.js')]:
    pat=re.escape(target)+r'\?v=[0-9]+'
    new[name],count=re.subn(pat,target+'?v=24',new[name]);
    if count!=1: raise SystemExit('Unexpected cache version anchor in '+name+'; nothing written.')
# Add a regression check without rejecting harmless empty objects on normal FAQs.
anchor='for(const f of faqs){'
replace('tools/check-content.cjs',anchor,anchor+'''
   // V24: only the full guide can use numbered legacy slides.
   if(f.id==='complete-picking-guide'){
    const d=f.slideDeck;
    if(!d || !Number.isInteger(d.first) || !Number.isInteger(d.last) || d.first<1 || d.last<d.first || d.last>42 || (d.skip!==undefined && (!Array.isArray(d.skip) || !d.skip.every(Number.isInteger))) || !Array.from({length:d.last-d.first+1},(_,i)=>d.first+i).some(i=>!(d.skip||[]).includes(i)))
     fail('Full picking guide has invalid slide numbering: '+f.id);
   }
''')
action='''  - name: restore-uat-history
    label: Restore earlier UAT save
    workflow: pages-cms-restore-history.yml
    ref: current
    cancelable: false
    confirm:
      title: Restore an earlier saved content version?
      message: Restores the entire selected CMS section in UAT only. Other editors' changes in that section may be undone. A backup branch is created first. Media files and code are not restored.
      button: Restore earlier save
    fields:
      - name: section
        label: Content section to restore
        type: select
        required: true
        options:
          - { label: Help centre articles (all FAQs), value: faqs }
          - { label: Guided videos, value: guides }
          - { label: Support contacts and Rynly email, value: support }
          - { label: Homepage and search settings, value: site }
          - { label: FAQ section headings and order, value: sections }
      - name: revision
        label: Earlier GitHub commit ID (optional - blank undoes the latest change to this section)
        type: text
      - name: confirm_history
        label: I understand this restores the whole selected section and may undo other editors' changes.
        type: checkbox
        required: true
        default: false
'''
if '  - name: restore-uat-history\n' not in new['.pages.yml']:
    if len(re.findall(r'^actions:\s*$',new['.pages.yml'],re.M))!=1: raise SystemExit('Expected one root actions section; nothing written.')
    new['.pages.yml']=re.sub(r'^(actions:[ \t]*\n)',lambda m:m[0]+action,new['.pages.yml'],count=1,flags=re.M)
# Do not alter any FAQ record. Report present image paths for manual review.
for x in files:
    if old[x]!=new[x]: print('UPDATE',x)
if a.apply:
    for x in files:
        if old[x]!=new[x]: Path(x).write_text(new[x],encoding='utf-8')
    print('Applied V24. Content JSON and media files unchanged.')
else: print('Preview only. No files written.')
