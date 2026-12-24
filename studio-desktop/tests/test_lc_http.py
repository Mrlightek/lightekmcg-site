"""Loopback-only HTTP regression: approved manual adapter, no real model."""
import json
import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from unittest.mock import patch
import studio
from film import lii

class Tests(unittest.TestCase):
    def test_timeout_configuration(self):
        for raw,expected in [("3600",3600),("99",1800),("99999",7200),("invalid",3600)]:
            with patch.dict("os.environ",{"LIGHTEK_LII_TIMEOUT_SECONDS":raw}):
                self.assertEqual(lii.generation_timeout(),expected)

    def test_denied_post_and_missing_get_return_json(self):
        with ThreadingHTTPServer(("127.0.0.1",0),studio.StudioHandler) as server:
            t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
            try:
                port=server.server_port
                c=HTTPConnection("127.0.0.1",port,timeout=5)
                headers={"Host":f"127.0.0.1:{port}","Origin":f"http://127.0.0.1:{port}","X-Studio-Token":studio.TOKEN}
                with patch("film.lii.generate",side_effect=AssertionError("live dispatch bypass")):
                    c.request("POST","/api/lii/generate",body="{}",headers=headers)
                    response=c.getresponse();self.assertEqual(response.status,409)
                    self.assertEqual(response.getheader("Content-Type"),"application/json")
                    self.assertEqual("LII_PERMISSION",json.loads(response.read())["code"])
                c.close()
                c=HTTPConnection("127.0.0.1",port,timeout=5)
                with patch("film.image_studio.manual_preview") as adapter:
                    c.request("POST","/api/lii/generate",body="{}",headers=dict(headers,**{"X-Studio-Token":"invalid"}))
                    response=c.getresponse();self.assertEqual(response.status,403);response.read()
                    adapter.assert_not_called()
                c.close()
                c=HTTPConnection("127.0.0.1",port,timeout=5)
                request=dict(prompt="synthetic",size="256x320",steps=4,seed=42,mode="manual",confirmed=True,consent="local-review-once")
                # This only verifies adapter routing; separate vault tests exercise the real adapter.
                fixture=dict(art="fixture",receipt={"sha256":"a"*64},verification={"status":"artifact_verified"})
                with patch("film.image_studio.manual_preview",return_value=fixture) as adapter:
                    c.request("POST","/api/lii/generate",body=json.dumps(request),headers=headers)
                    response=c.getresponse();self.assertEqual(response.status,200)
                    self.assertEqual(json.loads(response.read()),fixture)
                    adapter.assert_called_once_with(request)
                c.close()
                c=HTTPConnection("127.0.0.1",port,timeout=5)
                c.request("GET","/api/lii/generate",headers=headers)
                response=c.getresponse();self.assertEqual(response.status,404)
                self.assertEqual(response.getheader("Content-Type"),"application/json")
                self.assertIn("error",json.loads(response.read()))
                c.close()
            finally:
                server.shutdown();t.join()
if __name__=="__main__":unittest.main()
