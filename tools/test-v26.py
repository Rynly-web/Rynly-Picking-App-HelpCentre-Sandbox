#!/usr/bin/env python3
"""Read-only V26 regression checks, stdlib only."""
import importlib.util, json, re
from pathlib import Path
import sys
sys.dont_write_bytecode = True
root=Path.cwd()
spec=importlib.util.spec_from_file_location('v26',Path(__file__).with_name('install-v26.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
fixture={'items':[
 {'id':'a','blocks':[{'type':'paragraph','text':'Keep me'}],'slide':{'src':'assets/uploads/a.pdf','textAbove':'before','textBelow':'after','bullets':['one']}},
 {'id':'b','blocks':[{'type':'image','src':'images/FAQ/FAQ1.png'}],'slide':{'src':'assets/uploads/extra.png','alt':'description'}},
 {'id':'c','blocks':[],'slide':{'faqId':'b','textBelow':'reuse'}},
 {'id':'complete-picking-guide','blocks':[],'slideDeck':{'first':1,'last':42,'skip':[2]},'slide':{'src':''}},
 {'id':'d','blocks':[],'slide':{'bullets':[]}}]}
raw, ids=m.migrate_faqs(json.dumps(fixture)); result=json.loads(raw)
assert ids==['a','b','c']
assert result['items'][0]['blocks'][0]==fixture['items'][0]['blocks'][0]
assert result['items'][0]['blocks'][-1]=={'type':'image','pdfSrc':'assets/uploads/a.pdf','textAbove':'before','textBelow':'after','bullets':['one']}
assert result['items'][1]['blocks'][-1]['src']=='assets/uploads/extra.png'
assert result['items'][2]['blocks'][-1]['faqId']=='b'
assert result['items'][3:]==fixture['items'][3:]
assert m.migrate_faqs(raw)==(raw,[])
css=(root/'assets/css/v26-brand.css').read_text(); schema=(root/'.pages.yml').read_text()
assert 'assets/css/v26-brand.css?v=26' in (root/'index.html').read_text()
assert all(f'[data-icon-colour="{key}"]' in css for key,_ in m.COLORS if key)
assert len(re.findall(r'^\s*- name: (?:iconColour|contactIconColour|guidesIconColour|faqIconColour)$',schema,re.M))==(7 if 'blockKey: guideKind' in schema else 6)
for name in ('publish-production','restore-uat','restore-uat-history'):
 assert f'- name: {name}\n' in schema
assert 'hidden: true' in schema[schema.index('label: Legacy supporting material (retained for older saves)'):].split('fields:',1)[0]
print('V26 regression checks passed: legacy media migration, no duplicate migration, full guide preserved, brand palette and existing CMS actions.')
