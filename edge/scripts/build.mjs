import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const assets={};
for(const [url,path,type] of [['/','web/index.html','text/html; charset=utf-8'],['/app.js','web/app.js','text/javascript; charset=utf-8'],['/style.css','web/style.css','text/css; charset=utf-8']]){
 assets[url]={type,data:readFileSync(resolve(root,path),'utf8')};
}
for(const name of ['gg','laugh','wow','cry','fire','snake'])assets['/emotes/'+name+'.gif']={type:'image/gif',base64:true,data:readFileSync(resolve(root,'web/emotes/'+name+'.gif')).toString('base64')};
mkdirSync(resolve(root,'dist/server'),{recursive:true});mkdirSync(resolve(root,'dist/.openai'),{recursive:true});
copyFileSync(resolve(root,'target/wasm32-unknown-unknown/release/rung_edge.wasm'),resolve(root,'dist/server/rung.wasm'));
copyFileSync(resolve(root,'.openai/hosting.json'),resolve(root,'dist/.openai/hosting.json'));
const runtime=readFileSync(resolve(root,'worker/runtime.mjs'),'utf8');
writeFileSync(resolve(root,'dist/server/index.js'),"import wasm from './rung.wasm';\n"+runtime+"\nconst assets="+JSON.stringify(assets)+";\nexport default makeWorker(wasm,assets,"+(Date.now()+24*60*60*1000)+");\n");
console.log('Built DICE-CUBE Worker');
