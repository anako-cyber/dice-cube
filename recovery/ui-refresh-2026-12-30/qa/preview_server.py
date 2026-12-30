from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import sys, json, time
root=Path(__file__).parent/sys.argv[1]
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*args,**kw): super().__init__(*args,directory=str(root),**kw)
 def do_GET(self):
  if self.path.split('?')[0]=='/api/config':
   data=(Path(__file__).parent/'api_config.json').read_bytes();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
  if self.path.split('?')[0]=='/health': self.path='/health'
  super().do_GET()
 def do_POST(self):
  self.rfile.read(int(self.headers.get('Content-Length',0))); time.sleep(.85)
  body=json.dumps({'error':'Preview offline • aksi server nyata tidak dikirim.'}).encode()
  self.send_response(503);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
ThreadingHTTPServer(('127.0.0.1',int(sys.argv[2])),Handler).serve_forever()
