// Account-scoped, read-only preflight for the Durable Objects deployment.
// Wrangler creates the two SQLite namespaces in the first deployment.
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..'),account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
const name=process.env.DICE_EDGE_WORKER||'dice-cube-edge';
if(!/^[a-f0-9]{32}$/i.test(account||'')||!token)throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required.');
if(!/^[a-z0-9][a-z0-9-]{1,47}[a-z0-9]$/.test(name))throw new Error('Invalid dedicated Worker name.');
const base='https://api.cloudflare.com/client/v4/accounts/'+account;
async function read(path,missing=false){
 const r=await fetch(base+path,{headers:{authorization:'Bearer '+token}});
 const d=await r.json();
 if(missing&&r.status===404&&d.errors?.some(e=>e.code===10007))return null;
 if(!r.ok||!d.success)throw new Error('Cloudflare request failed ('+r.status+'): '+(d.errors||[]).map(e=>e.code+' '+e.message).join('; '));
 return d.result;
}
const sub=await read('/workers/subdomain');
if(!/^[a-z0-9-]+$/.test(sub?.subdomain||''))throw new Error('Configure an account workers.dev subdomain first.');
const existing=await read('/workers/scripts/'+name+'/settings',true);
if(existing){
 const b=existing.bindings||[];
 // Never overwrite a different Worker or migrate a pre-existing D1/R2
 // deployment to a new database without explicit data migration.
 if(b.length!==2||!['GAME_STORE','MEDIA_STORE'].every(n=>b.some(x=>x.type==='durable_object_namespace'&&x.name===n)))throw new Error('Existing Worker is not the dedicated Durable Objects deployment. Refusing to replace it.');
 // When class names are reported, ensure they also match.
 for(const [n,c] of [['GAME_STORE','GameStore'],['MEDIA_STORE','MediaStore']]){
  const binding=b.find(x=>x.name===n);
  if((binding.class_name&&binding.class_name!==c)||(binding.script_name&&binding.script_name!==name))throw new Error('Existing Durable Object bindings point to another class or Worker.');
 }
}
const url='https://'+name+'.'+sub.subdomain+'.workers.dev';
console.log('Worker:',name,'existing:',!!existing,'URL:',url);
const output=resolve(root,process.env.DICE_EDGE_CONFIG_OUTPUT||'dist/durable');
mkdirSync(output,{recursive:true});
writeFileSync(resolve(output,'wrangler.json'),JSON.stringify({
 name,main:'index.mjs',compatibility_date:'2026-12-17',workers_dev:true,
 durable_objects:{bindings:[{name:'GAME_STORE',class_name:'GameStore'},{name:'MEDIA_STORE',class_name:'MediaStore'}]},
 migrations:[{tag:'do-v1',new_sqlite_classes:['GameStore','MediaStore']}]
},null,2)+'\n');
writeFileSync(resolve(output,'deployment.json'),JSON.stringify({url,worker:name},null,2)+'\n');
console.log('Durable Objects deployment configuration ready; no external write performed.');
