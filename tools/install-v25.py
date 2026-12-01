#!/usr/bin/env python3
"""Patch the existing loader, preserving CMS data and all other updates."""
import argparse
from pathlib import Path
import re
import sys

OLD = '''    const guidesAllowed = content.site.home?.showGuides !== false;
    const guides=(guidesAllowed ? content.guides : []).filter(g=>g.published!==false).map(g=> {
      if (Array.isArray(g.videos)) {
        g.videos=g.videos.filter(v=>v.published!==false);
        verify(g.videos,'video');
      }
      return normaliseVideo(g);
    }).filter(g=>!Array.isArray(g.videos)||g.videos.length>0);
    guides.forEach(g=>g.videos?.forEach(normaliseVideo));'''
NEW = r'''    // V25: only show guides that have a configured video supported by videoMedia().
    // The CMS can save an empty videos array for a standalone guide.
    function hasConfiguredVideo(guide) {
      const media = guide.video || {};
      if (media.type === 'youtube') return /^[A-Za-z0-9_-]{11}$/.test(media.id || '');
      if (media.type === 'vimeo') return /^\d{6,15}$/.test(media.id || '');
      if (media.type === 'local') {
        const src = media.src;
        return typeof src === 'string' && !src.includes('..') &&
          /^assets\/(?:videos|images\/posters|uploads)\/[a-zA-Z0-9_./-]+\.(?:mp4|webm)$/i.test(src);
      }
      return false;
    }
    const guidesAllowed = content.site.home?.showGuides !== false;
    const guides = [];
    if (guidesAllowed) {
      for (const g of content.guides) {
        if (g.published === false) continue;
        normaliseVideo(g);
        // Determine group status BEFORE filtering children. Never fall back to
        // a stale parent video when every child of a real group is hidden.
        if (Array.isArray(g.videos) && g.videos.length > 0) {
          g.videos = g.videos.filter(v => v.published !== false)
            .map(normaliseVideo).filter(hasConfiguredVideo);
          verify(g.videos, 'video');
          if (g.videos.length > 0) guides.push(g);
        } else {
          // In-memory only: downstream rendering/search treat any array as a group.
          delete g.videos;
          if (hasConfiguredVideo(g)) guides.push(g);
        }
      }
    }'''

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    root = Path.cwd()
    loader = root / 'assets/js/content-loader.js'
    index = root / 'index.html'
    before = loader.read_text(encoding='utf-8')
    html = index.read_text(encoding='utf-8')
    if before.count(OLD) == 1 and NEW not in before:
        after = before.replace(OLD, NEW, 1)
    elif before.count(NEW) == 1 and OLD not in before:
        after = before
    else:
        raise ValueError('Unexpected guide filtering code. No files changed; review the latest loader first.')
    pattern = r'(?<=src="assets/js/content-loader\.js\?v=)\d+(?=")'
    matches = list(re.finditer(pattern, html))
    if len(matches) != 1:
        raise ValueError('Expected exactly one versioned loader in index.html. No files changed.')
    version = int(matches[0].group())
    if version > 25:
        raise ValueError('A newer loader version is installed. No files changed.')
    new_html = re.sub(pattern, '25', html)
    updates = [(p, old, new) for p,old,new in [(loader,before,after),(index,html,new_html)] if old != new]
    if not updates:
        print('V25 is already installed. No changes needed.')
        return
    for p, _, new in updates:
        print(('UPDATE' if args.apply else 'WOULD UPDATE') + ' ' + str(p.relative_to(root)))
        if args.apply:
            p.write_text(new, encoding='utf-8')
    print('CMS JSON, images, IDs, app.js, search.js and publishing workflows left untouched.')

if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError) as err:
        print('V25: ' + str(err), file=sys.stderr)
        sys.exit(1)
