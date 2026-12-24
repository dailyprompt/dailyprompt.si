/**
 * Import the visible public sections of dated Daily Prompt editions.
 * node scripts/import-archive.mjs <export directory> [--today]
 * Each file is either a saved document with "format": 2, or a capture of an older issue.
 * The live path only accepts a new, complete Pacific weekday issue in sequence.
 * A previously published date is immutable during scheduled imports.
 */
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {boardTitle,requiredSections,sectionOrder} from './edition-layout.mjs';
import {documentBlocks} from './edition-from-document.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const target=join(root,'data/editions');
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const clean=s=>s.replace(/\s+/g,' ').trim();
const words=n=>typeof n==='string'?n:clean(n[2].map(words).join(' '));
const tags=new Set('div span h2 p aside ul li section article h3 a small ol b dl dt dd blockquote'.split(' '));
const kinds=new Set(['','lead','kicker','dek','brief','sec','cols news','story','src','try','meta','card3','card','num','chip','dl','dt','dd','cols','who','para','sources','week','sum','grid','you','note','prompt','new']);
const headers=new Set(['Top news','Try this today','Top 3 bots','Top 3 skills','New tools radar','Prompt codes','Poll of the day','Side hustle desk','AI in finance & law','Thought leaders','What everyday people are doing','How others stay current','Sources']);
const nodes=(n,tag)=>n[2].filter(k=>Array.isArray(k)&&k[0]===tag);
const first=(n,tag)=>nodes(n,tag)[0];
const named=(n,cls)=>n[2].find(k=>Array.isArray(k)&&k[1]===cls);
function strip(n,format) {
  if(typeof n==='string'){
    assert(!/\[MaxDepth\]|^for you[:\s]*$|for_you|\/Users\/|(?:^|\s)re_[\w-]{18,}/i.test(n.trim()),'Private or incomplete text');
    return n;
  }
  assert(Array.isArray(n)&&n.length>=3);
  const [tag,kind,children,href]=n;
  assert(tags.has(tag)&&kinds.has(kind)&&Array.isArray(children),'Unrecognized markup');
  assert(format===2||(kind!=='prompt'&&kind!=='new'),'Unrecognized markup');
  const notes=format===2?['try','in practice:']:['try'];
  if(kind==='you' && (!children.length||!notes.includes(words(children[0]).toLowerCase())))return null;
  const entry=[tag,kind,children.map(x=>strip(x,format)).filter(x=>x!==null)];
  if(tag==='a'){
    const url=new URL(href);
    assert(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password,'Review link');
    entry.push(href);
  }
  return entry;
}
export function convert(raw,tools=[],aliases={}) {
  const {date,number,line,blocks,format}=raw;
  assert(format===undefined||format===2,'Unsupported edition format');
  assert(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isSafeInteger(number)&&number>=1);
  const d=new Date(date+'T12:00:00Z');
  assert.equal(d.toISOString().slice(0,10),date);
  assert.equal(line,d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).toUpperCase()+'\nNO. '+number);
  const sections=blocks.map(b=>strip(b,format));
  const allowed=format===2?new Set(sectionOrder(2).filter(n=>n!==boardTitle)):headers;
  const lead=sections[0];
  assert.equal(lead[1],'lead');
  const byName=new Map();
  let review=false;
  for(const s of sections.slice(1)){
    assert.equal(s[0],'section');
    if(s[1]==='week'){assert(!review);review=true;continue}
    const name=first(s,'h2')[2][0].trim();
    assert(allowed.has(name)&&!byName.has(name),'New or duplicate section for review');
    byName.set(name,s[2][1]);
  }
  const headline=words(first(first(lead,'div'),'h2'));
  const dek=words(named(first(lead,'div'),'dek'));
  const brief=nodes(first(named(lead,'brief'),'ul'),'li').map(li=>format===2?words(li[2][0]):words(li));
  const top_news=nodes(byName.get('Top news'),'article').map(t=>{
    const src=named(t,'src'),a=first(src,'a'),published=first(src,'span');
    const row={title:words(first(t,'h3')),summary:words(first(t,'p')),source:words(a),url:a[3]};
    assert(row.title&&row.summary&&row.source&&row.url);
    if(published)row.published=words(published);
    return row;
  });
  // The directory follows launches only, so established tools stay out of its radar.
  const launches=format===2?nodes(byName.get('Tools worth trying'),'div').filter(t=>named(first(t,'div'),'new'))
    :byName.has('New tools radar')?nodes(byName.get('New tools radar'),'article'):[];
  const new_tools=launches.map(t=>{
    const name=words(first(t,'h3')),category=words(named(first(t,'div'),'chip'));
    const url=first(named(t,'src'),'a')[3];
    const alias=Object.hasOwn(aliases,name)?aliases[name]:null;
    const tool=tools.find(y=>y.slug===alias?.slug || y.name.toLowerCase()===name.toLowerCase());
    return {name,category,url,slug:tool?.slug??null,...(alias?.update?{update:alias.update}:{})};
  });
  assert(headline&&dek&&brief.length&&brief.every(Boolean)&&top_news.length);
  assert(format===2?requiredSections({format,review}).every(n=>byName.has(n)):byName.has('Sources'),'Missing section');
  return {date,edition:number,...(format&&{format}),headline,dek,top_news,new_tools,brief,review,sections};
}
export function importEdition(raw,tools,aliases){
  const saved=raw.data??raw;
  return convert(saved.format===2&&!saved.blocks?documentBlocks(saved):raw,tools,aliases);
}
export function pacific(now=new Date()){
  return now.toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
}
async function main(){
  const input=process.argv[2];
  assert(input,'Specify an edition export folder');
  const todayOnly=process.argv.includes('--today');
  const [tools,aliases,files,current]=await Promise.all([
    json(join(root,'data/tools.json')),json(join(root,'data/new-tools-map.json')),
    readdir(input),readdir(target)
  ]);
  const matches=f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f);
  const names=files.filter(f=>matches(f)&&(!todayOnly||f===pacific()+'.json')).sort();
  assert(names.length,'No matching edition to import');
  const [rows,existing]=await Promise.all([
    Promise.all(names.map(async f=>{const raw=await json(join(input,f));assert.equal((raw.data??raw).date+'.json',f);return importEdition(raw,tools,aliases)})),
    Promise.all(current.filter(matches).sort().map(n=>json(join(target,n))))
  ]);
  const byDate=new Map(existing.map(x=>[x.date,x]));
  const byNo=new Map(existing.map(x=>[x.edition,x.date]));
  const writes=[];
  for(const row of rows){
    const old=byDate.get(row.date);
    assert(!byNo.has(row.edition)||byNo.get(row.edition)===row.date,'Duplicate edition number');
    if(old){
      assert.equal(old.edition,row.edition);
      if(isDeepStrictEqual(old,row))continue;
      assert(!todayOnly&&!old.sections,'Review edits to an existing issue separately');
    }
    if(todayOnly){
      const last=existing.at(-1);
      assert(row.date===pacific()&&new Date(row.date+'T12:00Z').getUTCDay()%6!==0);
      assert(row.date>last.date&&row.edition===last.edition+1,'Review missing or out-of-order issue');
      assert(row.top_news.length>=3&&row.brief.length>=3&&row.sections.length>=(row.format===2?7:10),'Partial issue');
    }
    byNo.set(row.edition,row.date);
    writes.push(row);
  }
  for(const x of writes)await writeFile(join(target,x.date+'.json'),JSON.stringify(x,null,2)+'\n',{flag:todayOnly?'wx':'w'});
  console.log('Imported '+writes.length+' new or expanded editions. '+(rows.length-writes.length)+' already current.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
