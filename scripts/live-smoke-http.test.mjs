import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const home = 'https://truthweaver.jussco.company';
const card = {slug:'truth-weaver', name:'Truth Weaver Counsel', link:home};
const cardHtml = id => `<article class="project" data-slug="${id}"><h3>Truth Weaver Counsel</h3><a href="${home}">Open</a></article>`;
function run({json={projects:[card]},html=cardHtml('truth-weaver'),lawyers='Human help, with clear fees. Case Prep',partner=false}={}) {
  const response = {
    '/': [200, 'Truth Weaver'],
    '/lawyers': [200, lawyers],
    '/notice-analyzer': [200, 'Notice analyzer'],
    '/this-route-should-not-exist-smoke': [404, 'Not found'],
    '/portfolio': [200, html],
    '/data/portfolio.json': [200, typeof json==='string'?json:JSON.stringify(json)],
  };
  const preload = `const rows=${JSON.stringify(response)};globalThis.fetch=async(url)=>{const row=rows[new URL(url).pathname];return new Response(row[1],{status:row[0]});};`;
  return spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(preload),fileURLToPath(new URL('./live-smoke-http.mjs',import.meta.url))],{encoding:'utf8',env:{TRUTH_WEAVER_EXPECT_PARTNER_INTEREST:String(partner)}});
}
test('passes current corporate card without reintroducing retired marketing copy',()=>{
  const result=run(); assert.equal(result.status,0,result.stdout+result.stderr);
  assert.match(result.stdout,/7\/7 live checks passed/);
});
test('fails when corporate card is missing or its identity is attached to the wrong record',()=>{
  for(const fixture of [{html:cardHtml('other')},{json:{projects:[{...card,slug:'other'}]}},{json:{projects:[{...card,link:'https://other.example/'}]}},{json:'unusable'}]){
    const result=run(fixture); assert.equal(result.status,1,result.stdout+result.stderr);
    assert.match(result.stdout,/FAIL 200 https:\/\/www\.jussco\.company\/(portfolio|data\/portfolio\.json)/);
  }
});
test('preserves Case Prep verification on the actual product page',()=>{
  const result=run({lawyers:'Human help, with clear fees'}); assert.equal(result.status,1,result.stdout+result.stderr);
  assert.match(result.stdout,/FAIL 200 https:\/\/truthweaver\.jussco\.company\/lawyers missing: Case Prep/);
});
test('optional partner-interest check remains fail-closed',()=>{
  const result=run({partner:true}); assert.equal(result.status,1,result.stdout+result.stderr);
  assert.match(result.stdout,/missing: Express partner interest/);
});
