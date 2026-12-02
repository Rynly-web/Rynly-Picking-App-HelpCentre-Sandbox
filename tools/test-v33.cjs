#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'assets/js/app.js'), 'utf8');
const start = app.indexOf('// V32: optional editorial bullet lists.');
const end = app.indexOf('  function rowList()', start);
assert.ok(start >= 0 && end > start && app.includes('// V33: preserve CMS guidance structure'));
function n(tag, cls, txt) {
  return { tag, cls, txt, children: [], append(...children) { this.children.push(...children); } };
}
const ctx = vm.createContext({ n, svg: name => n('svg', name), append: (p, ...ch) => {p.append(...ch);return p;}, cleanText: v => typeof v === 'string' ? v.trim() : '' });
vm.runInContext(app.slice(start,end), ctx);
function run(code, inputs = {}) { Object.assign(ctx, inputs); return JSON.parse(JSON.stringify(vm.runInContext(code,ctx))); }
const guidance = 'For issues related to Uber Eats orders\r\n\r\n- Live chat. Sign in to the Uber Eats Hub and select the ‘Help’ icon.\r\n\r\n- Email merchant-uki@uber.com\r\n\r\nYour store manager should have access to the Uber Eats Hub.\r\nYou can also find the email address in the Hub Help Centre.';
const copy = run('formattedGuidance("support-description", guidance, [])',{guidance});
assert.deepEqual(copy.children.map(x=>x.tag),['p','ul','p']);
assert.equal(copy.children[0].txt, 'For issues related to Uber Eats orders');
assert.equal(copy.children[1].children[0].txt, 'Live chat. Sign in to the Uber Eats Hub and select the ‘Help’ icon.');
assert.equal(copy.children[1].children[1].txt, 'Email merchant-uki@uber.com');
assert.equal(copy.children[1].children[1].cls, 'editorial-gap');
assert.equal(copy.children[2].txt, 'Your store manager should have access to the Uber Eats Hub.\nYou can also find the email address in the Hub Help Centre.');
assert.ok(copy.children[2].cls.includes('editorial-gap'));
const mixed = run('formattedGuidance("support-description", "Intro\\n- Typed bullet\\nOutro", [" Separate bullet ", "", "   ", null, "Another"])');
assert.deepEqual(mixed.children.map(x=>x.tag),['p','ul','p','ul']);
assert.deepEqual(mixed.children[3].children.map(x=>x.txt),['Separate bullet','Another']);
assert.equal(run('formattedGuidance("support-description", "  ", [""])').children.length,0);
assert.deepEqual(run('formattedGuidance("support-description", null, ["Only bullet"])').children.map(x=>x.tag),['ul']);
assert.deepEqual(run('formattedGuidance("support-email-note", "Intro\\n• First\\n* Second", ["Third"])').children.map(x=>x.tag),['p','ul','ul']);
assert.equal(run('formattedGuidance("support-description", "1. First\\n2. Second", [])').children[0].txt,'1. First\n2. Second');
assert.equal(run('formattedGuidance("support-description", "<script>alert(1)</script>", ["<b>Literal</b>"])').children[0].txt,'<script>alert(1)</script>');
const notice = run('notice("Notice", guidance, false, ["Optional"] )',{guidance});
assert.deepEqual(notice.children[1].children.map(x=>x.tag),['h3','p','ul','p','ul']);
assert.deepEqual(run('notice("", "", false, ["Only bullet"])').children[1].children.map(x=>x.tag),['ul']);
assert.equal(run('notice("Heading", "Plain", true)').cls,'notice neutral');
assert.ok(app.includes('formattedGuidance("support-description", item.description, item.bullets)'));
assert.ok(app.includes('formattedGuidance("support-email-note",') && app.includes(', supportSettings.supportEmailBullets));'));
assert.ok(!app.includes('const holder = n("div", "support-bullet-holder")'));
assert.ok(!app.includes('appendNoticePoints(email, supportSettings.supportEmailBullets)'));
assert.ok(app.includes('case "notice": return notice(block.title, block.text, false, block.bullets);'));
assert.ok(fs.readFileSync(path.join(root,'index.html'),'utf8').includes('assets/css/v33-guidance-formatting.css?v=33'));
console.log('V33 renderer tests passed: screenshot example, line breaks, blank lines, typed bullets, explicit bullet fields, email, notices, empty fields and literal HTML.');
