'use strict';
// No network or external dependencies. Execute from the repository root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('assets/css/v37-localisation.css','utf8');
const script=fs.readFileSync('assets/js/v37-localisation.js','utf8');
const languages=JSON.parse(fs.readFileSync('localisation/languages.json','utf8'));
const footer=html.match(/<footer\b[^>]*class="site-footer"[^>]*>[\s\S]*?<\/footer>/i)?.[0];
assert.ok(footer?.includes('id="rynly-language-bar"') && footer.includes('id="rynly-language"'));
assert.equal((html.match(/id="rynly-language-bar"/g)||[]).length,1);
assert.ok(html.includes('assets/js/v37-localisation.js?v=372') && html.includes('assets/css/v37-localisation.css?v=372'));
assert.ok(html.includes('<option value="en">🇬🇧 English</option>'));
assert.ok(!css.includes('--rynly-language-height') && !script.includes('ResizeObserver'));
assert.ok(!/\.rynly-language-bar\s*\{[^}]*position\s*:\s*fixed/.test(css));
assert.ok(/min-height\s*:\s*44px/.test(css));
const makeElement=()=>({children:[],attributes:{},hidden:true,value:'',handlers:{},replaceChildren(){this.children=[]},append(child){this.children.push(child)},setAttribute(k,v){this.attributes[k]=v},getAttribute(k){return this.attributes[k]??null},addEventListener(n,fn){this.handlers[n]=fn}});
const select=makeElement(),label=makeElement(),hint=makeElement(),status=makeElement();
const document={documentElement:{lang:'en',dir:'ltr'},getElementById:id=>({'rynly-language':select,'rynly-language-label-text':label,'rynly-language-hint':hint,'rynly-locale-status':status}[id]),createElement:()=>makeElement()};
const storage=new Map(),events=[];let reloads=0;
const window={sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},dispatchEvent:e=>events.push(e),alert:()=>assert.fail('Unexpected alert')};
const fetch=async url=>({ok:true,json:async()=>url==='localisation/languages.json'?languages:url==='content/i18n/manifest.json'?{languages:languages.filter(r=>r[0]!=='en'&&r[0]!=='ur').map(r=>r[0])}:[]});
vm.runInNewContext(script,{window,document,fetch,AbortController,setTimeout,clearTimeout,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},location:{reload:()=>reloads++}});
(async()=>{
 await window.RynlyLocale.init();
 assert.equal(select.value,'en');assert.equal(select.disabled,false);
 assert.equal(select.children.length,languages.length-1);
 assert.equal(select.children.some(o=>o.value==='ur'),false);
 for(const option of select.children){const row=languages.find(r=>r[0]===option.value);assert.ok(option.textContent.endsWith(' '+row[1]));assert.ok(option.textContent!==row[1]);assert.equal(option.lang,row[0]);assert.equal(option.dir,row[3]||'ltr');}
 assert.equal(select.children.find(o=>o.value==='en').textContent,'🇬🇧 English');
 assert.equal(select.children.find(o=>o.value==='es').textContent,'🇪🇸 Español');
 assert.equal(select.children.find(o=>o.value==='ar').dir,'rtl');
 select.value='es';select.handlers.change();
 assert.equal(storage.get('rynly.help.language.v37'),'es');assert.equal(reloads,1);assert.equal(events[0].type,'rynly:before-language-change');assert.equal(events[0].detail.language,'es');
 select.value='ur';select.handlers.change();assert.equal(reloads,1);
 console.log('V37.2: existing footer and links, cache versions, native options/flags, published languages, RTL option, session selection and reload passed.');
})().catch(err=>{console.error(err);process.exitCode=1});
