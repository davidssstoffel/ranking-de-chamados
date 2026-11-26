# Imita a API REST do Upstash Redis (POST com ["CMD", ...]) — só SET/GET.
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
DATA = {}
COUNT = {"n": 0}
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        if self.headers.get("Authorization") != "Bearer token-teste":
            self.send_response(401); self.end_headers(); return
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        COUNT["n"] += 1
        cmd = body[0].upper()
        res = None
        if cmd == "SET": DATA[body[1]] = body[2]; res = "OK"
        elif cmd == "GET": res = DATA.get(body[1])
        out = json.dumps({"result": res}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(out)
    def do_GET(self):
        out = json.dumps({"commands": COUNT["n"]}).encode()
        self.send_response(200); self.end_headers(); self.wfile.write(out)
HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
