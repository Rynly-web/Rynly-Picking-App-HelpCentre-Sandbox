/* V37: isolated website localisation. No credentials or translation requests from clients. */
(function (global) {
  'use strict';
  const KEY = 'rynly.help.language.v37';
  const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj || {},key);
  const get = (obj,key) => own(obj,key) && typeof obj[key] === 'string' && obj[key].trim() ? obj[key] : key;
  const list = value => Array.isArray(value) ? value : [];
  const state = {language:'en', available:[], fields:new Set(), content:{}, ui:{}, missing:0, original:null};
  const english = ['en','English','English'];
  // Representative regional flags; language names and ISO codes remain authoritative.
  const LANGUAGE_FLAGS = Object.freeze({
    en:'🇬🇧', pl:'🇵🇱', ro:'🇷🇴', pa:'🇮🇳', ur:'🇵🇰', hi:'🇮🇳', bn:'🇧🇩',
    gu:'🇮🇳', ta:'🇮🇳', te:'🇮🇳', ml:'🇮🇳', ne:'🇳🇵', ar:'🇸🇦', fa:'🇮🇷',
    so:'🇸🇴', tr:'🇹🇷', pt:'🇵🇹', es:'🇪🇸', fr:'🇫🇷', it:'🇮🇹', lt:'🇱🇹',
    lv:'🇱🇻', bg:'🇧🇬', hu:'🇭🇺', uk:'🇺🇦', ru:'🇷🇺', sk:'🇸🇰',
    cy:'🏴󠁧󠁢󠁷󠁬󠁳󠁿', 'zh-Hans':'🇨🇳', fil:'🇵🇭'
  });
  const optionName = row => own(LANGUAGE_FLAGS,row[0]) ? LANGUAGE_FLAGS[row[0]]+' '+row[1] : row[1];
  let initialisation;
  const session = () => { try { return global.sessionStorage.getItem(KEY) || 'en'; } catch (_) { return 'en'; } };
  const fetchJSON = async path => {
    const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),6000);
    try { const r=await fetch(path,{cache:'no-cache',credentials:'same-origin',signal:controller.signal});
      if(!r.ok)throw Error(path+': '+r.status);return await r.json();
    } finally { clearTimeout(timer); }
  };
  function text(s) { return typeof s === 'string' ? get(state.ui,s) : s; }
  function template(key, value) { return text(key).replace(/\{0\}/g, () => String(value)); }
  function translateTree(value, key='') {
    if (Array.isArray(value)) {
      if (key === 'items' && value.every(x=>typeof x==='string')) return value.map(x=>translateTree(x,'text'));
      const next = value.map(x=>translateTree(x,key));
      // Search aliases remain bilingual. Don't duplicate editorial bullet lists.
      if (key.startsWith('searchTerms')) return [...new Set([...value,...next])];
      return next;
    }
    if (value && typeof value === 'object') {
      if (value.published === false) return value;
      return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,translateTree(v,k)]));
    }
    if (typeof value === 'string' && state.fields.has(key) && value.trim()) {
      if (!own(state.content,value)) { state.missing++; return value; }
      return get(state.content,value);
    }
    return value;
  }
  function editorialStrings(value,key='') {
    if (Array.isArray(value)) return value.flatMap(v=>editorialStrings(v,key==='items'&&typeof v==='string'?'text':key));
    if (value && typeof value === 'object') return value.published===false ? [] : Object.entries(value).flatMap(([k,v])=> editorialStrings(v,k));
    return typeof value==='string' && state.fields.has(key) ? [value] : [];
  }
  function routeText(route, d) {
    if (!d || state.language==='en') return '';
    let item;
    if (route==='') item=d.site.home;
    else if (route==='support') {
      // supportSettings may also contain the raw contact list; use visible contacts only.
      const {items,...settings}=d.supportSettings||{};
      item=[settings,d.support];
    } else if (route==='guides') item=d.site.home;
    else if (route==='faq') item=d.site.home;
    else if (route.startsWith('faq/')) item=d.faqs.find(x=>x.id===route.split('/')[1]);
    else if (route.startsWith('guides/')) {
      const [,id,child]=route.split('/');
      const g=d.guides.find(x=>x.id===id); item=child?g?.videos?.find(v=>v.id===child):g;
    }
    return editorialStrings(item).join(' ');
  }
  function englishText(route){return routeText(route,state.original);}
  function localText(route){return routeText(route,global.RYNLY_CONTENT);}
  function apply() {
    if (state.language==='en') return;
    state.original=global.RYNLY_CONTENT;
    global.RYNLY_CONTENT=translateTree(state.original);
    global.RYNLY_FAQ_SECTIONS=translateTree(global.RYNLY_FAQ_SECTIONS);
    if (global.RYNLY_CONFIG) global.RYNLY_CONFIG=Object.freeze({...global.RYNLY_CONFIG,siteName:global.RYNLY_CONTENT.site.siteName||text(global.RYNLY_CONFIG.siteName)});
    const status=document.getElementById('rynly-locale-status');
    if (status) {
      status.textContent=text(state.missing?'Some content is not yet translated. English is shown where needed.':'Machine-translated content. Check the English version if unsure.');
      status.hidden=false;
    }
  }
  // Exact UI phrases and a few parameterised dynamic labels. No innerHTML; no URL,
  // ID, CSS, user input, iframe content, or rendered media is rewritten.
  function uiValue(value) {
    if (!value || state.language==='en') return value;
    const trimmed=value.trim(); if (!trimmed) return value;
    if (own(state.ui,trimmed)) return value.replace(trimmed,()=>text(trimmed));
    const patterns=[[/^(\d+) slides\. Tap an image to enlarge it, then pinch to zoom\.$/,'{0} slides. Tap an image to enlarge it, then pinch to zoom.'],[/^Picking app guide — slide (\d+)$/,'Picking app guide — slide {0}'],[/^Slide (\d+) image not available — add Slide\d+\.png to images\/Picking\/\.$/,'Slide {0} image not available — add the missing image to the repository.'],[/^Slide (\d+)$/,'Slide {0}'],[/^(\d+) matching page$/,'{0} matching page'],[/^(\d+) matching pages$/,'{0} matching pages'],[/^Enlarge image: (.+)$/,'Enlarge image: {0}'],[/^All (.+) videos$/,'All {0} videos'],[/^(.+) video \(YouTube\)$/,'{0} video (YouTube)'],[/^(.+) video \(Vimeo\)$/,'{0} video (Vimeo)'],[/^Restore (.+) to the repository\.$/,'Restore {0} to the repository.'],[/^Restore (.+) or use the FAQ image folder\.$/,'Restore {0} or use the FAQ image folder.']];
    for (const [pattern,key] of patterns) { const m=trimmed.match(pattern); if (m&&own(state.ui,key)) return value.replace(trimmed,()=>template(key,text(m[1]))); }
    // The search result aria-label is built from a stable category and a title.
    const composite=trimmed.match(/^(Help centre|Video|Support|Section|Home): (.+)$/);
    if (composite) return value.replace(trimmed,()=>text(composite[1])+': '+text(composite[2]));
    if (trimmed.endsWith(' | Rynly Help Centre')) return value.replace(trimmed,()=>text(trimmed.slice(0,-' | Rynly Help Centre'.length))+' | '+text('Rynly Help Centre'));
    return value;
  }
  function observeUI() {
    if (state.language==='en') return;
    const seen=new WeakMap(), attrSeen=new WeakMap();
    const attrs=['aria-label','title','placeholder','alt'];
    const excluded = el => !el || !!el.closest('script,style,svg,select,option,textarea,[data-no-localise]');
    function node(n) {
      if (n.nodeType===3) {
        if (excluded(n.parentElement)||seen.get(n)===n.data) return;
        const v=uiValue(n.data); seen.set(n,v); if (v!==n.data) n.data=v;
      } else if(n.nodeType===1 && !excluded(n)) {
        let record=attrSeen.get(n); if(!record){record={};attrSeen.set(n,record);}
        for(const a of attrs) {const original=n.getAttribute(a);if(original!==null&&record[a]!==original){const v=uiValue(original);record[a]=v;if(v!==original)n.setAttribute(a,v);}}
      }
    }
    function scan(root) {
      node(root);
      if(root.nodeType!==1 && root.nodeType!==9) return;
      const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
      while(walk.nextNode()) node(walk.currentNode);
    }
    scan(document.documentElement);
    new MutationObserver(changes=>{
      for(const m of changes){if(m.type==='childList') for(const n of m.addedNodes)scan(n);else node(m.target);}
    }).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs});
  }
  function mountSelector() {
    const select=document.getElementById('rynly-language');
    if(!select)return;
    select.replaceChildren();
    for (const row of state.available) {
      const opt=document.createElement('option');opt.value=row[0];opt.textContent=optionName(row);opt.lang=row[0];opt.dir=row[3]||'ltr';select.append(opt);
    }
    select.value=state.language;select.disabled=state.available.length<2;
    const label=document.getElementById('rynly-language-label-text');if(label)label.textContent=text('Language');
    select.setAttribute('aria-label',text('Language'));
    const hint=document.getElementById('rynly-language-hint');if(hint)hint.textContent=text('Changing language reloads this page and stops video playback.');
    select.addEventListener('change',()=>{
      if(!state.available.some(x=>x[0]===select.value)||select.value===state.language)return;
      try { global.sessionStorage.setItem(KEY,select.value); } catch (_) { select.value=state.language; global.alert(text('Language selection requires browser session storage.'));return; }
      global.dispatchEvent(new CustomEvent('rynly:before-language-change',{detail:{language:select.value}}));
      location.reload();
    });
  }
  async function start() {
    let fallback=false;
    state.available=[english];
    try {
      const [langs,manifest,fields]=await Promise.all([fetchJSON('localisation/languages.json'),fetchJSON('content/i18n/manifest.json'),fetchJSON('localisation/fields.json')]);
      state.fields=new Set(fields);
      state.available=langs.filter(row=>row[0]==='en'||list(manifest.languages).includes(row[0]));
      const requested=session();
      const selected=state.available.find(x=>x[0]===requested)||english;
      if(selected[0]!=='en') {
        const d=await fetchJSON('content/i18n/'+selected[0]+'.json');
        if(!d||typeof d.content!=='object'||!d.content||typeof d.ui!=='object'||!d.ui)throw Error('Invalid translation dictionary');
        state.content=d.content;state.ui=d.ui;state.language=selected[0];
        document.documentElement.lang=selected[0];document.documentElement.dir=selected[3]||'ltr';
      }
    } catch (_) { fallback=session()!=='en';state.language='en';state.content={};state.ui={}; }
    mountSelector();observeUI();
    if(fallback){const s=document.getElementById('rynly-locale-status');if(s){s.textContent='Translation unavailable. English is shown.';s.hidden=false;}}
  }
  global.RynlyLocale={init:()=>initialisation||(initialisation=start()),apply,text,template,englishText,localText,translateTree,get language(){return state.language;}, get captionLanguage(){const row=state.available.find(x=>x[0]===state.language);return row?.[4]||state.language;},_state:state};
})(window);
