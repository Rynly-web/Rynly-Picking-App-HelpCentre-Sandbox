// Run from the repository root after installing V36. No npm dependencies.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync('assets/js/app.js','utf8');
const css = fs.readFileSync('assets/css/v36-image-sizing.css','utf8');
const yaml = fs.readFileSync('.pages.yml','utf8');
assert.ok(yaml.includes('name: imageDisplaySize'));
assert.ok(app.includes('zoomableImage(img, img.alt, item.slide?.imageDisplaySize)'));
assert.ok(app.includes('zoomableImage(image, image.alt, block.imageDisplaySize)'));
assert.ok(app.includes('append(figure, zoomableImage(img, img.alt), caption)'));
const start = app.indexOf('  function zoomableImage(');
const end = app.indexOf('\n  // Supporting resources',start);
assert.ok(start>=0 && end>start);
const fn = app.slice(start,end);
function node(tag, cls, text) {
  return {tag, cls, text, dataset:{}, children:[], attributes:{}, events:{},
    append(...items){this.children.push(...items);},
    setAttribute(k,v){this.attributes[k]=v;},
    addEventListener(k,v){this.events[k]=v;}};
}
let viewed;
const ctx={n:node,append:(p,...children)=>{p.append(...children);return p;},
  imageLoadingState:()=>{},setImageSource:(img,path)=>{img.src=path;},
  openImageViewer:(...args)=>{viewed=args;}};
vm.createContext(ctx);vm.runInContext(fn+'\nthis.makeImage=zoomableImage;',ctx);
for (const value of [undefined,null,'','original','bogus','__proto__',{},'compact','standard','large','full']) {
  const image=node('img','article-image');image.alt='Example';image.complete=true;image.naturalWidth=800;image.dataset.originalPath='assets/uploads/original.png';
  const b=ctx.makeImage(image,image.alt,value);
  const enabled=['compact','standard','large','full'].includes(value);
  assert.equal(b.dataset.imageDisplaySize,enabled?value:undefined);
  assert.equal(b.attributes['aria-label'],'Enlarge image: Example');
  assert.equal(b.children[0].children[1],image);
  b.events.click();assert.equal(viewed[0],image.dataset.originalPath);assert.equal(viewed[2],b);
}
for(const [key,width] of Object.entries({compact:'320px',standard:'480px',large:'640px',full:'100%'})){
  assert.ok(css.includes(`data-image-display-size="${key}"] { --rynly-image-preview-width: ${width}; }`));
}
assert.ok(css.includes('height: auto'));
assert.ok(css.includes('max-width: 100%'));
assert.ok(fs.readFileSync('index.html','utf8').includes('v36-image-sizing.css?v=36'));
assert.ok(fs.readFileSync('assets/js/content-loader.js','utf8').includes('assets/js/app.js?v=36'));
console.log('V36: size options, default/invalid values, FAQ and guide call sites, original-image zoom and cache checks passed.');
