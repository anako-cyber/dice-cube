// Tests the deployment control plane without touching any real account.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const dir=mkdtempSync(join(tmpdir(),'dice-cf-test-'));
try{
 for(const [scenario,apply] of [['inspect',false],['new',true],['existing',true],['collision',true]]){
  const r=spawnSync(process.execPath,['--import',resolve(root,'tests/cloudflare-config-mock.mjs'),resolve(root,'scripts/cloudflare-config.mjs'),...(apply?['--apply']:[])],{encoding:'utf8',env:{...process.env,CLOUDFLARE_API_TOKEN:'mock',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),DICE_EDGE_CONFIG_OUTPUT:dir,DICE_EDGE_WORKER:'dice-cube-edge',DICE_EDGE_REUSE_RESOURCES:'no',MOCK_SCENARIO:scenario}});
  if(scenario==='collision'){assert.notEqual(r.status,0);assert.match(r.stderr,/Dedicated names already exist/);}
  else {assert.equal(r.status,0,r.stderr);if(apply){const raw=readFileSync(join(dir,'wrangler.json'),'utf8'),c=JSON.parse(raw);assert.equal(c.d1_databases[0].binding,'DB');assert.equal(c.r2_buckets[0].binding,'BUCKET');assert(!raw.includes('"mock"'));}}
  console.log('PASS:',scenario);
 }
}finally{rmSync(dir,{recursive:true,force:true});}
