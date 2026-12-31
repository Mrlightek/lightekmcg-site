"""Exercise actual Look & Cast local generation controls in the test browser.

Synthetic startup states test the UI admission contract, not native inference.
No real generation request or external service is invoked here.
"""
import functools
import http.server
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class Fixture(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/__admission__':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(b'<!doctype html><body></body>')
            return
        super().do_GET()

def run():
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0),
        functools.partial(Fixture, directory=str(ROOT / 'web')))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,
                                        args=['--no-sandbox'])
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/__admission__')
            page.evaluate("""async () => {
                window.webkit={messageHandlers:{saveFile:{},liiProbeSettings:{postMessage(){}}}};
                window.lightekAppState={liiStartup:{status:'blocked',message:'Missing local model'}};
                window.testCalls=0;
                const host=document.createElement('details');host.open=true;document.body.append(host);
                const {illustrationPanel}=await import('/illustration.mjs');
                window.panel=illustrationPanel(host,{studio:{localImage(){window.testCalls++;throw Error('Unexpected generation');}},
                    photo:()=>null,name:()=>'',direction:()=>({}),commit:()=>{},label:()=>{},flat:()=>null,workspace:true});
                window.panel.fullBody();
            }""")
            assert page.locator('[data-generate]').is_disabled()
            assert page.locator('[data-size]').input_value() == '512x768'
            assert page.locator('[data-steps]').input_value() == '24'
            assert page.locator('[data-size]').is_disabled()
            page.locator('input[type=file]').first.set_input_files(
                {'name':'bad.txt','mimeType':'text/plain','buffer':b'not an image'})
            page.wait_for_function("!window.panel.busy()")
            assert page.locator('[data-generate]').is_disabled()
            assert page.locator('[data-size]').is_disabled()
            page.evaluate("""() => {
                window.lightekAppState.liiStartup={status:'ready',code:'ARTIFACT_VERIFIED',
                    probeDigest:'a'.repeat(64),peakRSSBytes:4*1024**3,size:'512x768',maxSteps:24};
                window.dispatchEvent(new Event('lightek-app-state'));
            }""")
            assert page.locator('[data-generate]').is_enabled()
            page.evaluate("""() => {
                window.lightekAppState.liiStartup={status:'blocked'};
                window.dispatchEvent(new Event('lightek-app-state'));
            }""")
            assert page.locator('[data-generate]').is_disabled()
            assert page.evaluate('window.testCalls') == 0
            browser.close()
    finally:
        server.shutdown()

if __name__ == '__main__':
    run()
    print('PASS real illustration controls: full body, failed import, readiness and locked unverified actions')
