import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('Truth Weaver founder OS contracts', () => {
  it('keeps all three modes project-specific, tiered, and non-authorizing', () => {
    for (const id of ['superthink','superspeed','makeover']) {
      const skill = readFileSync(`skills/local-truth-weaver-${id}/SKILL.md`, 'utf8');
      const metadata = readFileSync(`skills/local-truth-weaver-${id}/skill.yaml`, 'utf8');
      expect(skill).toContain('## Tiers');
      expect(skill).toContain('## Commands');
      expect(skill).toContain('## Authority and killswitches');
      expect(skill).toContain('privacy-security-stop');
      expect(metadata).toContain('authority: non_authorizing');
      expect(metadata).toContain('legal-scope-stop');
    }
    const agents = readFileSync('AGENTS.md','utf8');
    for (const command of ['/superthink','/superspeed','/makeover']) expect(agents).toContain(command);
    expect(agents).toContain('Governing law');
    expect(agents).toContain('not legal representation');
  });
});
