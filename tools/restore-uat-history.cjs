#!/usr/bin/env node
'use strict';
// Restore a single allowlisted JSON file from the main branch's history.
// Called only inside an isolated GitHub Actions checkout. Never targets prod.
const fs=require('node:fs');
const {convert,grouped}=require('./faq-layout.cjs');
const {migrateGuides}=require('./guide-layout.cjs');
const {execFileSync}=require('node:child_process');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const files={faqs:'content/faqs.json',guides:'content/guides.json',support:'content/support.json',site:'content/site.json',sections:'content/sections.json'};
const p=JSON.parse(process.env.CMS_ACTION_PAYLOAD||'{}');
const r=p.repository||{}, i=p.inputs||{};
if(process.env.GITHUB_REPOSITORY!=='Rynly-web/Rynly-Picking-App-HelpCentre-Sandbox' || process.env.GITHUB_REF!=='refs/heads/main')throw Error('Sandbox main only');
if(p.source!=='pages-cms'||p.action?.name!=='restore-uat-history'||r.owner?.toLowerCase()!=='rynly-web'||r.repo?.toLowerCase()!=='rynly-picking-app-helpcentre-sandbox'||!['main','refs/heads/main'].includes(r.ref)|| (r.workflowRef && !['main','refs/heads/main'].includes(r.workflowRef)))throw Error('Incorrect action context');
if(i.confirm_history!==true&&i.confirm_history!=='true')throw Error('Confirmation required');
if(!Object.hasOwn(files,i.section))throw Error('Choose a content section');
if(i.section==='sections')throw Error('FAQ sections are now restored together with Help centre articles');
const file=files[i.section];
const head=git('rev-parse','HEAD');
if(r.sha!==head || head!==git('rev-parse','origin/main'))throw Error('UAT changed. Refresh CMS and review before retrying.');
if(git('status','--porcelain'))throw Error('Checkout not clean');
let revision=String(i.revision??'').trim();
if(revision){
 if(!/^[a-f0-9]{7,40}$/i.test(revision))throw Error('Enter a GitHub commit ID (7–40 hex characters).');
 revision=git('rev-parse','--verify',revision+'^{commit}');
 execFileSync('git',['merge-base','--is-ancestor',revision,head]);
}else{
 const latest=git('log','--first-parent','-1','--format=%H','HEAD','--',file);
 if(!latest)throw Error('No saved version found');
 revision=git('rev-parse','--verify',latest+'^1');
}
let raw=git('show',revision+':'+file)+'\n';
const before=JSON.parse(fs.readFileSync(file,'utf8'));
let restored=JSON.parse(raw);
if(i.section==='guides'){
 restored=migrateGuides(restored);
 raw=JSON.stringify(restored,null,2)+'\n';
}
if(i.section==='site'){
 for(const key of ['youtubeCaptionsDefault','youtubeCaptionSize','youtubeMuteDefault']) if(!Object.hasOwn(restored,key)&&Object.hasOwn(before,key))restored[key]=before[key];
 raw=JSON.stringify(restored,null,2)+'\n';
}
if(i.section==='faqs'&&grouped(before)){
 const oldSections=JSON.parse(git('show',revision+':content/sections.json'));
 restored=convert(restored,oldSections);
 raw=JSON.stringify(restored,null,2)+'\n';
}
if(!restored||typeof restored!=='object'||Array.isArray(restored))throw Error('Old/incompatible content format; choose a more recent version.');
if(i.section!=='site'&&i.section!=='faqs'&&!Array.isArray(restored.items))throw Error('Old/incompatible content list; choose a more recent version.');
if(i.section==='site'&&(!restored.home||typeof restored.home!=='object'))throw Error('Missing homepage settings');
// Fail closed when old snapshots omit current root configuration keys.
for(const key of Object.keys(before))if(!(i.section==='faqs'&&['items','groups'].includes(key))&&!Object.hasOwn(restored,key))throw Error('Older schema missing '+key+'; choose a compatible revision.');
// Check known local image references (including legacy FAQ fallback), so an
// earlier save cannot restore a reference to a missing uploaded image.
function checkMedia(obj){
 if(!obj||typeof obj!=='object')return;
 if(Array.isArray(obj)){obj.forEach(checkMedia);return;}
 for(const [k,v] of Object.entries(obj)){
  if(['src','poster','pdfSrc'].includes(k)&&typeof v==='string'&&v.trim()&&!/^https?:\/\//i.test(v)){
   const rel=v.trim().replace(/^\/+/, '').replace(/^Rynly-Picking-App-HelpCentre-Sandbox\//i,'');
   if(!/^(assets\/(images|uploads|pdf|videos)\/|images\/(FAQ|Picking)\/)/.test(rel)||rel.split('/').includes('..')||/[?#\\]/.test(rel))throw Error('Unexpected media reference: '+v);
   const base=rel.split('/').pop();
   const candidates=[rel];
   if(/^FAQ\d+\.(png|jpe?g|webp)$/i.test(base))candidates.push('images/FAQ/'+base,'assets/images/faq/'+base);
   if(!candidates.some(x=>fs.existsSync(x)))throw Error('Missing media: '+rel+'; restore the asset separately.');
  }else if(typeof v==='object')checkMedia(v);
 }
}
checkMedia(restored);
if(JSON.stringify(before)===JSON.stringify(restored)){console.log('Already matches selected save.');process.exit(0);}
fs.writeFileSync(file,raw);
console.log('Restored '+file+' from '+revision+' (local checkout only).');
