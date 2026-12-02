'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const {migrateGuides}=require('./guide-layout.cjs');
const yt={type:'youtube',id:'https://youtube.com/shorts/zSDpP4Xoh60?feature=share',orientation:'portrait'};
const child={autoId:'child-123',title:'Child',published:true,video:yt,videoText:'Child instructions',slide:{src:'assets/uploads/child.png'},relatedFaq:['faq-1'],iconColour:'teal-800'};
const fixture={items:[{id:'single',title:'Single',published:true,video:yt,videos:[],unknown:{keep:true}},{id:'group',title:'Group',published:true,videos:[child],video:yt,videoText:'Old parent note',pdf:{src:'assets/pdf/old.pdf'},relatedFaq:['faq-1']},{id:'draft',title:'Draft',published:true,video:{type:'none'},videos:[]},{id:'empty-group',title:'Empty group',published:true,guideKind:'group',videos:[],video:yt},{id:'hidden-group',title:'Hidden group',published:false,videos:[{id:'hidden-child',title:'Child',video:yt}]}],rootUnknown:'keep'};
const before=JSON.stringify(fixture), migrated=migrateGuides(fixture);
assert.deepEqual(migrated.items.map(g=>g.guideKind),['single','group','single','group','group']);
const roundtrip=JSON.parse(JSON.stringify(migrated));roundtrip.items.forEach((x,i)=>{if(!Object.hasOwn(fixture.items[i],'guideKind'))delete x.guideKind});
assert.deepEqual(roundtrip,fixture);assert.equal(JSON.stringify(fixture),before);assert.deepEqual(migrateGuides(migrated),migrated);
assert.throws(()=>migrateGuides({items:[{...fixture.items[1],guideKind:'single'}]}),/contains children/);
assert.throws(()=>migrateGuides({items:[fixture.items[0],fixture.items[0]]}),/duplicate/);
const loader=fs.readFileSync('assets/js/content-loader.js','utf8');
async function load(guides,showGuides=true){
 const contents={site:{home:{showGuides}},guides,faqs:{items:[]},sections:{items:[]},support:{items:[]}};
 const context={window:{},URL,console,document:{getElementById:()=>null,createElement:()=>({}),head:{append:s=>s.onload()}},fetch:async path=>({ok:true,json:async()=>JSON.parse(JSON.stringify(path.startsWith('content/')?contents[path.slice(8,-5)]:{}))})};
 await vm.runInNewContext(loader,context);assert.ok(context.window.RYNLY_CONTENT);return JSON.parse(JSON.stringify(context.window.RYNLY_CONTENT.guides));
}
const app=fs.readFileSync('assets/js/app.js','utf8');
const captionCode=app.slice(app.indexOf('  // V28: captions'),app.indexOf('  // End V28 captions.')+'  // End V28 captions.'.length);
assert.ok(captionCode.includes('function attachYoutubeCaptions'));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function captionFixture(settings={},withAPI=true){
 let player,requests=0;const calls=[],scripts=[];
 function Player(iframe,opts){this.opts=opts;this.ready=false;this.getOptions=(module)=>this.ready?(module?['fontSize']:['captions']):[];this.setOption=(...args)=>calls.push(args);this.destroy=()=>{this.destroyed=true;iframe.isConnected=false};player=this;}
 const context={site:settings,window:withAPI?{YT:{Player}}:{},URL,Promise,setTimeout,clearTimeout,location:{protocol:'https:',origin:'https://rynly-web.github.io'},document:{createElement:()=>({}),head:{append:s=>{requests++;scripts.push(s)}}}};
 vm.createContext(context);vm.runInContext(captionCode+'\nObject.assign(window,{youtubeEmbedUrl,attachYoutubeCaptions,disposeYoutubePlayers});',context);
 return {context,calls,scripts,get player(){return player},get requests(){return requests},Player};
}
(async()=>{
 const visible=await load(migrated);assert.deepEqual(visible.map(g=>g.id),['single','group']);assert.equal(visible[0].video.id,'zSDpP4Xoh60');assert.equal(visible[1].videos[0].id,'child-123');assert.deepEqual(await load(migrated,false),[]);
 const hiddenChild=JSON.parse(JSON.stringify(migrated));hiddenChild.items[1].videos[0].published=false;assert.deepEqual((await load(hiddenChild)).map(g=>g.id),['single']);
 const current=JSON.parse(fs.readFileSync('content/guides.json','utf8'));assert.deepEqual(migrateGuides(current),current,'Current guide file should already have types');
 const f=captionFixture(),w=f.context.window,iframe={isConnected:true}; const url=new URL(w.youtubeEmbedUrl('zSDpP4Xoh60'));
 assert.equal(url.hostname,'www.youtube-nocookie.com');assert.equal(url.searchParams.get('cc_load_policy'),'1');assert.equal(url.searchParams.get('enablejsapi'),'1');assert.equal(url.searchParams.get('origin'),'https://rynly-web.github.io');assert.equal(url.searchParams.has('autoplay'),false);
 w.attachYoutubeCaptions(iframe);await flush();assert.ok(f.player);f.player.opts.events.onReady({target:f.player});assert.equal(f.calls.length,0);f.player.ready=true;f.player.opts.events.onApiChange({target:f.player});f.player.opts.events.onApiChange({target:f.player});assert.deepEqual(f.calls,[['captions','fontSize',2]]);w.disposeYoutubePlayers();assert.ok(f.player.destroyed);
 for(const size of ['-1','0','1','2','3','invalid']){const t=captionFixture({youtubeCaptionsDefault:false,youtubeCaptionSize:size});const u=new URL(t.context.window.youtubeEmbedUrl('zSDpP4Xoh60'));assert.equal(u.searchParams.has('cc_load_policy'),false);t.context.window.attachYoutubeCaptions({isConnected:true});await flush();t.player.ready=true;t.player.opts.events.onReady({target:t.player});assert.deepEqual(t.calls,[['captions','fontSize',size==='invalid'?2:Number(size)]]);}
 const lazy=captionFixture({},false);assert.equal(lazy.requests,0);const departed={isConnected:true},active={isConnected:true};lazy.context.window.attachYoutubeCaptions(departed);lazy.context.window.attachYoutubeCaptions(active);await flush();assert.equal(lazy.requests,1);departed.isConnected=false;lazy.context.window.YT={Player:lazy.Player};lazy.context.window.onYouTubeIframeAPIReady();await flush();assert.ok(lazy.player);lazy.context.window.disposeYoutubePlayers();
 const blocked=captionFixture({},false);blocked.context.window.attachYoutubeCaptions({isConnected:true});await flush();blocked.scripts[0].onerror();await flush();assert.equal(blocked.player,undefined);assert.equal(new URL(blocked.context.window.youtubeEmbedUrl('zSDpP4Xoh60')).searchParams.get('cc_load_policy'),'1');
 console.log('V28 checks passed: exact guide migration, retained hidden legacy data, stable IDs, empty group/visibility rules, older snapshots, YouTube URL parameters, caption size, API readiness, lazy loading, navigation and blocked-API fallback (mock player).');
})().catch(error=>{console.error(error);process.exitCode=1});
