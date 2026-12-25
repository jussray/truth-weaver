import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const workflow=readFileSync(new URL('../../.github/workflows/mobile-store-readiness.yml', import.meta.url),'utf8');

test('retained unsigned mobile bundles are named from checked-out proof subject, never the PR merge context',()=>{
  assert.match(workflow,/ref: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
  assert.match(workflow,/EXPECTED_HEAD_SHA: \$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
  assert.match(workflow,/WORKFLOW_CONTEXT_SHA: \$\{\{ github\.sha \}\}/);
  assert.match(workflow,/id: proof/);
  assert.match(workflow,/name: truth-weaver-mobile-bundles-\$\{\{ steps\.proof\.outputs\.proof_subject \}\}/);
  assert.doesNotMatch(workflow,/name: truth-weaver-mobile-bundles-\$\{\{ github\.sha \}\}/);
  assert.match(workflow,/path: \|\n\s+\$\{\{ runner\.temp \}\}\/mobile-proof-subject\.txt/);
  assert.match(workflow,/scope=unsigned-javascript-bundles-only/);
  assert.doesNotMatch(workflow,/eas (build|submit)|signing|app-store-connect/i);
});

test('actual shell proof guard binds checkout SHA, keeps synthetic merge identity separate, and fails closed on drift',()=>{
  const step=workflow.match(/      - name: Record and verify exact proof subject[\s\S]*?        run: \|\n([\s\S]*?)\n\n      - uses:/);
  assert.ok(step,'proof guard exists at intended step');
  const script=step[1].split('\n').map(line=>line.replace(/^ {10}/,'')).join('\n');
  const sha='a'.repeat(40), merge='b'.repeat(40), other='c'.repeat(40);
  const cases=[
    {checked:sha,expected:sha,context:merge,ok:true},
    {checked:sha,expected:sha,context:sha,ok:true},
    {checked:merge,expected:sha,context:merge,ok:false},
    {checked:other,expected:sha,context:merge,ok:false},
    {checked:'not-a-sha',expected:'not-a-sha',context:merge,ok:false},
    {checked:sha,expected:sha,context:'invalid',ok:false},
  ];
  for(const c of cases){
    const scratch=mkdtempSync(join(tmpdir(),'truthweaver-mobile-proof-'));
    const receipt=join(scratch,'receipt.txt'),output=join(scratch,'output.txt');
    const result=spawnSync('bash',['-c','git() { printf "%s\\n" "$FIXTURE_CHECKOUT"; }\n'+script],{
      env:{...process.env,FIXTURE_CHECKOUT:c.checked,EXPECTED_HEAD_SHA:c.expected,WORKFLOW_CONTEXT_SHA:c.context,PROOF_RECEIPT:receipt,GITHUB_OUTPUT:output},
      encoding:'utf8',
    });
    assert.equal(result.status,c.ok?0:1);
    if(c.ok){
      assert.equal(readFileSync(output,'utf8'),'proof_subject='+c.checked+'\n');
      const receiptText=readFileSync(receipt,'utf8');
      assert.ok(receiptText.includes('proof_subject='+c.checked));
      assert.ok(receiptText.includes('workflow_context_sha='+c.context));
      assert.ok(receiptText.includes('scope=unsigned-javascript-bundles-only'));
    }else {
      assert.doesNotMatch(result.stdout,/proof_subject=/);
      assert.equal(existsSync(receipt),false);
      assert.equal(existsSync(output),false);
    }
  }
});
