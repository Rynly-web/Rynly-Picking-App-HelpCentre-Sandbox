/* Rynly Help Centre search — zero dependencies and no external requests.
 * Indexes authored page text from content.js (including FAQs, nested videos,
 * topic descriptions, support contacts and notices). It does not OCR images or
 * extract text from externally hosted videos or embedded PDF files.
 * Search remains available on every route; at most three unique pages display.
 */
(function () {
  'use strict';
  const data = window.RYNLY_CONTENT;
  const searchForm = document.getElementById('help-search');
  const input = document.getElementById('site-search');
  const clearButton = document.getElementById('search-clear');
  const resultsEl = document.getElementById('search-results');
  const status = document.getElementById('search-status');
  const container = document.querySelector('.search-region');
  if (!data || !searchForm || !input || !resultsEl || !status || !container) return;

  // Search stays entirely on-device. No external index or API calls.
  // Titles > editorial keywords > descriptions > long article body.
  const extra = window.RYNLY_SEARCH_KEYWORDS || {};
  const site = data.site || {};
  const phrases = value => Array.isArray(value) ? value.filter(x=>typeof x==='string') : [];
  // V37 bilingual search: keep English tokenisation unchanged; support non-Latin scripts.
  const locale = window.RynlyLocale;
  const isLocalised = locale && locale.language !== 'en';
  const normalise = value => String(value ?? '').toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(isLocalised ? /[^\p{L}\p{M}\p{N}]+/gu : /[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  const stopWords = new Set([
    'a','an','and','are','as','at','be','by','can','could','do','does',
    'for','from','how','i','in','into','is','it','me','my','of','on','or',
    'our','please','should','the','this','to','us','was','what','when',
    'where','which','who','why','will','with','would','you','your',
    'show','see','find','tell','about'
  ]);
  const variants = {
    picks:'pick', picked:'pick', picking:'pick', picker:'pick', pickers:'pick',
    packing:'pack', packed:'pack', packaging:'pack', packages:'pack',
    scans:'scan', scanned:'scan', scanners:'scan', scanning:'scan',
    substitutes:'substitution', substitute:'substitution', substituted:'substitution',
    substitutions:'substitution', subs:'substitution', subbed:'substitution',
    bags:'bag', bagging:'bag', orders:'order', ordering:'order',
    cancelling:'cancel', canceling:'cancel', cancelled:'cancel', canceled:'cancel',
    cancellation:'cancel', cancellations:'cancel',
    completing:'complete', completed:'complete', completion:'complete',
    finishing:'complete', finish:'complete', finished:'complete',
    couriers:'courier', drivers:'driver', riders:'rider',
    payments:'payment', paid:'payment',
    notifications:'alert', notification:'alert', alarms:'alert', alarm:'alert', alerts:'alert',
    issues:'issue', problems:'issue', problem:'issue',
    troubleshooting:'troubleshoot', troubleshoots:'troubleshoot',
    devices:'device', phones:'device', phone:'device',
    rings:'ring', ringing:'ring',
    stores:'store', accounts:'account',
    login:'login', logins:'login', logging:'login', logged:'login',
    signin:'login', signed:'login', sign:'login',
    closes:'closure', close:'closure', closed:'closure', closing:'closure',
    closure:'closure', closures:'closure', clousure:'closure',
    clousre:'closure', clossure:'closure',
    pausing:'pause', paused:'pause', suspending:'suspend', suspended:'suspend',
    deliveries:'delivery', videos:'video', tutorials:'guide'
  };
  function canonical(word) {
    if (variants[word]) return variants[word];
    if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.length > 5 && word.endsWith('ing')) {
      const base = word.slice(0, -3);
      return variants[base] || base;
    }
    if (word.length > 5 && word.endsWith('ed')) {
      const base = word.slice(0, -2);
      return variants[base] || base;
    }
    if (word.length > 4 && word.endsWith('s')) return word.slice(0, -1);
    return word;
  }
  const segmenter = isLocalised && typeof Intl.Segmenter === 'function' && locale.language.startsWith('zh') ? new Intl.Segmenter(locale.language,{granularity:'word'}) : null;
  const tokens = value => {
    const normal = normalise(value);
    const words = segmenter ? [...segmenter.segment(normal)].filter(x=>x.isWordLike).map(x=>x.segment) : normal.split(' ');
    return words.filter(word => word && !stopWords.has(word)).map(word=>/^[a-z]+$/.test(word)?canonical(word):word);
  };
  const unique = values => [...new Set(values)];
  function flatten(value) {
    if (value == null) return [];
    if (typeof value === 'string' || typeof value === 'number') return [String(value)];
    if (Array.isArray(value)) return value.flatMap(flatten);
    if (typeof value === 'object') return [
      'title','description','videoText','topics','blocks','text','items',
      'label','alt','name','phone','intro','subtitle','textAbove','textBelow','bullets'
    ].flatMap(key => flatten(value[key]));
    return [];
  }
  const phraseOf = value => tokens(value).join(' ');
  function field(value) {
    const parts = tokens(value);
    return {terms:unique(parts), phrase:parts.join(' ')};
  }
  const docs = [];
  function add(route, title, description='', body='', weight=1, additionalKeywords=[]) {
    const englishTitle = title;
    if (isLocalised) { title=locale.text(title); description=locale.text(description); }
    const keywords = [...phrases(extra[route]), ...phrases(additionalKeywords), ...(isLocalised ? [englishTitle] : [])];
    const aliases = keywords.map(phraseOf).filter(Boolean);
    const keywordField = field(keywords.join(' '));
    docs.push({
      route, title, weight, aliases,
      titleField:field(title), keywordField,
      descriptionField:field(description), bodyField:field(isLocalised ? [body,locale.localText(route),locale.englishText(route)].join(' ') : body)
    });
  }
  add('', 'Help Centre', 'Help and training for the Rynly picking app', '', .25, site.searchTermsHome);
  add('support', data.supportSettings?.supportPageTitle?.trim() || 'Contact support', 'Partner telephone numbers and Rynly support email', [
    ...(data.support || []).flatMap(item => [item.name, item.description || '', item.phone || '', ...flatten(item.bullets)]),
    'Rynly support email ' + (data.supportSettings?.supportEmail || site.supportEmail || 'support@rynly.com'),
    data.supportSettings?.supportEmailNote || site.supportEmailNote || 'CC ondemand@sainsburys.co.uk',
    data.supportSettings?.operationalReminderTitle || '',
    data.supportSettings?.operationalReminderText || '',
    ...flatten(data.supportSettings?.operationalReminderBullets),
    ...flatten(data.supportSettings?.supportEmailBullets),
    ...(data.supportSettings?.supportNotice?.published === true ? [data.supportSettings.supportNotice.title || '', data.supportSettings.supportNotice.text || '', ...flatten(data.supportSettings.supportNotice.bullets)] : []),
    'Technical service desk, marketplace contact details'
  ].join(' '), 1.25, site.searchTermsSupport);
  if (site.home?.showGuides !== false)
    add('guides', site.home?.guidesTitle || 'Guided videos', 'Rynly picking app training videos and demonstrations', '', .5, site.searchTermsGuides);
  add('faq', site.home?.faqTitle || 'Help centre and FAQs', 'Answers to picking app questions and troubleshooting', '', .5, site.searchTermsFaq);
  (data.guides || []).forEach(guide => {
    const route='guides/'+guide.id;
    const body=[guide.videoText,guide.topics].flatMap(flatten).join(' ');
    if (Array.isArray(guide.videos)) {
      // A group is a real page; index it, but let its specific videos rank higher.
      add(route,guide.title,guide.description,body,.88,guide.searchTerms);
      guide.videos.forEach(video => add(route+'/'+video.id, video.title,
        video.description,[video.videoText,video.topics,video.extraInfo].flatMap(flatten).join(' '),1.08,video.searchTerms));
    } else add(route,guide.title,guide.description,body,1.08,guide.searchTerms);
  });
  (data.faqs || []).forEach(faq => add('faq/'+faq.id,faq.title,'',[
    flatten(faq.blocks).join(' '),
    flatten([faq.slide?.textAbove, faq.slide?.textBelow, faq.slide?.bullets, ...(site.home?.showGuides !== false ? [faq.relatedVideosIntro, faq.relatedVideosOutro] : [])]).join(' '),
    faq.slideDeck ? 'Full 41 slide picking app guide training reference' : ''
  ].join(' '),1.12,faq.searchTerms));

  // Match the actual destination, not the words used in the title.
  // This matters when a FAQ question and a video cover the same workflow.
  function destinationKind(route) {
    if (route.startsWith('faq/')) return 'Help centre';
    if (route.startsWith('guides/')) return 'Video';
    if (route === 'faq' || route === 'guides') return 'Section';
    if (route === 'support') return 'Support';
    return 'Home';
  }

  // Bounded Levenshtein for one- or two-letter errors, NOT entire large bodies.
  // At most 2 changes for 7+ character terms; short words remain strict.
  function near(a,b,max) {
    if (Math.abs(a.length-b.length)>max) return false;
    let previous=Array.from({length:b.length+1},(_,i)=>i);
    for(let i=1;i<=a.length;i++) {
      const next=[i];
      let rowMin=next[0];
      for(let j=1;j<=b.length;j++) {
        const cost=a[i-1]===b[j-1]?0:1;
        next[j]=Math.min(previous[j]+1,next[j-1]+1,previous[j-1]+cost);
        rowMin=Math.min(rowMin,next[j]);
      }
      if(rowMin>max) return false;
      previous=next;
    }
    return previous[b.length]<=max;
  }
  function strength(term, terms, fuzzy) {
    if (terms.includes(term)) return 3;
    if (term.length>=3 && terms.some(t=>t.startsWith(term))) return 2;
    if (fuzzy && term.length>=5) {
      const distance=term.length>=7 ? 2 : 1;
      if (terms.some(t=>t.length>=5 && near(term,t,distance))) return 1;
    }
    return 0;
  }
  function search(query) {
    if (normalise(query).length<2) return [];
    const requested=tokens(query);
    const terms=unique(requested);
    if (!terms.length) return [];
    const phrase=requested.join(' ');
    // Require both words of a two-term query; allow one missing word in longer sentences.
    const minimum=terms.length<=2?terms.length:Math.ceil(terms.length*.75);
    const results=[];
    for(const doc of docs) {
      let matches=0, titleMatches=0, keywordMatches=0, score=0;
      for(const term of terms) {
        const t=strength(term,doc.titleField.terms,true);
        const k=strength(term,doc.keywordField.terms,true);
        const d=strength(term,doc.descriptionField.terms,false);
        const b=strength(term,doc.bodyField.terms,false);
        if(!Math.max(t,k,d,b)) continue;
        matches++;
        if(t) { titleMatches++; score+=65*t; }
        else if(k) { keywordMatches++; score+=32*k; }
        else if(d) score+=12*d;
        else score+=5*b;
      }
      if(matches<minimum) continue;
      if(doc.titleField.phrase===phrase) score+=520;
      else if (doc.aliases.includes(phrase)) score+=380;
      else if (phrase.length>=4 && (' '+doc.titleField.phrase+' ').includes(' '+phrase+' ')) score+=160;
      else if (phrase.length>=4 && doc.aliases.some(alias=>(' '+alias+' ').includes(' '+phrase+' '))) score+=85;
      else if (phrase.length>=4 && doc.descriptionField.phrase.includes(phrase)) score+=20;
      else if (phrase.length>=4 && doc.bodyField.phrase.includes(phrase)) score+=10;
      score+=40*(titleMatches/terms.length);
      score+=20*(keywordMatches/terms.length);
      if(matches<terms.length) score*=Math.pow(matches/terms.length,2);
      results.push({doc,score:score*doc.weight});
    }
    return results.sort((a,b)=>b.score-a.score||a.doc.title.localeCompare(b.doc.title))
      .slice(0,3).map(result=>({
        route:result.doc.route,
        title:result.doc.title,
        kind:destinationKind(result.doc.route)
      }));
  }

  let visible = [];
  let active = -1;
  let composing = false;
  let dismissed = false;
  const close = () => {
    visible = []; active=-1;
    resultsEl.replaceChildren();
    resultsEl.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  };
  function selectActive(index) {
    active = Math.min(Math.max(index,0), visible.length-1);
    [...resultsEl.querySelectorAll('[role="option"]')].forEach((option,i) => {
      option.setAttribute('aria-selected', String(i===active));
    });
    if (active>=0) input.setAttribute('aria-activedescendant','help-search-option-'+active);
  }
  function go(route) {
    close();
    input.value = '';
    clearButton.hidden = true;
    dismissed = false;
    input.blur();
    const target = '#/' + route;
    if (location.hash === target || (!location.hash && !route)) {
      window.scrollTo(0,0);
      document.getElementById('app')?.focus({preventScroll:true});
    } else location.hash = target;
  }
  function render() {
    const query = input.value.trim();
    clearButton.hidden = query.length===0;
    if (query.length<2 || dismissed) { close(); status.textContent = ''; return; }
    visible = search(query);
    active=-1;
    resultsEl.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('li');
      empty.className='search-empty';
      empty.textContent='No matching pages';
      empty.setAttribute('role','presentation');
      resultsEl.append(empty);
    } else visible.forEach((doc,i) => {
      const item = document.createElement('li');
      item.className='search-result';
      item.id='help-search-option-'+i;
      item.setAttribute('role','option');
      item.setAttribute('aria-selected','false');
      const link = document.createElement('a');
      link.href='#/'+doc.route;
      // A concise, coloured destination label above the title. The title itself
      // is not modified, so result ranking and route targets remain unchanged.
      // Keep the complete destination + title available to screen readers.
      link.setAttribute('aria-label', doc.kind + ': ' + doc.title);
      const kind = document.createElement('span');
      kind.className = 'search-result-kind';
      kind.classList.add('search-result-kind--' + ({
        'Help centre':'help', 'Video':'video', 'Support':'support',
        'Section':'section', 'Home':'home'
      }[doc.kind] || 'other'));
      kind.textContent = doc.kind;
      const title = document.createElement('span');
      title.className = 'search-result-title';
      title.textContent = doc.title;
      link.append(kind, title);
      link.addEventListener('click', event => { event.preventDefault(); go(doc.route); });
      item.append(link); resultsEl.append(item);
    });
    resultsEl.hidden=false;
    input.setAttribute('aria-expanded','true');
    input.removeAttribute('aria-activedescendant');
    status.textContent=visible.length ? visible.length + ' matching page' + (visible.length===1?'':'s') : 'No matching pages';
  }
  input.addEventListener('compositionstart', () => { composing=true; });
  input.addEventListener('compositionend', () => { composing=false; dismissed=false; render(); });
  input.addEventListener('input', () => { if (!composing) { dismissed=false; render(); } });
  input.addEventListener('focus', () => { dismissed=false; render(); });
  input.addEventListener('keydown', event => {
    if (composing || event.isComposing) return;
    if (event.key==='Escape') {
      if (!resultsEl.hidden) { event.preventDefault(); dismissed=true; close(); }
      else { input.blur(); }
    } else if ((event.key==='ArrowDown' || event.key==='ArrowUp') && visible.length && !resultsEl.hidden) {
      event.preventDefault();
      selectActive(event.key==='ArrowDown' ? (active+1)%visible.length : (active<0?visible.length-1:(active-1+visible.length)%visible.length));
    } else if (event.key==='Enter') {
      event.preventDefault();
      if (visible.length && !resultsEl.hidden) go(visible[active>=0?active:0].route);
    }
  });
  clearButton.addEventListener('click', () => {
    input.value=''; dismissed=false; close(); clearButton.hidden=true; status.textContent=''; input.focus();
  });
  searchForm.addEventListener('submit',event => event.preventDefault());
  document.addEventListener('pointerdown',event => {
    if (!container.contains(event.target)) { dismissed=true; close(); }
  });
  const reset = () => {
    close();
    input.value=''; clearButton.hidden=true; dismissed=false; status.textContent='';
    if (document.activeElement===input) input.blur();
  };
  window.addEventListener('hashchange',reset);
  window.addEventListener('pageshow',event => { if (event.persisted) reset(); });
  // UI instrumentation for local tests; no public API or external telemetry.
  window.RYNLY_SEARCH_TEST = {search};
})();
