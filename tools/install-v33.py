#!/usr/bin/env python3
"""V33: formatting-only update to the installed V32 Help Centre."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

CSS = 'assets/css/v33-guidance-formatting.css'
MARK = '// V33: preserve CMS guidance structure as safe plain text.'
FILES = ('assets/js/app.js', 'assets/js/content-loader.js', 'index.html')

HELPERS = r'''  // V33: preserve CMS guidance structure as safe plain text.
  function guidanceBlocks(value) {
    if (typeof value !== "string" || !value.trim()) return [];
    const blocks = [];
    let gap = false;
    for (const line of value.replace(/\r\n?/g, "\n").split("\n")) {
      if (!line.trim()) {
        if (blocks.length) gap = true;
        continue;
      }
      // Recognise ordinary typed bullets; do not interpret HTML or Markdown.
      const bullet = line.match(/^\s*[-*•]\s+(\S.*)$/);
      const previous = blocks[blocks.length - 1];
      if (bullet) {
        if (previous && previous.kind === "list") {
          previous.items.push({ text: bullet[1], gap });
        } else {
          blocks.push({ kind: "list", items: [{ text: bullet[1], gap: false }], gap });
        }
      } else if (previous && previous.kind === "paragraph" && !gap) {
        previous.lines.push(line);
      } else {
        blocks.push({ kind: "paragraph", lines: [line], gap });
      }
      gap = false;
    }
    return blocks;
  }
  function appendFormattedGuidance(parent, value, bullets = []) {
    for (const block of guidanceBlocks(value)) {
      const spacing = block.gap ? " editorial-gap" : "";
      if (block.kind === "paragraph") {
        parent.append(n("p", "editorial-paragraph" + spacing, block.lines.join("\n")));
      } else {
        const list = n("ul", "editorial-bullets" + spacing);
        block.items.forEach(item => list.append(n("li", item.gap ? "editorial-gap" : "", item.text)));
        parent.append(list);
      }
    }
    // Existing CMS bullet fields remain separate, in their original order.
    appendNoticePoints(parent, bullets);
    return parent;
  }
  function formattedGuidance(className, value, bullets = []) {
    const copy = appendFormattedGuidance(n("div", className + " editorial-guidance"), value, bullets);
    return copy;
  }
'''
OLD_CONTACT = '''      const actions = card.querySelector(".support-actions");
      if (noticePoints(item.bullets).length) {
        const holder = n("div", "support-bullet-holder");
        appendNoticePoints(holder, item.bullets);
        card.insertBefore(holder, actions);
      }
'''

def once(s, a, b, label):
    if s.count(a) != 1:
        raise ValueError(f'Expected one {label}; found {s.count(a)}. No project files changed.')
    return s.replace(a, b, 1)


def renderer(s):
    if '// V32: optional editorial bullet lists.' not in s or 'sections.supportNotice = box;' not in s:
        raise ValueError('Expected the V32 optional notice bullets update.')
    s = once(s, '  function notice(title, message, neutral = false, bullets = []) {',
             HELPERS + '  function notice(title, message, neutral = false, bullets = []) {', 'V32 notice function')
    s = once(s, '    if (cleanText(message)) copy.append(n("p", "", message));\n    appendNoticePoints(copy, bullets);',
             '    appendFormattedGuidance(copy, message, bullets);', 'V32 notice content')
    a = s.index('  function renderSupport() {')
    b = s.index('  function renderGuides() {', a)
    part = s[a:b]
    part = once(part, 'n("p", "support-description", item.description)',
                'formattedGuidance("support-description", item.description, item.bullets)', 'partner guidance')
    part = once(part, OLD_CONTACT, '', 'V32 standalone contact bullet holder')
    # Preserve the complete existing email text expression including any defaults.
    pattern = r'n\("p", "support-email-note", (.*)\)\);$'
    part, count = re.subn(pattern, lambda m: 'formattedGuidance("support-email-note", ' + m[1] + ', supportSettings.supportEmailBullets));', part, flags=re.M)
    if count != 1:
        raise ValueError('Expected one support email guidance expression.')
    part = once(part, '    appendNoticePoints(email, supportSettings.supportEmailBullets);\n', '', 'V32 standalone email bullets')
    return s[:a] + part + s[b:]


def plan(root):
    old = {p: (root/p).read_bytes().decode('utf-8') for p in FILES}
    if not (root/CSS).is_file() or not (root/CSS).read_text(encoding='utf-8').startswith('/* V33:'):
        raise ValueError('Copy the supplied V33 stylesheet first.')
    if not (root/'assets/css/v32-notice-bullets.css').is_file() or 'v32-notice-bullets.css?v=32' not in old['index.html']:
        raise ValueError('Expected installed V32 stylesheet.')
    if MARK in old[FILES[0]]:
        if ('formattedGuidance("support-description", item.description, item.bullets)' not in old[FILES[0]]
            or 'appendFormattedGuidance(copy, message, bullets);' not in old[FILES[0]]
            or 'formattedGuidance("support-email-note",' not in old[FILES[0]]
            or 'assets/js/app.js?v=33' not in old[FILES[1]]
            or 'assets/js/content-loader.js?v=33' not in old[FILES[2]]
            or CSS+'?v=33' not in old[FILES[2]]):
            raise ValueError('Partial V33 installation. Review Git diff before retrying.')
        return {}
    new = dict(old)
    # Preserve each file's original line ending convention.
    app = old[FILES[0]].replace('\r\n', '\n')
    new[FILES[0]] = renderer(app)
    if '\r\n' in old[FILES[0]]:
        new[FILES[0]] = new[FILES[0]].replace('\n', '\r\n')
    new[FILES[1]] = once(old[FILES[1]], 'assets/js/app.js?v=32', 'assets/js/app.js?v=33', 'V32 app cache version')
    index = once(old[FILES[2]], 'assets/js/content-loader.js?v=32', 'assets/js/content-loader.js?v=33', 'V32 loader cache version')
    newline = '\r\n' if '\r\n' in index else '\n'
    new[FILES[2]] = once(index, '</head>', '  <link rel="stylesheet" href="'+CSS+'?v=33">'+newline+'</head>', 'HTML head')
    with tempfile.TemporaryDirectory() as d:
        for p in FILES[:2]:
            f = Path(d)/Path(p).name
            f.write_bytes(new[p].encode('utf-8'))
            subprocess.run(['node','--check',str(f)],check=True)
    return {p:v for p,v in new.items() if old[p] != v}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--check',action='store_true')
    modes.add_argument('--apply',action='store_true')
    args = parser.parse_args()
    root = Path.cwd()
    changes = plan(root)
    print('V33 files to update: '+(', '.join(changes) or 'already applied'))
    print('No CMS schema, content JSON, search, video, media, IDs or workflow changes.')
    if not args.apply:
        print('Preview only; no existing files written.')
        return
    for p,v in changes.items():
        target = root/p
        with tempfile.NamedTemporaryFile(dir=target.parent,prefix='.v33-',delete=False) as tmp:
            tmp.write(v.encode('utf-8'))
            path = Path(tmp.name)
        try:
            os.chmod(path, target.stat().st_mode & 0o777)
            os.replace(path,target)
        finally:
            if path.exists(): path.unlink()
    print('V33 applied locally. Test before committing.')

if __name__ == '__main__':
    try: main()
    except Exception as exc:
        print('Update stopped: '+str(exc),file=sys.stderr)
        sys.exit(1)
