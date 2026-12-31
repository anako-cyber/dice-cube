// Local-only Worker preview against SQLite and in-memory private media.
// Never exposes a fixture mutation endpoint or requires Cloudflare credentials.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {makeWorker} from '../worker/runtime.mjs';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...values){return {async first(){return stmt.get(...values)||null},async all(){return {results:stmt.all(...values)}},async run(){return {meta:{changes:Number(stmt.run(...values).changes)}}}}}}}};
const blobs=new Map(),bucket={
 async put(key,bytes,opts){blobs.set(key,{body:new Uint8Array(bytes),opts})},
 async get(key){return blobs.get(key)||null},
 async delete(keys){for(const key of Array.isArray(keys)?keys:[keys])blobs.delete(key)},
 async list({prefix}){return{objects:[...blobs.keys()].filter(x=>x.startsWith(prefix)).map(key=>({key}))}}
};
const assets={};
for(const [url,path,type] of [['/','web/index.html','text/html; charset=utf-8'],['/app.js','web/app.js','text/javascript; charset=utf-8'],['/style.css','web/style.css','text/css; charset=utf-8']])assets[url]={type,data:readFileSync(path,'utf8')};
for(const name of ['gg','laugh','wow','cry','fire','snake'])assets['/emotes/'+name+'.gif']={type:'image/gif',base64:true,data:readFileSync('web/emotes/'+name+'.gif').toString('base64')};
const wasm=new WebAssembly.Module(readFileSync('target/wasm32-unknown-unknown/release/rung_edge.wasm'));
const worker=makeWorker(wasm,assets,Date.now()+24*60*60*1000);
const env={DB:db,BUCKET:bucket},ctx={waitUntil(p){p.catch(()=>{})}};
const port=Number(process.env.PORT||8788);
createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const body=Buffer.concat(chunks);
  const response=await worker.fetch(new Request('http://127.0.0.1:'+port+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})}),env,ctx);
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500);res.end(String(error))}
}).listen(port,'127.0.0.1',()=>console.log('Edge local preview on http://127.0.0.1:'+port));
