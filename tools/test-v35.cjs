'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const app=read('assets/js/app.js'), a=app.indexOf('  // V28: captions'), b=app.indexOf('  // End V28 captions.');
assert.ok(a>=0&&b>a);const code=app.slice(a,b);
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(site={},api=true){
 const players=[],scripts=[];
 function Player(iframe,{events}){this.events=events;this.muted=false;this.mutes=0;this.sizes=[];this.available=false;this.mute=()=>{this.mutes++;this.muted=true};this.unMute=()=>{this.muted=false};this.getOptions=m=>this.available?(m?['fontSize']:['captions']):[];this.setOption=(...args)=>this.sizes.push(args);this.destroy=()=>{this.destroyed=true;iframe.isConnected=false};players.push(this);}
 const window=api?{YT:{Player}}:{};
 const context={site,window,URL,Promise,setTimeout,clearTimeout,location:{protocol:'https:',origin:'https://rynly-web.github.io'},document:{createElement:()=>({}),head:{append:s=>scripts.push(s)}}};
 vm.runInNewContext(code+'\nObject.assign(window,{youtubeEmbedUrl,attachYoutubeCaptions,disposeYoutubePlayers});',context);
 return {window,players,scripts,Player};
}
(async()=>{
 for(const setting of [undefined,true,false]){
  const f=fixture({youtubeMuteDefault:setting,youtubeCaptionsDefault:true,youtubeCaptionSize:'3'});
  const w=f.window,iframe={isConnected:true};w.attachYoutubeCaptions(iframe);await flush();const p=f.players[0];
  assert.equal(p.mutes,0);p.events.onApiChange({target:p});assert.equal(p.mutes,0);
  p.events.onReady({target:p});assert.equal(p.mutes,setting===false?0:1);assert.equal(p.muted,setting!==false);
  // Captions may arrive later; unmuting must survive every subsequent callback.
  p.unMute();p.available=true;p.events.onApiChange({target:p});p.events.onReady({target:p});p.events.onApiChange({target:p});
  assert.equal(p.muted,false);assert.equal(p.mutes,setting===false?0:1);assert.deepEqual(p.sizes,[['captions','fontSize',3]]);
  const u=new URL(w.youtubeEmbedUrl('zSDpP4Xoh60'));assert.equal(u.hostname,'www.youtube-nocookie.com');assert.equal(u.searchParams.get('cc_load_policy'),'1');assert.equal(u.searchParams.get('enablejsapi'),'1');assert.equal(u.searchParams.has('autoplay'),false);assert.equal(u.searchParams.has('controls'),false);
  w.disposeYoutubePlayers();assert.ok(p.destroyed);p.events.onReady({target:p});assert.equal(p.mutes,setting===false?0:1);
  w.attachYoutubeCaptions({isConnected:true});await flush();const fresh=f.players[1];fresh.events.onReady({target:fresh});assert.equal(fresh.mutes,setting===false?0:1);w.disposeYoutubePlayers();
 }
 const off=fixture({youtubeMuteDefault:true,youtubeCaptionsDefault:false});assert.equal(new URL(off.window.youtubeEmbedUrl('zSDpP4Xoh60')).searchParams.has('cc_load_policy'),false);off.window.attachYoutubeCaptions({isConnected:true});await flush();off.players[0].available=true;off.players[0].events.onReady({target:off.players[0]});assert.equal(off.players[0].mutes,1);
 const lazy=fixture({},false);assert.equal(lazy.scripts.length,0);const gone={isConnected:true};lazy.window.attachYoutubeCaptions(gone);lazy.window.attachYoutubeCaptions({isConnected:true});await flush();assert.equal(lazy.scripts.length,1);gone.isConnected=false;lazy.window.YT={Player:lazy.Player};lazy.window.onYouTubeIframeAPIReady();await flush();assert.equal(lazy.players.length,1);lazy.window.disposeYoutubePlayers();
 const blocked=fixture({},false);blocked.window.attachYoutubeCaptions({isConnected:true});await flush();blocked.scripts[0].onerror();await flush();assert.equal(blocked.players.length,0);
 assert.ok(app.includes('attachYoutubeCaptions(player);'));assert.ok(app.includes('disposeYoutubePlayers();'));assert.ok(app.includes('// V34: format public editorial text'));assert.ok(read('index.html').includes('assets/css/v34-editorial-formatting.css?v=34'));assert.ok(read('index.html').includes('assets/js/content-loader.js?v=35'));assert.ok(read('assets/js/content-loader.js').includes('assets/js/app.js?v=35'));
 assert.equal(typeof JSON.parse(read('content/site.json')).youtubeMuteDefault,'boolean');assert.ok(read('.pages.yml').includes('name: youtubeMuteDefault'));
 for(const f of ['tools/restore-uat-history.cjs','tools/restore-uat-content.cjs'])assert.ok(read(f).includes("['youtubeCaptionsDefault','youtubeCaptionSize','youtubeMuteDefault']"));
 console.log('V35 checks passed: default/on/off, per-player mute once, manual unmute retained, independent captions, lazy API, detached player, API failure fallback, cache versions and restoration integration (mock API).');
})().catch(e=>{console.error(e);process.exitCode=1});
