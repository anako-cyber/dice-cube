import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');
const durable=process.argv.includes('--durable-objects');
const {url}=JSON.parse(readFileSync(resolve(root,durable?'dist/durable/deployment.json':'dist/cloudflare/deployment.json'),'utf8'));
assert(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function http(path,body,token){
 return fetch(url+path,{method:body?'POST':'GET',headers:{'user-agent':'Dice-Cube deployment smoke test/1.0',...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(25000)});
}
async function api(path,body,token){
 const res=await http(path,body,token);
 if(!res.ok)throw new Error(path.split('/').slice(0,3).join('/')+' returned HTTP '+res.status);
 return res.json();
}
let healthy=false;
for(let i=0;i<4;i++){
 try{const r=await http('/health');healthy=r.ok&&(await r.text())==='ok';}catch{}
 if(healthy)break;
 await pause(4000);
}
assert(healthy,'Cloudflare health check failed');
for(const [p,f] of [['/','index.html'],['/app.js','app.js'],['/style.css','style.css']]){
 const r=await http(p);assert(r.ok,p+' failed');
 assert(Buffer.from(await r.arrayBuffer()).equals(readFileSync(resolve(root,'web',f))),p+' differs from tested source');
}
const cfg=await api('/api/config');
assert.equal(cfg.maps.length,5);assert.equal(cfg.powerups.items.length,16);assert.equal(cfg.realtime,'polling-v1');
console.log('PASS: deployed assets, health and configuration');
const players=[],profile=i=>({nickname:'Edge QA',avatar:cfg.avatars[i],color:cfg.colors[i],shape:cfg.shapes[i]});
const state=async p=>(await api('/api/state/'+p.code,undefined,p.token)).state;
const action=async(p,a,s,id)=>{s=s||await state(p);return api('/api/action/'+p.code,{actionId:id||crypto.randomUUID(),matchId:s.matchId,version:s.version,action:a},p.token)};
try{
 const a=await api('/api/rooms',{profile:profile(0),settings:{mode:'classic',maxPlayers:2,hardcore:false,tacticalInventory:false,bombLanding:false,bombLandingLimit:20,bots:0,tempo:'relaxed',turnOrder:'join'},mapId:'emerald-meadow'});players.push(a);
 const b=await api('/api/join/'+a.code,{profile:profile(1)});players.push(b);
 assert.deepEqual(b.state.players.map(p=>p.profile.nickname),['Edge QA','Edge QA 2']);
 const ready=await action(b,{type:'ready',ready:true},b.state);
 const started=(await action(a,{type:'start'},ready.state)).state;
 assert.equal(started.phase,'pre_roll');
 await pause(Math.max(0,started.openingUntilMs-Date.now())+200);
 const current=players.find(p=>p.playerId===started.currentId);
 const before=await state(current),id=crypto.randomUUID();
 const after=(await action(current,{type:'roll'},before,id)).state;
 assert.equal(after.rollNumber,1);
 const replay=(await action(current,{type:'roll'},before,id)).state;
 assert.equal(replay.rollNumber,1);
 const pair=await Promise.all(players.map(state));
 assert(pair.every(s=>s.rollNumber===1));
 assert.deepEqual(pair[0].recentFrames.filter(f=>f.movement).map(f=>f.movement),pair[1].recentFrames.filter(f=>f.movement).map(f=>f.movement));
 console.log('PASS: two-player join, duplicate name, start, authoritative roll, idempotency and shared movement');
 const gif=readFileSync(resolve(root,'web/emotes/gg.gif'));
 await action(a,{type:'media',mime:'image/gif',data:gif.toString('base64')});
 const message=(await state(b)).chat.at(-1);
 const media=await http('/api/media/'+a.code+'/'+message.mediaId,undefined,b.token);
 assert(media.ok&&Buffer.from(await media.arrayBuffer()).equals(gif));
 assert.equal((await http('/api/media/'+a.code+'/'+message.mediaId,undefined,'0'.repeat(32))).status,401);
 console.log('PASS: authenticated media retrieval, identical GIF, invalid token rejected');
}finally{
 for(const p of players.reverse()){
  try{assert((await action(p,{type:'leave'})).left);console.log('QA seat left');}catch(e){console.error('QA cleanup failed:',e.message);process.exitCode=1;}
 }
 if(durable&&players.length){
  const p=players.at(-1);
  assert.equal((await http('/api/state/'+p.code,undefined,p.token)).status,404);
  console.log('PASS: room removed immediately after last human leaves');
 }
}
