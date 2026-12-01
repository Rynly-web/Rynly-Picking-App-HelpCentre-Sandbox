'use strict';
// V27 — lossless layout conversion. Keep all article objects intact.
const assert = require('node:assert/strict');
const clone = x => JSON.parse(JSON.stringify(x));
const idOf = x => x?.id || x?.autoId;
function list(x, name) {
  const a = Array.isArray(x) ? x : x?.items;
  if (!Array.isArray(a)) throw Error('Invalid '+name+' list');
  return a;
}
function grouped(f) { return f?.faqLayout === 'grouped-v27' || Array.isArray(f?.groups); }
function flatten(f, s) {
  if (!grouped(f)) return {faqs:list(f,'FAQs'),sections:list(s,'sections')};
  if (f.groups !== undefined && !Array.isArray(f.groups)) throw Error('Invalid FAQ groups');
  if (f.items !== undefined && !Array.isArray(f.items)) throw Error('Invalid ungrouped FAQs');
  const faqs = [], sections = [];
  for (const g of f.groups || []) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) throw Error('Invalid FAQ group');
    const {articles = [], ...section} = g;
    if (!Array.isArray(articles)) throw Error('Invalid FAQ group articles: '+g.title);
    faqs.push(...articles); sections.push({...section, ids:articles.map(idOf)});
  }
  faqs.push(...(f.items || []));
  return {faqs,sections};
}
function validateIds(faqs) {
  const seen = new Set();
  for (const f of faqs) {
    const id = idOf(f);
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id) || seen.has(id)) throw Error('Invalid/duplicate FAQ ID: '+id);
    seen.add(id);
  }
}
function convert(f, s) {
  if (grouped(f)) { validateIds(flatten(f,s).faqs); return clone(f); }
  const {faqs,sections} = flatten(f,s);
  validateIds(faqs);
  const map = new Map(faqs.map(a=>[idOf(a),a]));
  const assigned = new Set();
  const groups = sections.map(g=>{
    if (!g || typeof g !== 'object' || Array.isArray(g) || Object.hasOwn(g,'articles')) throw Error('Unsupported section structure');
    if (!Array.isArray(g.ids)) throw Error('Missing membership list for '+g.title);
    const {ids, ...section} = g;
    const articles = ids.map(id=>{
      if (!map.has(id)) throw Error('Section '+g.title+' references missing FAQ '+id);
      if (assigned.has(id)) throw Error('FAQ '+id+' appears in multiple sections; resolve the membership before migration');
      assigned.add(id); return map.get(id);
    });
    return {...section,articles};
  });
  const rest = Array.isArray(f) ? {} : f;
  if (Object.hasOwn(rest,'groups') || Object.hasOwn(rest,'faqLayout')) throw Error('Unexpected FAQ layout fields');
  const output = clone({...rest,faqLayout:'grouped-v27',groups,items:faqs.filter(a=>!assigned.has(idOf(a)))});
  const flat = flatten(output,s);
  // Compare every key/value, not just counts. Membership and order are exact.
  assert.equal(flat.faqs.length,faqs.length);
  for (const a of flat.faqs) assert.deepEqual(a,map.get(idOf(a)));
  assert.deepEqual(flat.sections,sections);
  return output;
}
module.exports = {idOf,grouped,flatten,convert,validateIds};
if(require.main===module){
  const fs=require('node:fs');
  const f=JSON.parse(fs.readFileSync(process.argv[2]||'content/faqs.json','utf8'));
  const s=JSON.parse(fs.readFileSync(process.argv[3]||'content/sections.json','utf8'));
  process.stdout.write(JSON.stringify(convert(f,s),null,2)+'\n');
}
