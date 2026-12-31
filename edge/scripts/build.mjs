import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const cloudflare=process.argv.includes('--cloudflare');
const durable=process.argv.includes('--durable-objects');
const persistent=process.argv.includes('--persistent');
if(cloudflare&&durable)throw new Error('Choose --cloudflare (D1/R2) or --durable-objects');
if(persistent&&!cloudflare&&!durable)throw new Error('--persistent is only supported with direct Cloudflare builds');
const output=resolve(root,durable?'dist/durable':cloudflare?'dist/cloudflare':'dist/server');
const assets={};
for(const [url,path,type] of [['/','web/index.html','text/html; charset=utf-8'],['/app.js','web/app.js','text/javascript; charset=utf-8'],['/style.css','web/style.css','text/css; charset=utf-8']]){
 assets[url]={type,data:readFileSync(resolve(root,path),'utf8')};
}
for(const name of ['gg','laugh','wow','cry','fire','snake'])assets['/emotes/'+name+'.gif']={type:'image/gif',base64:true,data:readFileSync(resolve(root,'web/emotes/'+name+'.gif')).toString('base64')};
mkdirSync(output,{recursive:true});
copyFileSync(resolve(root,'target/wasm32-unknown-unknown/release/rung_edge.wasm'),resolve(output,'rung.wasm'));
if(!cloudflare&&!durable){
 mkdirSync(resolve(root,'dist/.openai'),{recursive:true});
 copyFileSync(resolve(root,'.openai/hosting.json'),resolve(root,'dist/.openai/hosting.json'));
}
const runtime=readFileSync(resolve(root,'worker/runtime.mjs'),'utf8');
// A maintenance redeploy can retain the original beta deadline without granting a new trial.
const fixedExpiry=process.env.DICE_EDGE_EXPIRES_AT_MS;
if(fixedExpiry!==undefined&&(!/^[0-9]+$/.test(fixedExpiry)||!Number.isSafeInteger(Number(fixedExpiry))||Number(fixedExpiry)<=Date.now()||persistent))throw new Error('Invalid fixed beta expiry');
const expiresAt=persistent?'Number.POSITIVE_INFINITY':fixedExpiry??String(Date.now()+24*60*60*1000);
const common="import wasm from './rung.wasm';\n"+runtime+"\nconst assets="+JSON.stringify(assets)+";\n";
if(durable){
 copyFileSync(resolve(root,'worker/durable-store.mjs'),resolve(output,'durable-store.mjs'));
 writeFileSync(resolve(output,'index.mjs'),"import {DurableObject} from 'cloudflare:workers';\nimport {makeDurableClasses} from './durable-store.mjs';\n"+common+
  "const {GameStore,MediaStore,worker}=makeDurableClasses(DurableObject,makeWorker,makeRust,wasm,assets,"+expiresAt+");\nexport {GameStore,MediaStore};\nexport default worker;\n");
}else writeFileSync(resolve(output,cloudflare?'index.mjs':'index.js'),common+"export default makeWorker(wasm,assets,"+expiresAt+");\n");
console.log('Built DICE-CUBE Worker ('+(durable?'Durable Objects':cloudflare?'D1/R2 Cloudflare':'hosting manifest')+', '+(persistent?'persistent':'24-hour beta')+')');
