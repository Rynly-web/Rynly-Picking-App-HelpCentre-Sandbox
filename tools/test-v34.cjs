'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const root=path.join(__dirname,'..'), app=fs.readFileSync(path.join(root,'assets/js/app.js'),'utf8');
function section(a,b){const i=app.indexOf(a),j=app.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return app.slice(i,j);}
class Element {
 constructor(tag,cls,txt){this.tag=tag;this.cls=cls||'';this.children=[];if(txt!==undefined&&txt!==null)this.append(String(txt));}
 append(...children){this.children.push(...children.filter(x=>x!=null));}
 replaceChildren(...children){this.children=[];this.append(...children);}
 get textContent(){return this.children.map(x=>typeof x==='string'?x:x.textContent).join('');}
 querySelectorAll(selector){const tags=selector.split(',').map(x=>x.trim());const out=[];for(const c of this.children){if(typeof c==='string')continue;if(tags.includes(c.tag))out.push(c);out.push(...c.querySelectorAll(selector));}return out;}
}
const n=(tag,cls,txt)=>new Element(tag,cls,txt);
const append=(p,...ch)=>{p.append(...ch.flat());return p;};
const ctx=vm.createContext({n,append,cleanText:v=>typeof v==='string'?v.trim():'',svg:name=>n('svg',name)});
vm.runInContext(section('// V32: optional editorial bullet lists.','  function rowList()')+'\n'+section('// V34: format public editorial text','  function videoMedia(guide) {')+'\n'+section('  function mediaText(parent, value) {','  function imageLoadingState(')+'\n'+section('  function blockElement(block) {','  function renderFullSlideDeck('),ctx);
const run=(code,values={})=>{Object.assign(ctx,values);return vm.runInContext(code,ctx);};
const mixed='First line\r\nSecond line\r\n\r\n- First bullet\r\n* Second bullet\r\n\r\nFinal paragraph <b>literal</b>';
for(const cls of ['video-description editorial-video-copy','row-description editorial-summary','feature-subtitle editorial-summary','page-intro editorial-intro','media-explanation editorial-media-copy','editorial-article-copy']){
 const x=run('formattedGuidance(cls,mixed)',{cls,mixed});
 assert.deepEqual(x.children.map(c=>c.tag),['p','ul','p']);assert.equal(x.children[0].textContent,'First line\nSecond line');assert.equal(x.children[1].children[1].textContent,'Second bullet');assert.equal(x.children[2].textContent,'Final paragraph <b>literal</b>');assert.equal(x.querySelectorAll('b').length,0);
}
const faq=run('blockElement({type:"paragraph",text:mixed})',{mixed});assert.equal(faq.querySelectorAll('li').length,2);
assert.equal(run('blockElement({type:"paragraph",text:"  "})'),null);
const items=['1. First\nContinuation','Second <script>literal</script>'];
const list=run('blockElement({type:"list",items})',{items});assert.equal(list.cls,'editorial-structured-list');assert.deepEqual(list.children.map(x=>x.textContent),items);
const notice=run('blockElement({type:"notice",title:"Important",text:mixed,bullets:["Separate"]})',{mixed});assert.equal(notice.querySelectorAll('li').length,3);
const media=run('(()=>{const p=n("div");mediaText(p,mixed);mediaBullets(p,["Separate","", "Another"]);mediaText(p,"  ");return p;})()',{mixed});assert.equal(media.children.length,2);assert.equal(media.querySelectorAll('li').length,4);assert.equal(media.children[1].cls,'media-bullets editorial-structured-list');
const url='https://www.youtube.com/watch?v=abc';
for(const value of ['Intro\n\n- Please open the video directly.\n- Second','Intro\n\n* Another bullet','', 'Open the video directly or open the video directly.']){
 const v=run('formattedPlaybackGuidance(value,url)',{value,url});const links=v.querySelectorAll('a');assert.equal(links.length,1);assert.equal(links[0].href,url);assert.equal(links[0].target,'_blank');assert.equal(links[0].rel,'noopener noreferrer');assert.equal(v.querySelectorAll('li').length,value.startsWith('Intro')?(value.includes('Second')?2:1):0);if(value.includes('or open'))assert.equal(v.textContent,value);
}
assert.equal(run('formattedGuidance("video-description", blank)',{blank:" \n "}).children.length,0);
for(const marker of ['formattedGuidance("row-description editorial-summary", desc)','formattedGuidance("feature-subtitle editorial-summary", item.desc)','formattedGuidance("video-description editorial-video-copy", description)','formattedGuidance("video-description editorial-video-copy", extraInfo)','mediaText(group, block.textAbove)','mediaText(group, block.textBelow)','mediaText(related, faq.relatedVideosIntro)','mediaText(related, faq.relatedVideosOutro)','formattedPlaybackGuidance(guidance, openUrl)','attachYoutubeCaptions(player)','disposeYoutubePlayers()'])assert.ok(app.includes(marker),marker);
assert.ok(fs.readFileSync(path.join(root,'index.html'),'utf8').includes('assets/css/v34-editorial-formatting.css?v=34'));
console.log('V34 formatting tests passed: article paragraphs/lists/notices, media text/lists, video descriptions and summaries, blank fields, safe text, playback link and integration anchors.');
