// Prepare dedicated Cloudflare resources. No credentials are saved to disk.
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const account=process.env.CLOUDFLARE_ACCOUNT_ID;
const token=process.env.CLOUDFLARE_API_TOKEN;
const name=process.env.DICE_EDGE_WORKER||'dice-cube-edge';
const apply=process.argv.includes('--apply');
if(!/^[a-f0-9]{32}$/i.test(account||'')||!token)throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required.');
if(!/^[a-z0-9][a-z0-9-]{1,47}[a-z0-9]$/.test(name))throw new Error('Invalid dedicated Worker name.');
const dbName=name+'-db',bucketName=name+'-media';
const base='https://api.cloudflare.com/client/v4/accounts/'+account;
async function api(path,method='GET',body,notFound=false){
 const r=await fetch(base+path,{method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const result=await r.json();
 if(notFound&&r.status===404)return null;
 if(!r.ok||!result.success)throw new Error(method+' '+path.split('?')[0]+' failed ('+r.status+'): '+(result.errors||[]).map(e=>e.code+' '+e.message).join('; '));
 return result.result;
}
const sub=await api('/workers/subdomain');
if(!sub?.subdomain)throw new Error('Set up the account workers.dev subdomain before deploying.');
const worker=await api('/workers/scripts/'+name+'/settings','GET',undefined,true);
const databases=await api('/d1/database?name='+encodeURIComponent(dbName));
const matching=databases.filter(d=>d.name===dbName);
if(matching.length>1)throw new Error('Ambiguous D1 database name.');
let database=matching[0]||null;
let bucket=await api('/r2/buckets/'+bucketName,'GET',undefined,true);
if(worker){
 const bindings=worker.bindings||[],db=bindings.find(b=>b.name==='DB'),r2=bindings.find(b=>b.name==='BUCKET');
 if(bindings.length!==2||db?.type!=='d1'||db.id!==database?.uuid||r2?.type!=='r2_bucket'||r2.bucket_name!==bucket?.name)throw new Error('Existing Worker does not match dedicated Dice-Cube bindings; refusing to replace it.');
}else if(database||bucket){
 // Existing similarly named resources may belong to another app. Never reuse
 // a named DB or bucket on the first deploy without explicit operator approval.
 if(process.env.DICE_EDGE_REUSE_RESOURCES!=='yes')throw new Error('Dedicated names already exist without a matching Worker. Inspect them, then explicitly allow reuse if appropriate.');
}
console.log('Worker:',name,'existing:',!!worker,'D1:',!!database,'R2:',!!bucket,'URL: https://'+name+'.'+sub.subdomain+'.workers.dev');
if(!apply)process.exit(0);
if(!database)database=await api('/d1/database','POST',{name:dbName});
if(!bucket)bucket=await api('/r2/buckets','POST',{name:bucketName});
if(!database?.uuid||bucket?.name!==bucketName)throw new Error('Cloudflare resource creation did not return expected identifiers.');
for(const f of readdirSync(resolve(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort()){
 const sql=readFileSync(resolve(root,'drizzle',f),'utf8');
 if(!/^CREATE\s+(TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\b/i.test(sql.trim()))throw new Error('Migration is not an idempotent create: '+f);
 const res=await api('/d1/database/'+database.uuid+'/query','POST',{sql});
 if(!Array.isArray(res)||res.some(r=>!r.success))throw new Error('D1 migration failed: '+f);
 console.log('D1 schema:',f);
}
const output=resolve(root,process.env.DICE_EDGE_CONFIG_OUTPUT||'dist/cloudflare');mkdirSync(output,{recursive:true});
writeFileSync(resolve(output,'wrangler.json'),JSON.stringify({
 name,main:'index.mjs',compatibility_date:'2026-12-17',workers_dev:true,
 d1_databases:[{binding:'DB',database_name:dbName,database_id:database.uuid}],
 r2_buckets:[{binding:'BUCKET',bucket_name:bucketName}]
},null,2)+'\n');
writeFileSync(resolve(output,'deployment.json'),JSON.stringify({url:'https://'+name+'.'+sub.subdomain+'.workers.dev',worker:name},null,2)+'\n');
console.log('Cloudflare config ready (account-specific IDs in ignored dist folder).');
