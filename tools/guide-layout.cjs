'use strict';
// Add only an explicit block discriminator; preserve every original record and field.
const fs = require('node:fs');
function migrateGuides(input) {
  const result = JSON.parse(JSON.stringify(input));
  const items = Array.isArray(result) ? result : result?.items;
  if (!Array.isArray(items)) throw Error('Expected guide items array');
  const ids = new Set();
  function checkId(entry) {
    const id=entry?.id || entry?.autoId;
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id) || ids.has(id)) throw Error('Missing/duplicate guide or video ID: '+id);
    ids.add(id);
  }
  for (const entry of items) {
    checkId(entry);
    if (entry.videos != null && !Array.isArray(entry.videos)) throw Error('Invalid video list: '+entry.title);
    const children=entry.videos || [];
    children.forEach(checkId);
    const kind=entry.guideKind;
    if (kind !== undefined && !['single','group'].includes(kind)) throw Error('Unknown guide type: '+entry.title);
    if (kind==='single' && children.length) throw Error('Single guide contains children; inspect before converting: '+entry.title);
    entry.guideKind=kind || (children.length?'group':'single');
  }
  // Current CMS uses an object; old snapshots with arrays are supported by the helper.
  return Array.isArray(result)?{items:result}:result;
}
module.exports={migrateGuides};
if (require.main===module) process.stdout.write(JSON.stringify(migrateGuides(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))),null,2)+'\n');
