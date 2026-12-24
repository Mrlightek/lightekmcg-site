"""Contract checks plus optional actual local inference. No simulated output is
ever counted as a model/visual acceptance result."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import tempfile
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film import cinematic_pack as pack, lii, lii_setup


class PackTests(unittest.TestCase):
    def test_requires_explicit_terms(self):
        with self.assertRaisesRegex(ValueError,"accept"):
            pack.install(accepted=False)
        with self.assertRaises(ValueError):
            pack.act({"action":"install","acceptLicense":False})
        with self.assertRaises(ValueError):
            pack.act({"action":"status","url":"https://example.com"})

    def test_missing_pack_never_falls_back(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertFalse(pack.status(d)["ready"])
            with self.assertRaisesRegex(ValueError,"not verified"):
                lii.generate(dict(provider=pack.ID,prompt="portrait",size="256x320",steps=4,seed=42),Path(d))
            for bad in ["cloud","sdxl","unknown"]:
                with self.assertRaisesRegex(ValueError,"Unsupported"):
                    lii.generate(dict(provider=bad,prompt="portrait",size="256x320",steps=4,seed=42),Path(d))
            with self.assertRaises(ValueError):
                lii.generate(dict(provider=pack.ID,prompt="portrait",size="256x320",steps=4,seed=42),Path(d),recipe=True)

    def test_verified_files_are_required(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);cli=p/"sd-cli";cli.write_bytes(b"contract only");cli.chmod(0o700)
            rel="model.safetensors";f=p/"model"/rel;f.parent.mkdir();f.write_bytes(b"contract only")
            info=("",rel,f.stat().st_size,lii.digest(f))
            cfg=dict(model=pack.MODEL,engine=lii.digest(cli),revision=lii_setup.REVISION,hubRevision=pack.REVISION)
            (p/"install.json").write_text(json.dumps(cfg))
            with patch.object(pack,"FILES",(info,)):
                pack._configuration(p,probe=True)
                with self.assertRaisesRegex(ValueError,"not verified"):
                    pack._configuration(p) # no actual probe receipt
                f.write_bytes(b"changed bytes")
                with self.assertRaisesRegex(ValueError,"not verified"):
                    pack._configuration(p,probe=True)

    def test_manifests_not_unverified_models(self):
        self.assertEqual(len(pack.FILES),3)
        self.assertEqual(sum(f[2] for f in pack.FILES),2132604798)
        self.assertIn("quantized SDXL",pack.CANDIDATES)
        self.assertTrue(all(len(f[3])==64 and f[0].endswith("fp16.safetensors") for f in pack.FILES))


def live(out, reference=None, *, steps=8, redraw=32, seed=27804, prompt=None):
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    cfg,_,_=pack.runtime()
    if reference:
        from PIL import Image
        import io
        im=Image.open(reference).convert("RGBA")
        im.thumbnail((480,720),Image.Resampling.LANCZOS)
        canvas=Image.new("RGB",(512,768),(112,118,126))
        canvas.paste(im,((512-im.width)//2,(768-im.height)//2),im)
        buf=io.BytesIO();canvas.save(buf,"PNG")
        ref=lii.PREFIX+base64.b64encode(buf.getvalue()).decode()
    else:ref=None
    req=dict(provider=pack.ID,prompt=prompt or "one elegant Black Caribbean adult chibi woman, warm brown skin, expressive brown eyes, sculpted honey blonde side parted S curls, black and gold leaf motif sequined dress, gold hoop earrings and sandals, full body upright arms visible, intricately detailed cinematic illustration, plain gray studio background",size="512x768",steps=steps,seed=seed)
    if ref:req.update(reference=ref,finish="wdd-full",redraw=redraw)
    (out/"request.json").write_text(json.dumps({k:v for k,v in req.items() if k!="reference"}|{"referenceFileSHA256":hashlib.sha256(Path(reference).read_bytes()).hexdigest() if reference else None},indent=2))
    result=lii.generate(req)
    raw=base64.b64decode(result["art"].split(",",1)[1]);receipt=result["receipt"]
    assert hashlib.sha256(raw).hexdigest()==receipt["sha256"] and receipt["model"]==cfg["model"] and receipt["provider"]==pack.ID
    (out/"generated.png").write_bytes(raw)
    (out/"generation-receipt.json").write_text(json.dumps(dict(receipt,artistReview="pending",reference=bool(ref)),indent=2))
    print(json.dumps(receipt))


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--live",type=Path,help="Generate actual character into a directory")
    p.add_argument("--reference",type=Path)
    p.add_argument("--steps",type=int,default=8);p.add_argument("--redraw",type=int,default=32);p.add_argument("--seed",type=int,default=27804);p.add_argument("--prompt")
    a=p.parse_args()
    if a.live:live(a.live,a.reference,steps=a.steps,redraw=a.redraw,seed=a.seed,prompt=a.prompt)
    else:unittest.main(argv=[sys.argv[0]])
