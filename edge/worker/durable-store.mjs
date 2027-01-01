// SQLite-backed Durable Objects reuse the existing D1/R2 contract without
// requiring either product. All gameplay still runs in the same Rust/Wasm.
const MAX_MEDIA=5_000_000,CHUNK=512*1024;
const roomKey=/^([0-9A-F]{6})\/([0-9a-f]{32})$/;
const mediaKey=/^[0-9a-f]{32}$/;
const ROOM_IDLE=300;
const seconds=()=>Math.floor(Date.now()/1000);
const schema=[
 'CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL, touched INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS generated_maps (id TEXT PRIMARY KEY, map TEXT NOT NULL, created INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS throttle (kind TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(kind,bucket))',
 'CREATE INDEX IF NOT EXISTS rooms_touched ON rooms(touched)',
 'CREATE TABLE IF NOT EXISTS pending_media_cleanup(code TEXT PRIMARY KEY)'
];
const mediaSchema=[
 'CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, size INTEGER NOT NULL, mime TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS media_chunks(id TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id,part))'
];

// Keep the existing compare-and-swap logic exactly as-is. SELECT changes()
// is read synchronously after the write, before an await or another event.
export function makeSqlAdapter(sql){
 return {prepare(query){return {bind(...args){return {
  async first(){return sql.exec(query,...args).toArray()[0]??null},
  async all(){return {results:sql.exec(query,...args).toArray()}},
  async run(){sql.exec(query,...args).toArray();return {meta:{changes:sql.exec('SELECT changes() AS n').one().n}}}
 }}}}};
}

function splitKey(key){
 const m=roomKey.exec(key);
 if(!m)throw new Error('Invalid media key');
 return {room:m[1],id:m[2]};
}
function stubFor(namespace,room){return namespace.get(namespace.idFromName(room))}
async function checked(r){if(!r.ok)throw new Error('Durable media store returned '+r.status);return r}

// Media is partitioned by room rather than keeping all 60 rooms' 24 MiB
// allowances in a single object. No public route exposes these internal URLs.
export function makeDurableBucket(namespace){
 return {
  async put(key,bytes,opts){
   const {room,id}=splitKey(key);
   await checked(await stubFor(namespace,room).fetch('https://media.internal/media/'+id,{
    method:'PUT',headers:{'content-type':opts.httpMetadata.contentType},body:bytes
   }));
  },
  async get(key){
   const {room,id}=splitKey(key),r=await stubFor(namespace,room).fetch('https://media.internal/media/'+id);
   if(r.status===404)return null;
   return {body:(await checked(r)).body};
  },
  async delete(keys){
   const groups=new Map();
   for(const key of Array.isArray(keys)?keys:[keys]){
    const {room,id}=splitKey(key);if(!groups.has(room))groups.set(room,[]);groups.get(room).push(id);
   }
   await Promise.all([...groups].map(async([room,ids])=>checked(await stubFor(namespace,room).fetch('https://media.internal/delete',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(ids)
   }))));
  },
  async list({prefix,limit=100}){
   if(!/^[0-9A-F]{6}\/$/.test(prefix))throw new Error('Invalid media prefix');
   const room=prefix.slice(0,-1),r=await checked(await stubFor(namespace,room).fetch('https://media.internal/list?limit='+Math.min(100,limit)));
   const ids=await r.json();
   return {objects:ids.map(id=>({key:prefix+id}))};
  },
  async clearRoom(room){
   if(!/^[0-9A-F]{6}$/.test(room))throw new Error('Invalid room code');
   await checked(await stubFor(namespace,room).fetch('https://media.internal/clear',{method:'POST'}));
  }
 };
}

// Pass the base class in so the same implementation can be tested against
// real local SQLite and Cloudflare's Worker runtime without production hooks.
export function makeDurableClasses(Base,makeWorker,makeRust,module,assets,expiresAt){
 const stateless=makeWorker(module,assets,expiresAt);
 class GameStore extends Base {
  constructor(ctx,env){
   super(ctx,env);
   this.context=ctx;
   const sql=this.sql=ctx.storage.sql;
   for(const statement of schema)sql.exec(statement).toArray();
   this.bindings={DB:makeSqlAdapter(sql),BUCKET:makeDurableBucket(env.MEDIA_STORE)};
   this.engine=makeRust(module);
   this.handler=makeWorker(module,{},expiresAt,{
    roomTtl:ROOM_IDLE,managedCleanup:true,touchActive:true,trustedProxy:true,
    reservedCode:code=>!!sql.exec('SELECT code FROM pending_media_cleanup WHERE code=?',code).toArray()[0]
   });
  }
  purge(code,revision){
   return this.context.storage.transactionSync(()=>{
    this.sql.exec('DELETE FROM rooms WHERE code=? AND revision=?',code,revision).toArray();
    if(this.sql.exec('SELECT changes() AS n').one().n!==1)return false;
    this.sql.exec('INSERT OR IGNORE INTO pending_media_cleanup(code) VALUES(?)',code).toArray();
    return true;
   });
  }
  drainPurges(){
   if(this.draining)return this.draining;
   this.draining=this.drainPending().finally(()=>{this.draining=null});
   return this.draining;
  }
  async drainPending(){
   const pending=this.sql.exec('SELECT code FROM pending_media_cleanup LIMIT 30').toArray();
   for(const {code} of pending){
    try{
     await this.bindings.BUCKET.clearRoom(code);
     this.sql.exec('DELETE FROM pending_media_cleanup WHERE code=?',code).toArray();
    }catch{
     // A later alarm retries the private media deletion; code stays reserved.
    }
   }
  }
  async schedule(next){
   if(this.sql.exec('SELECT code FROM pending_media_cleanup LIMIT 1').toArray().length)next=Math.min(next??Infinity,Date.now()+15000);
   if(!Number.isFinite(next))return;
   next=Math.max(Date.now()+50,next);
   const current=await this.context.storage.getAlarm();
   if(current===null||current>next)await this.context.storage.setAlarm(next);
  }
  roomDeadline(code){
   const row=this.sql.exec('SELECT revision,touched,state FROM rooms WHERE code=?',code).toArray()[0];
   if(!row)return Infinity;
   const room=JSON.parse(row.state).room;
   if(!room.players.some(p=>!p.bot&&!p.forfeited&&!p.departed)){
    this.purge(code,row.revision);
    return Infinity;
   }
   return Math.min((row.touched+ROOM_IDLE)*1000,room.phase==='game_over'&&room.continueDeadline>0?room.continueDeadline*1000:Infinity);
  }
  async sweep(){
   const now=seconds();
   for(const row of this.sql.exec('SELECT code,revision FROM rooms WHERE touched<=?',now-ROOM_IDLE).toArray())this.purge(row.code,row.revision);
   const expired=this.sql.exec("SELECT code,revision,state FROM rooms WHERE json_extract(state,'$.room.phase')='game_over' AND CAST(json_extract(state,'$.room.continueDeadline') AS INTEGER)>0 AND CAST(json_extract(state,'$.room.continueDeadline') AS INTEGER)<=?",now).toArray();
   for(const row of expired){
    const r=this.engine({op:'maintenance',stored:row.state});
    if(r.status===200&&r.body.closed)this.purge(row.code,row.revision);
    else if(r.status===200&&r.stored)this.sql.exec('UPDATE rooms SET state=?,revision=revision+1 WHERE code=? AND revision=?',r.stored,row.code,row.revision).toArray();
   }
   this.sql.exec('DELETE FROM generated_maps WHERE created<=?',now-1800).toArray();
   this.sql.exec('DELETE FROM throttle WHERE bucket<?',Math.floor(now/60)-10).toArray();
   await this.drainPurges();
  }
  async alarm(){
   await this.sweep();
   const touched=this.sql.exec('SELECT MIN(touched) AS n FROM rooms').one().n;
   const deadline=this.sql.exec("SELECT MIN(CAST(json_extract(state,'$.room.continueDeadline') AS INTEGER)) AS n FROM rooms WHERE json_extract(state,'$.room.phase')='game_over' AND CAST(json_extract(state,'$.room.continueDeadline') AS INTEGER)>0").one().n;
   const generated=this.sql.exec('SELECT MIN(created) AS n FROM generated_maps').one().n;
   const throttle=this.sql.exec('SELECT MIN(bucket) AS n FROM throttle').one().n;
   const next=Math.min(touched===null?Infinity:(touched+ROOM_IDLE)*1000,deadline===null?Infinity:deadline*1000,generated===null?Infinity:(generated+1800)*1000,throttle===null?Infinity:(throttle+11)*60000);
   await this.schedule(next);
  }
  async fetch(req){
   const path=new URL(req.url).pathname;
   if(req.method==='POST'&&path==='/api/rooms')await this.sweep();
   const response=await this.handler.fetch(req,this.bindings,this.context);
   let code=path.match(/^\/api\/(?:join|state|action|replay|media|invite)\/([0-9a-fA-F]{6})(?:\/|$)/)?.[1]?.toUpperCase();
   if(path==='/api/rooms'&&response.ok)code=(await response.clone().json()).code;
   const deadline=code&&/^[0-9A-F]{6}$/.test(code)?this.roomDeadline(code):Infinity;
   // Commit the deletion marker before the cross-object media cleanup.
   // Failed cleanup is retried with an alarm even after all clients leave.
   await this.schedule(Math.min(deadline,Date.now()+600000));
   await this.drainPurges();
   return response;
  }
 }
 class MediaStore extends Base {
  constructor(ctx,env){
   super(ctx,env);
   this.storage=ctx.storage;this.sql=ctx.storage.sql;
   for(const statement of mediaSchema)this.sql.exec(statement).toArray();
  }
  remove(id){
   this.sql.exec('DELETE FROM media_chunks WHERE id=?',id).toArray();
   this.sql.exec('DELETE FROM media WHERE id=?',id).toArray();
  }
  async fetch(req){
   const url=new URL(req.url),path=url.pathname;
   if(path==='/clear'&&req.method==='POST'){
    this.storage.transactionSync(()=>{
     this.sql.exec('DELETE FROM media_chunks').toArray();
     this.sql.exec('DELETE FROM media').toArray();
    });
    return new Response(null,{status:204});
   }
   if(path==='/list'&&req.method==='GET'){
    const limit=Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||100));
    return Response.json(this.sql.exec('SELECT id FROM media ORDER BY id LIMIT ?',limit).toArray().map(r=>r.id));
   }
   if(path==='/delete'&&req.method==='POST'){
    const ids=await req.json();
    if(!Array.isArray(ids)||ids.length>100||ids.some(id=>typeof id!=='string'||!mediaKey.test(id)))return new Response(null,{status:400});
    this.storage.transactionSync(()=>{for(const id of ids)this.remove(id)});
    return new Response(null,{status:204});
   }
   const id=path.slice('/media/'.length);
   if(!path.startsWith('/media/')||!mediaKey.test(id))return new Response(null,{status:404});
   if(req.method==='PUT'){
    const mime=req.headers.get('content-type')||'';
    if(!['image/gif','image/webp'].includes(mime))return new Response(null,{status:415});
    const bytes=new Uint8Array(await req.arrayBuffer());
    if(!bytes.length||bytes.length>MAX_MEDIA)return new Response(null,{status:413});
    this.storage.transactionSync(()=>{
     this.remove(id);
     this.sql.exec('INSERT INTO media(id,size,mime) VALUES(?,?,?)',id,bytes.length,mime).toArray();
     for(let offset=0;offset<bytes.length;offset+=CHUNK){
      const part=bytes.slice(offset,offset+CHUNK);
      this.sql.exec('INSERT INTO media_chunks(id,part,data) VALUES(?,?,?)',id,offset/CHUNK,part.buffer).toArray();
     }
    });
    return new Response(null,{status:204});
   }
   if(req.method==='GET'){
    const item=this.sql.exec('SELECT size,mime FROM media WHERE id=?',id).toArray()[0];
    if(!item)return new Response(null,{status:404});
    const bytes=new Uint8Array(item.size);let offset=0;
    for(const {data} of this.sql.exec('SELECT data FROM media_chunks WHERE id=? ORDER BY part',id)){
     const chunk=new Uint8Array(data);bytes.set(chunk,offset);offset+=chunk.length;
    }
    if(offset!==item.size)throw new Error('Incomplete durable media');
    return new Response(bytes,{headers:{'content-type':item.mime}});
   }
   return new Response(null,{status:405});
  }
 }
 return {GameStore,MediaStore,worker:{async fetch(req,env,ctx){
  const path=new URL(req.url).pathname;
  const stateful=(req.method==='POST'&&(path==='/api/rooms'||path==='/api/map/random'))||
   /^\/api\/(join|state|action|replay|media|invite)\/[0-9a-fA-F]{6}(?:\/[0-9a-f]{32})?$/.test(path);
  if(Date.now()>expiresAt||!stateful){
   return stateless.fetch(req,{},ctx);
  }
  const forwarded=new Request(req);
  if(!req.cf)forwarded.headers.delete('cf-connecting-ip');
  return stubFor(env.GAME_STORE,'dice-cube-game-v1').fetch(forwarded);
 }}};
}
