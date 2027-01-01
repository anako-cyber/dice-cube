// DICE-CUBE Edge beta. Rust/Wasm owns all game rules; D1 CAS commits room actions.
const MAX_ACTION_BODY=6_675_000,MAX_SMALL_BODY=850_000;
const SEC={
 'x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer',
 'permissions-policy':'camera=(), microphone=(), geolocation=()',
 'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'cache-control':'no-store'
};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...SEC,'content-type':'application/json; charset=utf-8'}});
const error=(message,status=400)=>json({error:message},status);
// Short-lived per-object traffic budgets, not permanent player profiling.
const SESSION_BUDGET={burst:32,perSecond:4},IP_BUDGET={burst:180,perSecond:60};
export function makeAbuseGuard(){
 const entries=new Map(),limit=4096,retention=120000,blockMs=60000;
 let lastSweep=0;
 const prune=now=>{for(const [key,b] of entries)if(b.blockedUntil<=now&&now-b.updated>=retention)entries.delete(key);lastSweep=now};
 const blocked=(key,now)=>{const b=entries.get(key);return b?.blockedUntil>now?Math.ceil((b.blockedUntil-now)/1000):0};
 function check(key,now,policy){
  const wait=blocked(key,now);if(wait)return wait;
  if(now-lastSweep>=10000||entries.size>=limit)prune(now);
  let b=entries.get(key);
  if(!b){if(entries.size>=limit)return 2;b={credit:policy.burst,updated:now,strikes:0,strikeUntil:0,blockedUntil:0};entries.set(key,b)}
  if(b.blockedUntil){Object.assign(b,{credit:policy.burst,updated:now,strikes:0,strikeUntil:0,blockedUntil:0})}
  b.credit=Math.min(policy.burst,b.credit+Math.max(0,now-b.updated)*policy.perSecond/1000);b.updated=now;
  if(now>=b.strikeUntil)b.strikes=0;
  if(b.credit>=1){b.credit--;return 0}
  if(!b.strikes)b.strikeUntil=now+10000;
  if(++b.strikes>=3){b.blockedUntil=now+blockMs;return 60}
  return 1;
 }
 return{check,blocked,remove:key=>entries.delete(key)};
}
const limited=retryAfter=>json({error:'Terlalu banyak permintaan. Coba lagi sebentar.',retryAfter},429);
const seconds=()=>Math.floor(Date.now()/1000);
const hexCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(3)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
function base64Bytes(data){const raw=atob(data),out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out}
export function makeRust(module){
 let instance;
 const enc=new TextEncoder(),dec=new TextDecoder();
 return req=>{
  if(!instance){
   instance=new WebAssembly.Instance(module,{env:{rung_now_ms:()=>Date.now(),rung_random:(pointer,length)=>{
    const bytes=new Uint8Array(instance.exports.memory.buffer,pointer,length);
    for(let start=0;start<length;start+=65536)crypto.getRandomValues(bytes.subarray(start,Math.min(start+65536,length)));
   }}});
  }
  const {memory,allocate,process,release}=instance.exports;
  const input=enc.encode(JSON.stringify(req)),ptr=allocate(input.length);
  new Uint8Array(memory.buffer,ptr,input.length).set(input);
  let result;
  try{result=process(ptr,input.length)}catch(e){instance=undefined;throw e}
  const out=Number(result&0xffffffffn),len=Number(result>>32n);
  try{return JSON.parse(dec.decode(new Uint8Array(memory.buffer,out,len)))}finally{release(out,len)}
 };
}
async function readBody(request,limit){
 if(Number(request.headers.get('content-length')||0)>limit)throw Object.assign(new Error('Payload terlalu besar'),{status:413});
 if(!request.headers.get('content-type')?.toLowerCase().includes('application/json'))throw Object.assign(new Error('JSON wajib'),{status:415});
 const reader=request.body?.getReader(),decoder=new TextDecoder();let size=0,parts=[];
 if(reader)try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Object.assign(new Error('Payload terlalu besar'),{status:413})}parts.push(decoder.decode(value,{stream:true}))}}finally{reader.releaseLock()}
 parts.push(decoder.decode());
 try{return JSON.parse(parts.join(''))}catch{throw Object.assign(new Error('JSON tidak valid'),{status:400})}
}
async function rate(db,kind,max){
 const bucket=Math.floor(seconds()/60);
 const row=await db.prepare('INSERT INTO throttle(kind,bucket,count) VALUES(?,?,1) ON CONFLICT(kind,bucket) DO UPDATE SET count=count+1 WHERE count<? RETURNING count').bind(kind,bucket,max).first();
 return !!row;
}
async function cleanup(env){
 const db=env.DB,cutoff=seconds()-3600;
 const stale=await db.prepare('SELECT code FROM rooms WHERE touched<? LIMIT 30').bind(cutoff).all();
 for(const {code} of stale.results||[]){
  const del=await db.prepare('DELETE FROM rooms WHERE code=? AND touched<?').bind(code,cutoff).run();
  if(del.meta.changes===1){
   const list=await env.BUCKET.list({prefix:code+'/',limit:100});
   if(list.objects.length)await env.BUCKET.delete(list.objects.map(x=>x.key));
  }
 }
 await db.prepare('DELETE FROM generated_maps WHERE created<?').bind(seconds()-1800).run();
 await db.prepare('DELETE FROM throttle WHERE bucket<?').bind(Math.floor(seconds()/60)-10).run();
}
export function makeWorker(module,assets,expiresAt,options={}){
 const roomTtl=options.roomTtl??3600;
 const run=makeRust(module);
 const polls=makeAbuseGuard(),peers=makeAbuseGuard();
 const reply=r=>json(r.body,r.status);
 return {async fetch(req,env,ctx){
  try{
   const url=new URL(req.url),path=url.pathname,method=req.method;
   if(Date.now()>expiresAt)return new Response('DICE-CUBE beta telah selesai. Hubungi pemilik untuk membuka kembali.',{status:410,headers:{...SEC,'content-type':'text/plain; charset=utf-8'}});
   if(method==='GET'&&Object.hasOwn(assets,path)){
    const a=assets[path],headers={...SEC,'content-type':a.type};
    return new Response(a.base64?base64Bytes(a.data):a.data,{headers})
   }
   if(path.startsWith('/api/')){
    const ip=options.trustedProxy?req.headers.get('cf-connecting-ip'):(req.cf?req.headers.get('cf-connecting-ip'):null);
    if(ip&&/^[0-9a-fA-F:.]{3,45}$/.test(ip)){const wait=peers.check(ip,Date.now(),IP_BUDGET);if(wait)return limited(wait)}
   }
   if(method==='GET'&&path==='/health')return new Response('ok',{headers:SEC});
   if(method==='GET'&&path==='/api/config')return reply(run({op:'config'}));
   if(method==='POST'&&path==='/api/map/validate'){
    return reply(run({op:'validate',body:await readBody(req,MAX_SMALL_BODY)}))
   }
   if(method==='POST'&&path==='/api/map/random'){
    if(!await rate(env.DB,'random',120))return error('Terlalu banyak random; tunggu satu menit',429);
    const r=run({op:'random',body:await readBody(req,MAX_SMALL_BODY)});
    if(r.status!==200)return reply(r);
    await env.DB.prepare('INSERT INTO generated_maps(id,map,created) VALUES(?,?,?)').bind(r.body.map.id,JSON.stringify(r.body.map),seconds()).run();
    return reply(r)
   }
   if(method==='POST'&&path==='/api/rooms'){
    if(!await rate(env.DB,'create',30))return error('Server room sedang penuh; tunggu sebentar',429);
    const body=await readBody(req,MAX_SMALL_BODY);
    if(!body||typeof body!=='object')return error('Payload tidak valid',422);
    let generated=null;
    if(typeof body.mapId==='string'&&body.mapId.startsWith('random-')){
     const row=await env.DB.prepare('SELECT map FROM generated_maps WHERE id=? AND created>=?').bind(body.mapId,seconds()-1800).first();
     if(row)generated=JSON.parse(row.map);
    }
    // Expired rooms are not visible to the new public test and are cleaned opportunistically.
    if(!options.managedCleanup)ctx.waitUntil(cleanup(env).catch(()=>{}));
    for(let attempt=0;attempt<4;attempt++){
     const code=hexCode();
     if(options.reservedCode?.(code))continue;
     const r=run({op:'create',code,body,generated});
     if(r.status!==200)return reply(r);
     const insert=await env.DB.prepare('INSERT OR IGNORE INTO rooms(code,state,touched) SELECT ?,?,? WHERE (SELECT count(*) FROM rooms WHERE touched>=?)<60').bind(code,r.stored,seconds(),seconds()-roomTtl).run();
     if(insert.meta.changes===1)return reply(r)
    }
    return error('Server room sedang penuh',429)
   }
   const match=/^\/api\/(join|state|action|replay|media|invite)\/([0-9a-fA-F]{6})(?:\/([0-9a-f]{32}))?$/.exec(path);
   if(!match)return error('Endpoint tidak ditemukan',404);
   const op=match[1],code=match[2].toUpperCase(),mediaId=match[3]||null;
   if((op==='join'||op==='action')?method!=='POST':method!=='GET')return error('Method tidak valid',405);
   if((op==='media')!==!!mediaId)return error('Endpoint tidak ditemukan',404);
   const token=req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{32})$/)?.[1]||null;
   if(!['join','invite'].includes(op)&&!token)return error('Session tidak valid',401);
   if(op==='invite'&&!await rate(env.DB,'invite',900))return error('Tunggu sebelum cek undangan lagi',429);
   if(op==='join'&&!await rate(env.DB,'join',200))return error('Terlalu banyak percobaan join',429);
   const body=method==='POST'?await readBody(req,op==='action'?MAX_ACTION_BODY:MAX_SMALL_BODY):null;
   const sinceValue=url.searchParams.get('since'),since=sinceValue!==null&&/^\d{1,16}$/.test(sinceValue)?Number(sinceValue):null;
   let checkedSession=false,sessionKey=null;
   for(let attempt=0;attempt<5;attempt++){
    const row=await env.DB.prepare('SELECT revision,state,touched FROM rooms WHERE code=? AND touched>=?').bind(code,seconds()-roomTtl).first();
    if(!row)return op==='invite'?json({status:'missing'}):error('Room tidak ditemukan atau kedaluwarsa',404);
    if(!checkedSession&&token&&(op==='state'||op==='action')){
     // Use only authenticated room player IDs as limiter keys; arbitrary
     // bearer strings cannot fill the budget table or block someone else.
     const p=JSON.parse(row.state).room.players.find(p=>!p.bot&&!p.departed&&p.token===token);
     if(p){sessionKey=code+':'+p.id;const now=Date.now();
      const wait=op==='state'?polls.check(sessionKey,now,SESSION_BUDGET):
       (body?.action?.type==='leave'?0:polls.blocked(sessionKey,now));
      if(wait)return limited(wait);
     }
     checkedSession=true;
    }
    const r=run({op,stored:row.state,token,body,since,mediaId});
    if(r.status!==200)return reply(r);
    const key=r.upload?code+'/'+r.upload:null;
    if(key){
     // The Rust adapter validates MIME/limits/signature before authorizing upload.
     const a=body.action,bytes=base64Bytes(a.data);
     await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:a.mime}})
    }
    if(r.stored){
     let changed;
     try{changed=await env.DB.prepare('UPDATE rooms SET state=?, revision=revision+1, touched=? WHERE code=? AND revision=?').bind(r.stored,seconds(),code,row.revision).run()}
     catch(e){if(key)await env.BUCKET.delete(key);throw e}
     if(changed.meta.changes!==1){if(key)await env.BUCKET.delete(key);continue}
     if(r.removed?.length)ctx.waitUntil(env.BUCKET.delete(r.removed.map(id=>code+'/'+id)).catch(()=>{}));
    }else if(options.touchActive&&op!=='invite'&&token){
     // Exact idle lifetime on the durable adapter, without rewriting the
     // whole state snapshot for every unchanged poll.
     const t=seconds();
     await env.DB.prepare('UPDATE rooms SET touched=? WHERE code=? AND touched<?').bind(t,code,t).run();
    }
    if(op==='media'){
     const object=await env.BUCKET.get(code+'/'+r.body.mediaId);
     if(!object)return error('Media tidak ditemukan',404);
     return new Response(object.body,{headers:{...SEC,'content-type':r.mediaMime,'cache-control':'private, max-age=600'}})
    }
    if(r.body?.left&&sessionKey)polls.remove(sessionKey);
    return reply(r)
   }
   return error('State berubah; sinkronkan dan coba kembali',409)
  }catch(e){
   // No request bodies, tokens or private room state in logs.
   console.error('DICE-CUBE request failed:',e?.name||'Error',e?.status||500);
   return error(e?.status?e.message:'Server sedang sibuk; coba kembali',e?.status||503);
  }
 }};
}
