#!/usr/bin/env python3
"""V32: additive optional bullets for V31 notice and support fields. Python + Node only."""
import argparse
import re
import subprocess
import sys
import tempfile
from pathlib import Path

CSS = 'assets/css/v32-notice-bullets.css'
FILES = ['.pages.yml', 'assets/js/app.js', 'assets/js/search.js', 'assets/js/content-loader.js', 'index.html']
MARK = '// V32: optional editorial bullet lists.'


def once(s, a, b, label):
    if s.count(a) != 1:
        raise ValueError(f'Expected exactly one {label}; found {s.count(a)}. No files written.')
    return s.replace(a, b, 1)


def sub(s, pattern, replacement, label):
    out, count = re.subn(pattern, replacement, s, flags=re.M)
    if count != 1:
        raise ValueError(f'Expected exactly one {label}; found {count}. No files written.')
    return out


def scope(s, start, end):
    a = s.index(start)
    b = s.index(end, a + len(start))
    return s[:a], s[a:b], s[b:]


def add_field(s, anchor, key):
    # Follow the existing plain-text field, preserving its description and all
    # neighbouring fields. The enclosing scope identifies the correct text field.
    # A simpler boundary based on indentation also handles nested block siblings.
    m = re.search(rf'^( +)- name: {re.escape(anchor)}\n', s, re.M)
    if not m or len(re.findall(rf'^ +-(?: )name: {re.escape(anchor)}$', s, re.M)) != 1:
        raise ValueError('Unexpected schema field: ' + anchor)
    indent = m[1]
    if re.search(rf'^{indent}- name: {re.escape(key)}$', s, re.M):
        raise ValueError('Bullet field already exists in schema: ' + key)
    tail = s[m.end():]
    # Properties and wrapped text have greater indentation than the field.
    length = 0
    for line in tail.splitlines(keepends=True):
        if not line.strip() or len(line) - len(line.lstrip(' ')) <= len(indent):
            break
        length += len(line)
    field = tail[:length]
    if not re.search(r'^ +type: text\s*$', field, re.M):
        raise ValueError('Expected text field: ' + anchor)
    new = (f'{indent}- name: {key}\n'
           f'{indent}  label: Bullet points (optional)\n'
           f'{indent}  type: string\n'
           f'{indent}  list: true\n'
           f'{indent}  description: Add one bullet per entry. Leave empty to show no list.\n')
    at = m.end() + length
    return s[:at] + new + s[at:]


def schema(s):
    pre, part, post = scope(s, '- name: support\n', '- name: site\n')
    if 'path: content/support.json' not in part or '  - name: supportNotice\n' not in part or '    - name: asNotice\n' not in part:
        raise ValueError('Expected V31 Support editor (including V30 per-contact notices).')
    a, notice, b = scope(part, '  - name: supportNotice\n', '  - name: items\n')
    notice = add_field(notice, 'text', 'bullets')
    part = a + notice + b
    a, contacts, b = scope(part, '  - name: items\n', '  - name: supportEmail\n')
    part = a + add_field(contacts, 'description', 'bullets') + b
    part = add_field(part, 'supportEmailNote', 'supportEmailBullets')
    part = add_field(part, 'operationalReminderText', 'operationalReminderBullets')
    s = pre + part + post
    pre, faq, post = scope(s, '- name: faqs\n', '- name: support\n')
    # The grouped V27 schema uses a shared article-fields YAML anchor. Edit
    # the Important note definition once; both grouped and ungrouped inherit it.
    m = re.search(r'^( +)- name: notice\n', faq, re.M)
    if not m or len(re.findall(r'^ +- name: notice$', faq, re.M)) != 1:
        raise ValueError('Expected one shared FAQ Important note block.')
    a, block, b = scope(faq, m[0], m[1] + '- name: image\n')
    block = add_field(block, 'text', 'bullets')
    return pre + a + block + b + post


OLD_HELPER = '''  function notice(title, message, neutral = false) {
    const box = n("aside", "notice" + (neutral ? " neutral" : ""));
    append(box, svg(neutral ? "help" : "alert"), append(n("div"), n("h3", "", title), n("p", "", message)));
    return box;
  }'''
NEW_HELPER = '''  // V32: optional editorial bullet lists.
  function noticePoints(values) {
    return Array.isArray(values) ? values.map(value => typeof value === "string" ? value.trim() : "").filter(Boolean) : [];
  }
  function appendNoticePoints(parent, values) {
    const points = noticePoints(values);
    if (!points.length) return;
    const list = n("ul", "editorial-bullets");
    points.forEach(point => list.append(n("li", "", point)));
    parent.append(list);
  }
  function notice(title, message, neutral = false, bullets = []) {
    const box = n("aside", "notice" + (neutral ? " neutral" : ""));
    const copy = n("div");
    if (cleanText(title)) copy.append(n("h3", "", title));
    if (cleanText(message)) copy.append(n("p", "", message));
    appendNoticePoints(copy, bullets);
    append(box, svg(neutral ? "help" : "alert"), copy);
    return box;
  }'''


def renderer(s):
    if 'sections.supportNotice = box;' not in s or 'item.asNotice === true' not in s or 'const cleanText =' not in s:
        raise ValueError('Expected V31 support and FAQ renderer.')
    s = once(s, OLD_HELPER, NEW_HELPER, 'shared notice renderer')
    a, part, b = scope(s, '  function renderSupport() {', '  function renderGuides() {')
    part = once(part, 'notice(hasGuidance ? item.name : "", hasGuidance ? item.description : item.name)',
                'notice(hasGuidance ? item.name : "", hasGuidance ? item.description : item.name, false, item.bullets)', 'per-contact notice')
    # Put optional contact bullets between guidance and phone, not inside the phone row.
    part = once(part, '      grid.append(card);', '''      const actions = card.querySelector(".support-actions");
      if (noticePoints(item.bullets).length) {
        const holder = n("div", "support-bullet-holder");
        appendNoticePoints(holder, item.bullets);
        card.insertBefore(holder, actions);
      }
      grid.append(card);''', 'ordinary support contact')
    part = sub(part, r'^(    const reminder = notice\(.*)\);$', r'\1, false, supportSettings.operationalReminderBullets);', 'operational reminder')
    # Preserve historical text fallback unless a list has been provided. With
    # bullets, explicitly empty text may be omitted without reintroducing defaults.
    part = once(part, 'supportSettings.operationalReminderText || site.operationalReminderText || "For extra drivers or taking a store offline, use the dedicated marketplace support contacts and approved procedures; Rynly support cannot take the store offline."',
                '(noticePoints(supportSettings.operationalReminderBullets).length ? cleanText(supportSettings.operationalReminderText ?? site.operationalReminderText) : (supportSettings.operationalReminderText || site.operationalReminderText || "For extra drivers or taking a store offline, use the dedicated marketplace support contacts and approved procedures; Rynly support cannot take the store offline."))', 'operational reminder fallback')
    part = once(part, '      if (title || text) {', '      const bullets = noticePoints(customNotice.bullets);\n      if (title || text || bullets.length) {', 'independent notice visibility')
    part = once(part, 'const box = notice(title, text);', 'const box = notice(title, text, false, bullets);', 'independent notice render')
    part = once(part, '    const sections = {contacts: grid, email, reminder};', '    appendNoticePoints(email, supportSettings.supportEmailBullets);\n    const sections = {contacts: grid, email, reminder};', 'email guidance')
    s = a + part + b
    s = once(s, 'case "notice": return notice(block.title,block.text);', 'case "notice": return notice(block.title, block.text, false, block.bullets);', 'FAQ Important note')
    return s


def search(s):
    if "'textAbove','textBelow','bullets'" not in s:
        raise ValueError('Expected existing FAQ bullet indexing.')
    s = once(s, "item.name, item.description || '', item.phone || ''", "item.name, item.description || '', item.phone || '', ...flatten(item.bullets)", 'contact search')
    s = once(s, "    data.supportSettings?.operationalReminderText || '',", "    data.supportSettings?.operationalReminderText || '',\n    ...flatten(data.supportSettings?.operationalReminderBullets),\n    ...flatten(data.supportSettings?.supportEmailBullets),", 'reminder search')
    s = once(s, "data.supportSettings.supportNotice.text || '']", "data.supportSettings.supportNotice.text || '', ...flatten(data.supportSettings.supportNotice.bullets)]", 'visible support notice search')
    return s


def cache(s, name):
    return once(s, name+'?v=31', name+'?v=32', 'V31 cache version for '+name)


def plan(root):
    old = {p: (root/p).read_text(encoding='utf-8') for p in FILES}
    css = root/CSS
    if not css.is_file():
        raise ValueError('Copy the V32 stylesheet from the ZIP first.')
    if MARK in old['assets/js/app.js']:
        if not all(x in old['.pages.yml'] for x in ('name: operationalReminderBullets','name: supportEmailBullets')) or 'supportNotice.bullets' not in old['assets/js/search.js'] or CSS+'?v=32' not in old['index.html'] or 'app.js?v=32' not in old['assets/js/content-loader.js'] or 'search.js?v=32' not in old['assets/js/content-loader.js'] or 'content-loader.js?v=32' not in old['index.html']:
            raise ValueError('Partial V32 install detected; inspect Git diff.')
        return {}
    new = dict(old)
    new['.pages.yml'] = schema(old['.pages.yml'])
    new['assets/js/app.js'] = renderer(old['assets/js/app.js'])
    new['assets/js/search.js'] = search(old['assets/js/search.js'])
    new['assets/js/content-loader.js'] = cache(cache(old['assets/js/content-loader.js'], 'assets/js/app.js'), 'assets/js/search.js')
    new['index.html'] = once(cache(old['index.html'], 'assets/js/content-loader.js'), '</head>', '  <link rel="stylesheet" href="'+CSS+'?v=32">\n</head>', 'HTML head')
    with tempfile.TemporaryDirectory() as d:
        for p in ('assets/js/app.js','assets/js/search.js','assets/js/content-loader.js'):
            f = Path(d)/Path(p).name
            f.write_text(new[p],encoding='utf-8')
            subprocess.run(['node','--check',str(f)],check=True)
    return {p:v for p,v in new.items() if v != old[p]}


def main():
    parser = argparse.ArgumentParser()
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--check',action='store_true')
    modes.add_argument('--apply',action='store_true')
    args = parser.parse_args()
    root = Path.cwd()
    changes = plan(root)
    print('V32 files to update: '+(', '.join(changes) or 'already applied'))
    print('No existing content JSON, video settings, IDs, release workflows or media changed.')
    if not args.apply:
        print('Preview only; no existing files written.')
        return
    for p,v in changes.items():
        target = root/p
        temp = target.with_name(target.name+'.v32tmp')
        temp.write_text(v,encoding='utf-8')
        temp.replace(target)
    print('V32 applied locally. Validate and test before committing.')


if __name__ == '__main__':
    try: main()
    except Exception as exc:
        print('Update stopped: '+str(exc),file=sys.stderr)
        sys.exit(1)
