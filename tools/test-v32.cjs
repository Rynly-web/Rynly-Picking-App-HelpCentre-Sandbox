#!/usr/bin/env node
/* Tests the installed notice renderer without a browser or production data. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const app = fs.readFileSync(path.join(__dirname, '../assets/js/app.js'), 'utf8');
const start = app.indexOf('// V32: optional editorial bullet lists.');
const end = app.indexOf('  function rowList()', start);
assert.ok(start >= 0 && end > start, 'Install V32 first');
const helpers = app.slice(start, end);
function n(tag, cls, txt) {
  return { tag, cls, txt, children: [], append(...children) { this.children.push(...children); } };
}
const ctx = vm.createContext({ n, svg: name => n('svg', name), append: (parent, ...children) => {parent.append(...children);return parent;}, cleanText: value => typeof value === 'string' ? value.trim() : '' });
vm.runInContext(helpers, ctx);
function run(code) { return JSON.parse(JSON.stringify(vm.runInContext(code, ctx))); }
const copy = box => box.children[1];
let result = run('notice("Reminder", "Existing guidance")');
assert.deepEqual(copy(result).children.map(x=>x.tag), ['h3','p']);
result = run('notice("Reminder", "Existing guidance", false, [" First ", "", "  ", null, 12, "Second"])');
assert.deepEqual(copy(result).children.map(x=>x.tag), ['h3','p','ul']);
assert.deepEqual(copy(result).children[2].children.map(x=>x.txt), ['First','Second']);
result = run('notice("", "", false, ["Only a bullet"])');
assert.deepEqual(copy(result).children.map(x=>x.tag), ['ul']);
assert.equal(copy(result).children[0].children[0].txt,'Only a bullet');
result = run('notice("Heading", "Text", true, null)');
assert.equal(result.cls, 'notice neutral');
assert.deepEqual(copy(result).children.map(x=>x.tag), ['h3','p']);
result = run('notice("Heading", "Text", false, ["<script>example</script>"])');
assert.equal(copy(result).children[2].children[0].txt,'<script>example</script>');
console.log('V32 notice renderer tests passed (empty, mixed, bullet-only, legacy, neutral and literal text).');
