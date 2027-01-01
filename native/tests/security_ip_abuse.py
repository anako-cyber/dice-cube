"""Local test of explicit trusted loopback tunnel mode, using documentation IPs."""
import os,socket,subprocess,time,urllib.request,urllib.error,json,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
p=subprocess.Popen([str(root/'target/debug/ular-tangga-v3')],env={**os.environ,'BIND':f'127.0.0.1:{port}','DICE_TRUST_CLOUDFLARE_PROXY':'1'},stdout=subprocess.DEVNULL)
base=f'http://127.0.0.1:{port}'
def get(ip):
 try:
  with urllib.request.urlopen(urllib.request.Request(base+'/api/config',headers={'CF-Connecting-IP':ip,'X-Forwarded-For':'203.0.113.88'}),timeout=2) as r:return r.status,json.load(r)
 except urllib.error.HTTPError as e:return e.code,json.load(e)
try:
 for _ in range(60):
  try:urllib.request.urlopen(base+'/health',timeout=.2).close();break
  except Exception:time.sleep(.05)
 banned=False
 for _ in range(450):
  status,data=get('203.0.113.10')
  if status==429 and data.get('retryAfter',0)>=50:banned=True;break
  assert status in (200,429),(status,data)
 assert banned
 assert get('203.0.113.11')[0]==200
 assert get('203.0.113.10')[0]==429
 print('PASS trusted tunnel excessive IP traffic blocked; unrelated IP unaffected; forwarding header ignored')
finally:p.terminate();p.wait(timeout=5)
