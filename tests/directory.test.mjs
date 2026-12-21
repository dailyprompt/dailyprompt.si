import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { pacificDate, reviewQueue, signal } from "../scripts/directory-review.mjs";

const read = name => JSON.parse(readFileSync("data/" + name + ".json", "utf8"));
const tools = read("tools"), categories = read("categories");
const bySlug = new Map(tools.map(t => [t.slug,t]));
function validDate(d) {
  assert.equal(new Date(d).toISOString().slice(0,10), d);
  assert.ok(d <= pacificDate());
}
function official(url) {
  const u = new URL(url);
  assert.equal(u.protocol, "https:");
  assert.ok(!u.username && !u.password && u.hostname.includes("."));
}

test("listings and aliases have valid destinations and review metadata", () => {
  assert.equal(tools.length, bySlug.size);
  assert.equal(categories.length, new Set(categories.map(c=>c.slug)).size);
  for (const t of tools) {
    assert.match(t.slug, /^[a-z0-9-]+$/);
    assert.ok(categories.some(c=>c.slug===t.category));
    assert.ok(t.use_cases.length && t.name && t.plan && t.pricing && t.what && t.verdict && t.best_for);
    official(t.url);
    official(t.source_url);
    validDate(t.updated);
    assert.ok(t.updated >= t.added);
  }
  for(const {slug} of Object.values(read("new-tools-map"))) assert.ok(bySlug.has(slug));
});

test("each guide has relevant independent picks, ongoing free access and a sourced update", () => {
  for(const c of categories){
    for(const key of ["editor","free","beginner"]){
      const {tool,reason} = c.picks[key];
      assert.equal(bySlug.get(tool)?.category,c.slug);
      assert.ok(reason && !bySlug.get(tool).sponsored);
    }
    assert.match(bySlug.get(c.picks.free.tool).pricing,/^(Free|Freemium)$/);
    assert.equal(bySlug.get(c.noteworthy.tool)?.category,c.slug);
    assert.ok(c.noteworthy.detail);
    official(c.noteworthy.source);
    validDate(c.noteworthy.date);
  }
});

test("supporting facts are dated, sourced and agree across comparison tables",()=>{
  const seen = new Map();
  for(const dir of ["pages","category-extras"]){
    for(const f of readdirSync("data/"+dir).filter(s=>s.endsWith(".json"))){
      const page = read(dir+"/"+f.slice(0,-5));
      for(const row of page.table?.rows ?? []) for(const [slug,fact] of Object.entries(row.cells)){
        assert.ok(bySlug.has(slug));
        if(fact.confirmed){ official(fact.source); validDate(fact.checked); }
        const key = slug+"/"+row.label;
        if(seen.has(key)) assert.equal(fact.text,seen.get(key));
        seen.set(key,fact.text);
      }
    }
  }
});

test("review rotation covers the directory within 18 weekdays and catches missed checks",()=>{
  const list=tools.map(t=>({...t,updated:"2026-01-01"}));
  for (let i=0;i<18;i++){
    const d=new Date(Date.UTC(2026,0,5+i+2*Math.floor(i/5))).toISOString().slice(0,10);
    const {verify,reviewPicks}=reviewQueue(list,categories,[],d);
    assert.equal(reviewPicks.length,i%5===4?categories.length:0);
    for(const t of list) if(verify.includes(t.slug)) t.updated=d;
  }
  assert.ok(list.every(t=>t.updated>"2026-01-01"));
  assert.equal(reviewQueue(list,categories,[],"2026-03-02").verify.length,list.length);
});

test("radar includes unmatched candidates, excludes old, future and private fields",()=>{
  const editions=["2026-01-01","2026-01-08","2026-01-09"].map(date=>({date,new_tools:[{name:"Example",slug:null,other:"ignore"}]}));
  const {radar}=reviewQueue([],[],editions,"2026-01-08");
  assert.equal(radar.length,1);
  assert.equal(radar[0].date,"2026-01-08");
  assert.equal(radar[0].slug,null);
  assert.ok(!("other" in radar[0]));
});

test("price signals ignore script churn but flag changed prices and allowances",()=>{
  assert.equal(signal("<script>$55</script><p>Free</p>"),signal("Free"));
  assert.notEqual(signal("$20"),signal("$21"));
  assert.notEqual(signal("100 credits"),signal("200 credits"));
  assert.equal(signal("Loading"),null);
});
