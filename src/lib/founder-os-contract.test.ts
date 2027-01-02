import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
describe('Truth Weaver public founder OS registrations',()=>{
 it('keeps detailed legal-navigation methods in the private profile source',()=>{
  for(const id of ['superthink','superspeed','makeover']){
   const text=readFileSync(`skills/local-truth-weaver-${id}/SKILL.md`,'utf8');
   expect(text).toContain('Public command identifier only');
   expect(text).toContain('executionAllowed: false');
   expect(text).toContain('private founder-controlled source');
   expect(text).not.toMatch(/## Tiers|## Framework|## Invocation prompt/);
  }
 });
});
