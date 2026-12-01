'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const {convert,flatten}=require('./faq-layout.cjs');
const faqA={id:'a',title:'A',published:true,blocks:[{type:'image',src:'images/FAQ/FAQ1.png',textAbove:'Keep this',bullets:['Keep this too']}],relatedGuides:['a-video'],unknown:{value:true}};
const faqB={autoId:'b-123',title:'B',published:true,blocks:[],slide:{src:'assets/uploads/old.pdf'}};
const faqC={id:'c',title:'C',published:false};
const faqD={id:'d',title:'D',published:true};
const f={items:[faqC,faqB,faqA,faqD],unknownRoot:'Keep me'};
const s={items:[{title:'First',published:true,ids:['a','c'],extra:'Keep me'},{title:'Hidden',published:false,ids:['b-123']}]};
const original=JSON.stringify({f,s});
const nested=convert(f,s);assert.equal(nested.faqLayout,'grouped-v27');assert.equal(nested.unknownRoot,'Keep me');assert.deepEqual(nested.groups[0].articles,[faqA,faqC]);assert.deepEqual(nested.groups[1].articles,[faqB]);assert.deepEqual(nested.items,[faqD]);assert.deepEqual(flatten(nested,s).sections,s.items);assert.deepEqual(convert(nested,s),nested);assert.equal(JSON.stringify({f,s}),original);
assert.throws(()=>convert(f,{items:[{title:'Duplicate',ids:['a','a']}]}),/multiple sections/);assert.throws(()=>convert(f,{items:[{title:'Missing',ids:['nope']}]}),/missing FAQ/);assert.throws(()=>convert({items:[faqA,faqA]},s),/duplicate/);
const loader=fs.readFileSync('assets/js/content-loader.js','utf8');
async function load(faqs,sections,showGuides=true){
 const contents={site:{home:{showGuides}},guides:{items:[]},faqs,sections,support:{items:[]}};
 const context={window:{},URL,console,document:{getElementById:()=>null,createElement:()=>({}),head:{append:s=>s.onload()}},fetch:async path=>({ok:true,json:async()=>JSON.parse(JSON.stringify(path.startsWith('content/')?contents[path.slice(8,-5)]:{}))})};
 await vm.runInNewContext(loader,context);assert.ok(context.window.RYNLY_CONTENT);return JSON.parse(JSON.stringify({faqs:context.window.RYNLY_CONTENT.faqs,sections:context.window.RYNLY_FAQ_SECTIONS}));
}
(async()=>{
 const after=await load(nested,{items:[{title:'Old archive',published:false,ids:['a','d']}]});
 const before=await load(f,s); assert.deepEqual(after.faqs.map(x=>x.id).sort(),before.faqs.map(x=>x.id).sort());assert.deepEqual(after.faqs.map(x=>x.id),['a','d']);assert.equal(after.sections[0].title,'First');
 const newItem={autoId:'new-uuid',title:'New question',published:true,blocks:[]};const withNew=JSON.parse(JSON.stringify(nested));withNew.groups[0].articles.push(newItem);assert.deepEqual((await load(withNew,s)).faqs.map(x=>x.id),['a','new-uuid','d']);
 assert.deepEqual((await load({faqLayout:'grouped-v27',groups:[],items:[]},s)).faqs,[]);
 const current=JSON.parse(fs.readFileSync('content/faqs.json','utf8'));const currentSections=JSON.parse(fs.readFileSync('content/sections.json','utf8'));assert.deepEqual(convert(current,currentSections),current);
 const y=fs.readFileSync('.pages.yml','utf8');for(const a of ['publish-production','restore-uat','restore-uat-history'])assert.ok(y.includes('- name: '+a+'\n'));assert.ok(y.includes('fields: &v27_article_fields'));assert.ok(!y.includes('\n- name: faq-sections\n'));assert.ok(y.includes('merge: true'));
 const css=fs.readFileSync('assets/css/v27-brand.css','utf8');for(const k of ['orange','orange-accent','orange-outline','white','teal-700'])assert.ok(css.includes('[data-icon-colour="'+k+'"]'));assert.ok(css.includes('--background: #FFFFFF'));
 console.log('V27 regression checks passed: exact article/membership preservation, duplicate and missing membership rejection, hidden groups, generated IDs, archive ignored, legacy loading, current layout, CMS actions and palette.');
})().catch(e=>{console.error(e);process.exitCode=1});
