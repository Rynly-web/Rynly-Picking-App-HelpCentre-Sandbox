#!/usr/bin/env node
/* Check CMS-edited content before publication. No npm dependencies. */
'use strict';
const fs=require('node:fs'); const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'content',name+'.json'),'utf8'));
const list=(value,name)=>{
 if(Array.isArray(value))return value; // Backward-compatible with V15 during migration.
 if(value&&typeof value==='object'&&Array.isArray(value.items))return value.items;
 throw Error('Invalid CMS list '+name+': expected {"items": [...]}');
};
const {flatten}=require('./faq-layout.cjs');
const {faqs,sections}=flatten(read('faqs'),read('sections'));
const [guides,support]=['guides','support'].map(name=>list(read(name),name));
const site=read('site');
// V20: Support auto-generated, non-editable UUIDs for newly created CMS items.
function resolveLockedId(item){
 if(item && typeof item==='object' && !item.id && typeof item.autoId==='string')item.id=item.autoId;
}
[faqs,guides,support].forEach(items=>items.forEach(resolveLockedId));
guides.forEach(guide=>(Array.isArray(guide.videos)?guide.videos:[]).forEach(resolveLockedId));
let errors=[]; let warnings=[];
const fail=msg=>errors.push(msg),warn=msg=>warnings.push(msg);
if(![faqs,guides,support,sections].every(Array.isArray) || !site || typeof site!=='object')fail('Invalid JSON content types.');
const ids=(a,label)=>{
 const seen=new Set();for(const x of a){
  if(!x || !/^[a-z0-9-]+$/.test(x.id||''))fail(label+' invalid id: '+x?.id);
  if(seen.has(x.id))fail(label+' duplicate id: '+x.id);
  seen.add(x.id);if(!x.title && label.toLowerCase()!=='support')fail(label+' missing title: '+x.id);
 }return seen;
};
if(!errors.length){
 const faqIDs=ids(faqs,'FAQ'), guideIDs=ids(guides,'Guide');
 ids(support,'Support');
 for(const [name,items] of [['guides',guides],['faqs',faqs],['support',support],['sections',sections]])for(const item of items){if(item.published!==undefined && typeof item.published!=='boolean')fail(name+' published must be true/false: '+(item.id||item.title||item.name));}
 for(const g of guides){
   if(!['single','group'].includes(g.guideKind))fail('Missing or unknown guide type: '+g.id);
   if(g.videos!=null&&!Array.isArray(g.videos))fail('Invalid child video list: '+g.id);
   if(g.guideKind==='single'&&Array.isArray(g.videos)&&g.videos.length)fail('Single video contains child videos: '+g.id);
  }
  const videos=guides.flatMap(g=>g.guideKind==='group'||(Array.isArray(g.videos)&&g.videos.length)?(Array.isArray(g.videos)?g.videos:[]):[g]);
 const videoIDs=ids(videos,'Video');
 const media=(ref,pathLabel)=>{
  if(!ref || typeof ref!=='string')return;
  if(!/^(?:assets\/(?:images|uploads|pdf|videos)\/|images\/(?:FAQ|Picking)\/|\/Rynly-Picking-App-HelpCentre-Sandbox\/assets\/)/.test(ref))warn(pathLabel+' has an unexpected local media path: '+ref);
 };
 for(const g of videos){
  (g.relatedFaq||[]).forEach(id=>{if(!faqIDs.has(id))fail('Video '+g.id+' links to missing FAQ '+id)});
  if(!['none','youtube','vimeo','local',undefined].includes(g.video?.type))fail('Video '+g.id+' invalid provider '+g.video.type);
  if(g.video?.type==='youtube'&&!/^[A-Za-z0-9_-]{11}$/.test(g.video.id||''))warn('Video '+g.id+' has an incomplete YouTube ID');
  if(g.video?.type==='vimeo'&&!/^\d{6,15}$/.test(g.video.id||''))warn('Video '+g.id+' has an incomplete Vimeo ID');
  media(g.pdf?.src,'PDF '+g.id);media(g.slide?.src,'Slide '+g.id);
  if(g.slide?.faqId&&!faqIDs.has(g.slide.faqId))fail('Guide '+g.id+' references missing supporting FAQ '+g.slide.faqId);
 }
 for(const f of faqs){
   // V24: only the full guide can use numbered legacy slides.
   if(f.id==='complete-picking-guide'){
    const d=f.slideDeck;
    if(!d || !Number.isInteger(d.first) || !Number.isInteger(d.last) || d.first<1 || d.last<d.first || d.last>42 || (d.skip!==undefined && (!Array.isArray(d.skip) || !d.skip.every(Number.isInteger))) || !Array.from({length:d.last-d.first+1},(_,i)=>d.first+i).some(i=>!(d.skip||[]).includes(i)))
     fail('Full picking guide has invalid slide numbering: '+f.id);
   }

   (f.relatedGuides||[]).forEach(id=>{if(!videoIDs.has(id)&&!guideIDs.has(id))fail('FAQ '+f.id+' links to missing video '+id)});
   if(!Array.isArray(f.blocks) && !f.slideDeck && f.blocks !== undefined)fail('FAQ '+f.id+' blocks must be an array');
   for(const b of (Array.isArray(f.blocks) ? f.blocks : [])){
    if(!['paragraph','heading','notice','list','link','image'].includes(b.type))fail('FAQ '+f.id+' invalid block '+b.type);
    // V26 FAQ media options: preserve existing image paths and support optional PDF/reuse.
    if(b.type==='image') {
      media(b.src,'Image '+f.id); media(b.pdfSrc,'FAQ PDF '+f.id);
      if(b.faqId&&!faqIDs.has(b.faqId))warn('FAQ '+f.id+' references a missing supporting FAQ '+b.faqId);
      if(b.pdfSrc&&!/\.pdf(?:#page=\d+)?$/i.test(b.pdfSrc))fail('FAQ '+f.id+' PDF field must reference a PDF');
      if([b.src,b.pdfSrc,b.faqId].filter(x=>typeof x==='string'&&x.trim()).length>1)warn('FAQ '+f.id+' media block has multiple sources; image takes priority, then PDF, then reuse');
    }
    if(b.type==='link'&&b.url&&!b.url.startsWith('https://'))fail('FAQ '+f.id+' external URL must use https');
   }
   media(f.slide?.src,'Slide '+f.id);
 }
 const seenSections=new Set();
 sections.forEach(section=>(section.ids||[]).forEach(id=>{
  if(!faqIDs.has(id))fail('FAQ group '+section.title+' references missing FAQ '+id);
  if(seenSections.has(id))warn('FAQ '+id+' appears in multiple groups');seenSections.add(id);
 }));
 faqs.filter(f=>!seenSections.has(f.id)).forEach(f=>warn('FAQ '+f.id+' is not in a section (will appear under More questions).'));
 const supportData=read('support');
 const supportEmail=supportData && !Array.isArray(supportData) ? supportData.supportEmail : null;
 if(!supportEmail&&!site.supportEmail)warn('Support email is empty');
}
for(const w of warnings)console.log('WARN '+w);
for(const e of errors)console.error('ERROR '+e);
console.log(`Checked ${faqs.length} FAQs, ${guides.length} guide rows, ${guides.flatMap(g=>g.guideKind==='group'||(Array.isArray(g.videos)&&g.videos.length)?(Array.isArray(g.videos)?g.videos:[]):[g]).length} video pages, ${support.length} support contacts.`);
if(errors.length){console.error(errors.length+' content issue(s) found');process.exit(1)}
console.log('CMS content validation passed.');
