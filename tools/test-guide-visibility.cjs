// Exercise the actual installed content loader with simulated fetch and script loading.
// No external requests, dependencies or changes to content files.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const loader = fs.readFileSync('assets/js/content-loader.js', 'utf8');
const yt = {type:'youtube', id:'https://youtube.com/shorts/tR2fmFmYlaY?feature=share'};
const none = {type:'youtube'};
const guide = (id, video, extra={}) => ({id, title:id, published:true, video, ...extra});
const child = (id, video, extra={}) => guide(id,video,extra);
async function load(items, showGuides=true) {
  const content = {site:{home:{showGuides}}, guides:{items}, faqs:{items:[]}, sections:{items:[]}, support:{items:[]}};
  const context = {window:{}, URL, console,
    document:{getElementById:()=>null, createElement:()=>({}), head:{append:s=>s.onload()}},
    fetch:async path=>({ok:true,json:async()=>JSON.parse(JSON.stringify(path.startsWith('content/') ? content[path.slice(8,-5)] : {}))})};
  await vm.runInNewContext(loader, context);
  assert.ok(context.window.RYNLY_CONTENT,'Loader must succeed');
  return JSON.parse(JSON.stringify(context.window.RYNLY_CONTENT.guides));
}
(async()=>{
  const fixtures = [
    guide('logging-in', none,{videos:[]}),
    guide('extra-courier', yt,{videos:[]}),
    guide('without-array', {type:'youtube',id:'tR2fmFmYlaY'}),
    guide('hidden', yt,{published:false}),
    guide('invalid', {type:'youtube',id:'bad-id'}),
    guide('wrong-host',{type:'youtube',id:'https://example.com/shorts/tR2fmFmYlaY'}),
    guide('none-provider',{type:'none',id:'tR2fmFmYlaY'}),
    guide('vimeo',{type:'vimeo',id:'https://vimeo.com/123456789/abcdef1234'}),
    guide('local',{type:'local',src:'/Rynly-Picking-App-HelpCentre-Sandbox/assets/videos/training.mp4'}),
    guide('local-webm',{type:'local',src:'assets/uploads/training.webm'}),
    guide('invalid-local',{type:'local',src:'assets/videos/../training.mp4'}),
    guide('poster-only',{type:'local',src:'assets/videos/poster.png'}),
    guide('group',yt,{videos:[child('ready',yt),child('draft',none),child('hidden-child',yt,{published:false}),{autoId:'a1111111-b222-4333-8444-555555555555',title:'New video',published:true,video:yt}]}),
    guide('empty-group',yt,{videos:[child('unready',none),child('off',yt,{published:false})]}),
    guide('hidden-group',yt,{published:false,videos:[child('hidden-parent-child',yt)]})
  ];
  const saved = JSON.stringify(fixtures);
  const visible = await load(fixtures);
  assert.deepEqual(visible.map(g=>g.id),['extra-courier','without-array','vimeo','local','local-webm','group']);
  assert.equal('videos' in visible[0],false,'Empty CMS array must be removed for standalone guide');
  assert.equal(visible[0].video.id,'tR2fmFmYlaY');
  assert.equal(visible.find(g=>g.id==='vimeo').video.id,'123456789');
  assert.equal(visible.find(g=>g.id==='local').video.src,'assets/videos/training.mp4');
  assert.deepEqual(visible.find(g=>g.id==='group').videos.map(v=>v.id),['ready','a1111111-b222-4333-8444-555555555555']);
  assert.deepEqual(await load(fixtures,false),[],'Global visibility must override all guides');
  assert.equal(JSON.stringify(fixtures),saved,'Original content must remain unchanged');
  assert.equal((await load([guide('now-ready',yt,{videos:[]})])).length,1);
  console.log('V25 visibility regression checks passed: standalone, empty CMS arrays, group children, hidden parent, global switch, UUID, YouTube, Vimeo, local media and invalid sources.');
})().catch(err=>{console.error(err);process.exitCode=1;});
