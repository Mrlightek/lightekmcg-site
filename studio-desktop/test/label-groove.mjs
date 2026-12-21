import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {emptySession,sessionSeconds} from '../web/music-session.mjs';
import {arrangeLabel} from '../web/label-groove.mjs';
const root=new URL('../web/assets/label/',import.meta.url);
const {masters}=JSON.parse(fs.readFileSync(new URL('catalog.json',root)));
function get(id){
  const m=masters.find(m=>'bundled-'+m.id===id);
  const bytes=Buffer.concat(m.parts.map(p=>fs.readFileSync(new URL(p,root))));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),m.sha256);
  return {master:{...m,id},data:'data:'+m.mime+';base64,'+bytes.toString('base64')};
}
const {master}=get('bundled-empire-grace');
const s=await arrangeLabel(emptySession(),master,get);
assert.equal(s.sources.length,12);
assert.equal(s.tracks.length,3);
assert.ok(Math.abs(sessionSeconds(s)-32*60/s.tempo)<.01);
await assert.rejects(arrangeLabel(emptySession(),{...master,sha256:'wrong'},get),/mismatch/);
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(s));
console.log(s.tempo,s.tracks.map(t=>t.clips.length));
