#!/usr/bin/env python3
"""Optional per-entry support notice, for V28 (no V29 layout changes)."""
import argparse
from pathlib import Path
import re
import subprocess
import tempfile
import sys

FIELD = '''    - name: asNotice
      label: Display as an operational reminder
      type: boolean
      default: false
      description: Turn on to use the reminder styling for this entry only. If guidance is blank, the name becomes the notice text. Telephone numbers are retained.
'''
CARD = '''    data.support.forEach(item => {
      const card = n("section", "support-card");'''
NEW_CARD = '''    data.support.forEach(item => {
      // Optional support notice; ordinary contact cards are unchanged.
      if (item.asNotice === true) {
        const hasGuidance = Boolean(cleanText(item.description));
        const box = notice(hasGuidance ? item.name : "", hasGuidance ? item.description : item.name);
        box.style.gridColumn = "1 / -1";
        const copy = box.lastElementChild;
        if (!hasGuidance) copy.querySelector("h3")?.remove();
        if (cleanText(item.phone)) {
          copy.append(append(n("div", "support-actions"), n("span", "support-phone", item.phone)));
        }
        grid.append(box);
        return;
      }
      const card = n("section", "support-card");'''


def once(text, old, new, label):
    if text.count(old) != 1:
        raise ValueError('Expected exactly one '+label+'; no files written.')
    return text.replace(old, new, 1)


def schema(text):
    start = re.search(r'^- name: support\s*\n(?=  label:)', text, re.M)
    if not start: raise ValueError('Support CMS section not found')
    end = re.search(r'^- name: ', text[start.end():], re.M)
    finish = start.end()+end.start() if end else len(text)
    part = text[start.start():finish]
    if 'path: content/support.json' not in part: raise ValueError('Unexpected support path')
    if '    - name: asNotice\n' in part:
        if FIELD not in part: raise ValueError('Existing notice field differs; inspect manually')
        return text
    part = once(part, '    - name: name\n      label: Partner/team name\n', FIELD+'    - name: name\n      label: Partner/team name or notice text\n', 'support name field')
    part = once(part, '      label: When colleagues should contact this team\n', '      label: Contact guidance / notice details (optional)\n', 'support description label')
    return text[:start.start()]+part+text[finish:]


def plan(root):
    paths = ['.pages.yml','assets/js/app.js','assets/js/content-loader.js','index.html']
    old = {p:(root/p).read_text(encoding='utf-8') for p in paths}
    if 'v29-layout.css' in old['index.html']:
        raise ValueError('V29 layout is installed. Remove only that layout separately before applying this V28-based update.')
    new = dict(old)
    new['.pages.yml'] = schema(old['.pages.yml'])
    app = old['assets/js/app.js']
    if NEW_CARD not in app:
        if 'item.asNotice' in app: raise ValueError('Unexpected existing notice implementation')
        if 'function notice(title, message, neutral = false)' not in app or 'const cleanText =' not in app:
            raise ValueError('Expected existing reminder renderer and text helper')
        app = once(app, CARD, NEW_CARD, 'support card renderer')
    new['assets/js/app.js'] = app
    for p, token in [('assets/js/content-loader.js','assets/js/app.js?v='),('index.html','assets/js/content-loader.js?v=')]:
        if old[p].count(token+'30') == 1: continue
        new[p] = once(old[p], token+'28', token+'30', 'V28 cache version in '+p)
    with tempfile.TemporaryDirectory() as d:
        for p in ('assets/js/app.js','assets/js/content-loader.js'):
            tmp = Path(d)/Path(p).name
            tmp.write_text(new[p], encoding='utf-8')
            subprocess.run(['node','--check',str(tmp)],check=True)
    return {p:v for p,v in new.items() if v != old[p]}


def main():
    parser = argparse.ArgumentParser(); modes=parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--check',action='store_true');modes.add_argument('--apply',action='store_true')
    args=parser.parse_args(); root=Path.cwd(); changes=plan(root)
    print('Support notice update: '+(', '.join(changes) or 'already applied'))
    print('Content JSON, CSS, guide settings, IDs and workflows are not modified.')
    if not args.apply:
        print('Preview only; no files written.'); return
    for p,value in changes.items():
        target=root/p; tmp=target.with_name(target.name+'.v30tmp')
        tmp.write_text(value,encoding='utf-8'); tmp.replace(target)
    print('Applied locally. Test and commit to Sandbox only.')

if __name__=='__main__':
    try: main()
    except Exception as exc:
        print('Update stopped: '+str(exc),file=sys.stderr);sys.exit(1)
