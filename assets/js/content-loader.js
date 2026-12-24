/* Rynly Help Centre — Pages CMS JSON loader.
 * All editable content lives in /content/*.json. No external API or build step.
 * Stable paths work on localhost and project-scoped GitHub Pages URLs.
 */
(async function () {
  'use strict';
  const routes = ['site', 'support', 'guides', 'faqs', 'sections'];
  const prefix = 'content/';
  // Optional WebP sidecars are looked up by original path; original images stay available for zoom.
  const loading = document.getElementById('app');
  const safeId = value => typeof value === 'string' && /^[a-z0-9-]+$/.test(value);

  // Pages CMS writes public media paths with a leading / and the repo base.
  // The app needs repository-relative paths, both locally and on Pages.
  function assetPath(raw) {
    if (typeof raw !== 'string') return raw;
    const value = raw.trim();
    if (!value || /^https?:\/\//i.test(value)) return value;
    const unprefixed = value.replace(/^\/+/, '').replace(/^Rynly-Picking-App-HelpCentre(?:-Sandbox|-CMS)?\//i,'');
    if (/^(?:assets\/(?:images|pdf|videos|uploads)\/|images\/(?:FAQ|Picking)\/)/.test(unprefixed)
        && !unprefixed.split('/').includes('..') && !/[?#]/.test(unprefixed)) {
      return unprefixed;
    }
    return value;
  }
  function normaliseFaq(faq) {
    faq.blocks = Array.isArray(faq.blocks) ? faq.blocks : [];
    faq.blocks.forEach(block => {
      // V26 unified FAQ media: normalise both image and PDF paths.
      if (block?.type === 'image') {
        block.src = assetPath(block.src);
        block.pdfSrc = assetPath(block.pdfSrc);
      }
    });
    if (faq.slide) faq.slide.src = assetPath(faq.slide.src);
    return faq;
  }
  // Editors can paste a full video URL instead of extracting an ID by hand.
  // Only trusted YouTube/Vimeo hosts are accepted; arbitrary URLs never embed.
  function videoIdFromUrl(video) {
    if (!video || typeof video.id !== 'string' || !/^https:\/\//i.test(video.id.trim())) return;
    try {
      const u = new URL(video.id.trim());
      const host = u.hostname.toLowerCase();
      if (video.type === 'youtube' && ['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com','youtu.be','www.youtu.be'].includes(host)) {
        const parts=u.pathname.split('/').filter(Boolean);
        const id=host.endsWith('youtu.be') ? parts[0] :
          (u.searchParams.get('v') || (['shorts','embed','live'].includes(parts[0]) ? parts[1] : ''));
        if (/^[A-Za-z0-9_-]{11}$/.test(id||'')) video.id=id;
      } else if(video.type === 'vimeo' && ['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)) {
        const parts=u.pathname.split('/').filter(Boolean);
        const id=parts.find(p=>/^\d{6,15}$/.test(p));
        const possibleHash=u.searchParams.get('h') || parts.find(p=>/^[0-9a-f]{8,40}$/i.test(p));
        if (id) {video.id=id;if(possibleHash) video.hash=possibleHash;}
      }
    } catch (_) { /* An invalid link simply does not create an embed. */ }
  }
  function normaliseVideo(guide) {
    if (guide.video) {
      videoIdFromUrl(guide.video);
      guide.video.src = assetPath(guide.video.src);
      guide.video.poster = assetPath(guide.video.poster);
    }
    if (guide.pdf) guide.pdf.src = assetPath(guide.pdf.src);
    if (guide.slide) guide.slide.src = assetPath(guide.slide.src);
    return guide;
  }
  const fail = message => {
    console.error('Rynly Help Centre: content failed to load', message);
    if (!loading) return;
    const box = document.createElement('div');
    box.className='content-load-error';
    const heading=document.createElement('h1');
    heading.textContent='Help Centre unavailable';
    const description=document.createElement('p');
    description.textContent='The site could not load its content. Check your connection or refresh the page. If you are opening this site locally, use the local web server rather than opening index.html as a file.';
    const button=document.createElement('button');
    button.type='button';button.textContent='Try again';button.addEventListener('click',()=>location.reload());
    box.append(heading,description,button);loading.replaceChildren(box);
  };
  function loadScript(source) {
    return new Promise((resolve,reject) => {
      const script=document.createElement('script');
      script.src=source;
      script.onload=resolve;
      script.onerror=()=>reject(new Error('Unable to load '+source));
      document.head.append(script);
    });
  }
  try {
    const variantsPromise = fetch('assets/image-variants.json', {cache:'force-cache',credentials:'same-origin'})
      .then(response => response.ok ? response.json() : {}).catch(() => ({}));
    const entries = await Promise.all(routes.map(async name => {
      const response = await fetch(prefix + name + '.json', {cache:'no-cache',credentials:'same-origin'});
      if (!response.ok) throw new Error(name+'.json returned '+response.status);
      return [name, await response.json()];
    }));
    const content=Object.fromEntries(entries);
    const variants = await variantsPromise;
    window.RYNLY_IMAGE_VARIANTS = variants && typeof variants === 'object' && !Array.isArray(variants) ? variants : {};
    // The CMS editor stores repeatable records in {items:[...]}, allowing
    // descriptive collapsed headings. Old array files remain readable during rollout.
    function records(value, name) {
      if (Array.isArray(value)) return value;
      if (value && typeof value === 'object' && Array.isArray(value.items)) return value.items;
      throw new Error('Invalid CMS list: ' + name);
    }
    const supportSettings = content.support && !Array.isArray(content.support) ? content.support : {};
    // V27: one grouped FAQ file in CMS; flatten in memory to preserve all existing routes.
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
    for (const name of ['faqs','guides','support','sections']) content[name] = records(content[name],name);
    // V20: Old human-readable IDs are preserved; new CMS records have a locked UUID.
    function resolveLockedId(entry) {
      if (entry && typeof entry === 'object' && !entry.id && typeof entry.autoId === 'string') entry.id = entry.autoId;
    }
    for (const name of ['faqs','guides','support']) content[name].forEach(resolveLockedId);
    content.guides.forEach(guide => {
      if (Array.isArray(guide.videos)) guide.videos.forEach(resolveLockedId);
    });
    if (typeof content.site !== 'object' || content.site === null || Array.isArray(content.site)) {
      throw new Error('Invalid CMS site settings');
    }
    const unique=new Set();
    function verify(items,name) {
      for (const entry of items) {
        if (!safeId(entry?.id) || unique.has(name+'/'+entry.id))
          throw new Error('Invalid or duplicate '+name+' ID: '+entry?.id);
        unique.add(name+'/'+entry.id);
      }
    }
    verify(content.faqs,'faq');verify(content.guides,'guide');
    // Hiding an FAQ section hides its questions unless another visible
    // section also contains them. Standalone/ungrouped FAQs remain listed.
    const sections=content.sections.filter(s=>s.published!==false);
    const visibleSectionIds=new Set(sections.flatMap(s=>Array.isArray(s.ids)?s.ids:[]));
    const hiddenSectionIds=new Set(content.sections.filter(s=>s.published===false)
      .flatMap(s=>Array.isArray(s.ids)?s.ids:[])
      .filter(id=>!visibleSectionIds.has(id)));
    const faqs=content.faqs.filter(f=>f.published!==false&&!hiddenSectionIds.has(f.id)).map(normaliseFaq);
    // V25: only show guides that have a configured video supported by videoMedia().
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
        if (g.guideKind === 'group' || (Array.isArray(g.videos) && g.videos.length > 0)) {
          g.videos = (Array.isArray(g.videos) ? g.videos : []).filter(v => v.published !== false)
            .map(normaliseVideo).filter(hasConfiguredVideo);
          verify(g.videos, 'video');
          if (g.videos.length > 0) guides.push(g);
        } else {
          // In-memory only: downstream rendering/search treat any array as a group.
          delete g.videos;
          if (hasConfiguredVideo(g)) guides.push(g);
        }
      }
    }
    window.RYNLY_CONTENT = {site:content.site,faqs,guides,supportSettings,
      support:content.support.filter(s=>s.published!==false)};
    window.RYNLY_CONFIG = Object.freeze({
      siteName:content.site.siteName || 'Rynly Picking App Help Centre',
      supportEmail:supportSettings.supportEmail || content.site.supportEmail || 'support@rynly.com',
      searchEnabled:true
    });
    window.RYNLY_FAQ_SECTIONS = sections;
    // V37: translate the filtered in-memory view only.
    if (window.RynlyLocale) {
      await window.RynlyLocale.init();
      window.RynlyLocale.apply();
    }
    // Source files use a predictable version; the individual content JSON files
    // revalidate on each load, so an editor doesn't have to change version numbers.
    await loadScript('assets/js/app.js?v=36');
    await loadScript('assets/js/search.js?v=37');
  } catch(error) {
    fail(error);
  }
})();
