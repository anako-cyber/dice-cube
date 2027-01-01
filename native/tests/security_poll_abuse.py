"""Local-only API abuse regression. Never point at production."""
import json,sys,time,urllib.request,urllib.error,uuid
base=sys.argv[1];assert base.startswith('http://127.0.0.1:')
def req(path,body=None,token=None,expected=None,headers=None):
 h={'Accept':'application/json',**(headers or {})}
 if token:h['Authorization']='Bearer '+token
 if body is not None:h['Content-Type']='application/json'
 r=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),headers=h)
 try:
  with urllib.request.urlopen(r,timeout=4) as f:status=f.status;data=json.load(f)
 except urllib.error.HTTPError as e:status=e.code;data=json.load(e)
 if expected is not None:assert status==expected,(path,status,expected,data)
 return status,data
_,cfg=req('/api/config',expected=200)
def profile(i):return {'nickname':'Guard Test '+str(i),'avatar':cfg['avatars'][i],'color':cfg['colors'][i],'shape':cfg['shapes'][i]}
settings={'mode':'classic','maxPlayers':2,'hardcore':False,'tacticalInventory':False,'bombLanding':False,'bombLandingLimit':10,'bots':0,'tempo':'fast','turnOrder':'join'}
_,a=req('/api/rooms',{'profile':profile(0),'settings':settings,'mapId':'emerald-meadow'},expected=200)
code=a['code'];_,b=req('/api/join/'+code,{'profile':profile(1)},expected=200)
path='/api/state/'+code
def action(p,action,s,expected):return req('/api/action/'+code,{'actionId':uuid.uuid4().hex,'matchId':s['matchId'],'version':s['version'],'action':action},p['token'],expected=expected)
try:
 # Valid player B can poll normally, even sharing the same connection.
 for _ in range(10):req(path,token=b['token'],expected=200);time.sleep(.15)
 # Invalid tokens, forwarded headers and deliberate repeated requests cannot
 # attribute a violation to another actual player.
 for _ in range(5):req(path,token='0'*32,expected=401,headers={'cf-connecting-ip':'203.0.113.47','x-forwarded-for':'203.0.113.48'})
 state=req(path,token=a['token'],expected=200)[1]['state']
 blocked=None
 for _ in range(90):
  status,data=req(path+'?since='+str(state['version']),token=a['token'])
  if status==429 and data.get('retryAfter',0)>=50:blocked=data;break
 assert blocked, 'rapid repeated polling must trigger a temporary session cooldown'
 st=req(path,token=b['token'],expected=200)[1]['state']
 action(a,{'type':'start'},st,429)
 action(b,{'type':'ready','ready':True},st,200)
 # Repeated requests do not extend a ban indefinitely.
 time.sleep(1.1)
 _,r=req(path,token=a['token'],expected=429);assert r['retryAfter']<blocked['retryAfter']
 print('PASS abuse cooldown, token spoof ignored, other player unaffected, gameplay action blocked')
finally:
 # Leaving remains available to the blocked session.
 st=req(path,token=b['token'],expected=200)[1]['state']
 action(a,{'type':'leave'},st,200)
 st=req(path,token=b['token'],expected=200)[1]['state']
 action(b,{'type':'leave'},st,200)
 req(path,token=b['token'],expected=404)
 print('PASS leave allowed during cooldown, room cleaned')
