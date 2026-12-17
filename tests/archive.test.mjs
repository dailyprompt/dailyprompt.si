import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {convert,pacific} from '../scripts/import-archive.mjs';
const base=new URL('../data/editions/',import.meta.url);
const files=(await readdir(base)).filter(s=>/^\d{4}-\d{2}-\d{2}\.json$/.test(s)).sort();
const issues=await Promise.all(files.map(async f=>JSON.parse(await readFile(new URL(f,base),'utf8'))));
const raw=x=>({date:x.date,number:x.edition,blocks:x.sections,line:new Date(x.date+'T12:00Z').toLocaleDateString('en-US',{dateStyle:'full',timeZone:'UTC'}).toUpperCase()+'\nNO. '+x.edition});
test('all launch issues are unique and preserve public article content',()=>{
  assert(issues.length>=58);
  assert.equal(new Set(issues.map(e=>e.date)).size,issues.length);
  assert.equal(new Set(issues.map(e=>e.edition)).size,issues.length);
  for (const [i,x] of issues.slice(0,58).entries()){
    const out=convert(raw(x));
    assert.equal(x.edition,i+1);
    assert.equal(x.date+'.json',files[i]);
    assert.deepEqual(out.sections,x.sections);
    assert.deepEqual(out.top_news,x.top_news);
    assert.equal(out.review,new Date(x.date+'T12:00Z').getUTCDay()===5);
    assert.equal(out.headline,x.headline);
    assert.equal(out.top_news.length,5);
  }
});
test('archive excludes personalized notes and rejects unsafe source links',()=>{
  const record=structuredClone(raw(issues[0]));
  const news=record.blocks.find(n=>n[1]==='sec')[2][1][2][0][2];
  news.push(['p','you',[['b','',['For you']],'HIDDEN_NOTE']]);
  assert(!JSON.stringify(convert(record)).includes('HIDDEN_NOTE'));
  news.push(['a','',['Example'],'javascript:alert(1)']);
  assert.throws(()=>convert(record));
});
test('the import day follows the Pacific clock across seasonal changes',()=>{
  assert.equal(pacific(new Date('2026-12-17T07:59:00Z')),'2026-12-16');
  assert.equal(pacific(new Date('2026-07-17T07:00:00Z')),'2026-07-17');
});
