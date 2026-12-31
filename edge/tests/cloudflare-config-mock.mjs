import assert from 'node:assert/strict';
const account='a'.repeat(32),base='https://api.cloudflare.com/client/v4/accounts/'+account;
let db=null,bucket=null,worker=null;
let scenario=process.env.MOCK_SCENARIO||'new';
if(scenario==='collision'){db={uuid:'00000000-0000-0000-0000-000000000002',name:'dice-cube-edge-db'};}
if(scenario==='existing'){db={uuid:'00000000-0000-0000-0000-000000000002',name:'dice-cube-edge-db'};bucket={name:'dice-cube-edge-media'};worker={bindings:[{type:'d1',name:'DB',id:db.uuid},{type:'r2_bucket',name:'BUCKET',bucket_name:bucket.name}]};}
let writes=0;
globalThis.fetch=async(url,{method,headers,body})=>{
 assert(url.startsWith(base));assert.equal(headers.authorization,'Bearer mock');
 const p=url.slice(base.length), data=body?JSON.parse(body):null;
 if(method!=='GET')writes++;
 let result,status=200;
 if(p==='/workers/subdomain')result={subdomain:'test-account'};
 else if(p==='/workers/scripts/dice-cube-edge/settings'){result=worker;if(!worker)status=404;}
 else if(p.startsWith('/d1/database?'))result=db?[db]:[];
 else if(p==='/r2/buckets/dice-cube-edge-media'){result=bucket;if(!bucket)status=404;}
 else if(method==='POST'&&p==='/d1/database'){assert.equal(data.name,'dice-cube-edge-db');db=result={uuid:'00000000-0000-0000-0000-000000000002',name:data.name};}
 else if(method==='POST'&&p==='/r2/buckets'){assert.equal(data.name,'dice-cube-edge-media');bucket=result={name:data.name};}
 else if(p==='/d1/database/'+db?.uuid+'/query'){assert.match(data.sql,/^CREATE\s+(TABLE|INDEX)\s+IF NOT EXISTS/i);result=[{success:true}];}
 else throw Error('unexpected '+method+' '+p);
 return new Response(JSON.stringify({success:status===200,result,errors:[]}),{status});
};
process.on('exit',code=>{
 if(scenario==='collision')assert.equal(writes,0);
 if(scenario==='inspect')assert.equal(writes,0);
 if(scenario==='new')assert.equal(writes,6);
 if(scenario==='existing')assert.equal(writes,4);
});
