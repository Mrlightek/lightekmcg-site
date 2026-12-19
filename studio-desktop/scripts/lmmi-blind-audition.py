#!/usr/bin/env python3
"""Build a private, randomized human listening trial using the current corpus renderer."""
import argparse
import fcntl
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile
import unicodedata
import wave
import numpy as np

HERE = Path(__file__).resolve().parent
FAMILIES = ("male", "female")
CONDITIONS = ("baseline", "immersion")
LANGS = {"en-TT", "en-JM", "en-DM", "ht-native", "jam-native", "kweyol-dm-native"}

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def normal_text(text):
    return " ".join(re.findall(r"\w+", unicodedata.normalize("NFC", text).casefold()))

def validate_plan(plan):
    if not isinstance(plan, dict) or set(plan) != {"variety", "prompts"} or plan["variety"] not in LANGS:
        raise ValueError("Select one supported variety and prompts")
    prompts = plan["prompts"]
    if not isinstance(prompts, list) or not 3 <= len(prompts) <= 12:
        raise ValueError("Use 3–12 novel prompts")
    ids, texts = set(), set()
    for p in prompts:
        if not isinstance(p, dict) or set(p) != {"id", "text", "variants"}:
            raise ValueError("Each prompt requires id, text and variants")
        code, text, variants = p["id"], p["text"], p["variants"]
        if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", code) or code in ids:
            raise ValueError("Invalid or duplicate prompt ID")
        if not isinstance(variants, list) or len(variants) > 8 or not all(isinstance(v, str) and 0 < len(v) <= 240 and normal_text(v) for v in [text, *variants]):
            raise ValueError("Invalid prompt or spelling variants")
        if normal_text(text) in texts:
            raise ValueError("Duplicate spoken prompt")
        ids.add(code); texts.add(normal_text(text))
    return plan

def read_pcm(path):
    if path.stat().st_size > 800_000:
        raise ValueError("Audition too long")
    with wave.open(str(path), "rb") as w:
        n = w.getnframes()
        if w.getnchannels() != 1 or w.getsampwidth() != 2 or w.getframerate() != 24000 or not 0 < n <= 384000:
            raise ValueError("Expected bounded 24 kHz mono PCM16 audition")
        raw = w.readframes(n)
    if len(raw) != 2*n:
        raise ValueError("Truncated audition")
    x = np.frombuffer(raw, dtype="<i2").astype(float) / 32768
    if np.max(abs(x)) >= .999 or np.sqrt(np.mean(x*x)) < .003:
        raise ValueError("Clipped or near-silent audition")
    return x

def match_gain(signals):
    # Full-file RMS (including internal pauses), common target, never clip/limit.
    # This is not perceived loudness normalization.
    rms = [float(np.sqrt(np.mean(x*x))) for x in signals]
    target = min(.08, *(r*.95/float(np.max(abs(x))) for r,x in zip(rms,signals)))
    if not math.isfinite(target) or target < .003:
        raise ValueError("Cannot match gains safely")
    return target, [x*(target/r) for r,x in zip(rms,signals)]

def write_pcm(path, x):
    with wave.open(str(path), "wb") as w:
        w.setparams((1,2,24000,0,"NONE","not compressed"))
        w.writeframes(np.round(x*32767).astype("<i2").tobytes())

def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+"\n", encoding="utf-8")
    path.chmod(0o600)

def receipt(path, condition):
    r = json.loads(Path(str(path)+".receipt.json").read_text())
    a = r["plan"]["acousticGenerator"]
    if r.get("founder_acceptance") is not False or a.get("evidence") != "reviewed_speech" or a.get("acceptance") != "research_only":
        raise ValueError("No reviewed-speech research receipt")
    cover = a["immersionCoverage"]
    if not isinstance(cover,list) or len(cover)!=1:
        raise ValueError("Expected single-variety coverage")
    c = cover[0]
    applied = c["matchedTiming"]+c["learnedBoundaries"]
    if (condition in ("immersion","candidate") and (applied<=0 or c["evidence"]!="reviewed_speech")) or (condition=="baseline" and (applied!=0 or c["evidence"]!="no_immersion_model")):
        raise ValueError("Incorrect experimental condition")
    return r

def make_html(ids):
    # Only random IDs are embedded. Never place expected words or voice/condition labels here.
    return """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lightek • Voice listening review</title><style>
body{background:#101a29;color:#e4eefb;font:16px system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 18px}h1{color:#64d9ff}section{border:1px solid #35526f;border-radius:12px;padding:20px;margin:16px 0}label{display:block;margin-top:12px}textarea,input,select{font:inherit;color:inherit;background:#18283c;border:1px solid #6084a6;border-radius:6px;padding:8px}textarea{width:95%;min-height:65px}audio{width:100%}button{background:#64d9ff;color:#102639;border:0;border-radius:8px;padding:12px 18px;font:inherit;font-weight:bold}small{color:#b0c5d9}
</style><h1>Voice listening review</h1><p>Listen to each clip. Transcribe what you hear without guessing; leave the transcript empty only if nothing is intelligible. Rate each dimension from 1 (poor) to 5 (excellent). Submit one review only.</p>
<form id="form"><label>Anonymous listener code <input id="listener" required pattern="[A-Za-z0-9_-]{1,80}" maxlength="80"></label><div id="trials"></div><button>Save review JSON</button></form><p id="status" role="status"></p>
<script>
const ids = """+json.dumps(ids)+""";
const keys = ["intelligibility","naturalness","regional_credibility","continuity"];
const names = ["Intelligibility","Naturalness","Regional credibility","Continuity"];
const root=document.getElementById("trials");
ids.forEach((id,i)=>{
 const s=document.createElement("section");
 const h=document.createElement("h2");h.textContent="Clip "+(i+1);s.append(h);
 const a=document.createElement("audio");a.controls=true;a.preload="none";a.src=id+".wav";s.append(a);
 const l=document.createElement("label");l.textContent="What did you hear?";const t=document.createElement("textarea");t.id=id+"_text";t.maxLength=2000;l.append(t);s.append(l);
 keys.forEach((key,j)=>{const l=document.createElement("label");l.textContent=names[j]+" ";const sel=document.createElement("select");sel.id=id+"_"+key;sel.required=true;sel.add(new Option("Choose",""));for(let n=1;n<=5;n++)sel.add(new Option(String(n),String(n)));l.append(sel);s.append(l);});
 root.append(s);
});
document.getElementById("form").addEventListener("submit",event=>{
 event.preventDefault();const code=document.getElementById("listener").value;
 const rows=ids.map(id=>{const r={trial_id:id,listener_id:code,transcript:document.getElementById(id+"_text").value};keys.forEach(k=>r[k]=Number(document.getElementById(id+"_"+k).value));return r;});
 const link=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}));link.href=url;link.download="review-"+code+".json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);document.getElementById("status").textContent="Return your saved JSON to the review coordinator.";
});
</script></html>"""

def build(corpus, plan, *, render=None, alternative_model=None):
    validate_plan(plan)
    if corpus.evidence != "reviewed_speech":
        raise ValueError("Synthetic fixtures cannot enter a human listening trial")
    lang=plan["variety"]; root=corpus.root
    model=root/(lang+"-model.json")
    record=corpus.state["training"].get(lang,{})
    if record.get("status")!="research_model" or not model.is_file() or digest(model)!=record.get("model_sha256"):
        raise ValueError("No current trained research model for this variety")
    model_sha=digest(model)
    fitted=json.loads(model.read_text())
    if fitted.get("evidence")!="reviewed_speech" or fitted.get("acceptance")!="research_only":
        raise ValueError("Expected a reviewed-speech research model")
    registry_sha=digest(corpus.state_path)
    comparison="candidate" if alternative_model is not None else "baseline"
    alternate=Path(alternative_model) if alternative_model is not None else model
    alternate_sha=digest(alternate)
    if alternative_model is not None:
        alternative=json.loads(alternate.read_text())
        if alternative.get("evidence")!="reviewed_speech" or alternative.get("corpus_sha256")!=fitted["corpus_sha256"]:
            raise ValueError("Candidate must use the same reviewed corpus")
    for prompt in plan["prompts"]:
        if any(c["language"]==lang and normal_text(c["text"])==normal_text(prompt["text"]) for c in corpus.state["clips"].values()):
            raise ValueError("Prompt repeats a corpus transcript")
    auditions=root/"auditions";auditions.mkdir(mode=0o700,exist_ok=True)
    destination=auditions/("blind-"+secrets.token_hex(16))
    raw_folders=[]
    def render_cli(req,out):
        subprocess.run(["node",str(HERE/"lmmi-render-acoustic.mjs"),str(alternate),str(req),str(out)],check=True,capture_output=True,timeout=120)
    render=render or render_cli
    with tempfile.TemporaryDirectory(dir=auditions,prefix=".blind-work-") as tmp:
        stage=Path(tmp)/"packet";stage.mkdir(mode=0o700)
        listener=stage/"listener";listener.mkdir(mode=0o700)
        private=stage/"private";private.mkdir(mode=0o700)
        metadata=[]; signals=[]; records=[]
        try:
            for prompt in plan["prompts"]:
                result=corpus.audition(lang,prompt["text"])
                folder=auditions/result["folder"];raw_folders.append(folder)
                for family in FAMILIES:
                    source=folder/(family+".wav")
                    request=folder/(family+".json")
                    req=json.loads(request.read_text())
                    if req.get("requireLearnedImmersion") is not True or req.get("requireLearnedTransitions") is not True or req.get("requireLearnedConversation") is not True:
                        raise ValueError("Weak learned audition request")
                    baseline_req=dict(req) if alternative_model is not None else {**req,"requireLearnedImmersion":False,"useImmersion":False}
                    baseline=folder/(family+"-baseline.wav")
                    br=folder/(family+"-baseline.json");write_json(br,baseline_req);render(br,baseline)
                    pair={condition:receipt(path,condition) for condition,path in [(comparison,baseline),("immersion",source)]}
                    if (not pair[comparison]["voiceIdentity"] or pair[comparison]["voiceIdentity"]!=pair["immersion"]["voiceIdentity"]
                        or any(r["corpus_sha256"]!=fitted["corpus_sha256"] for r in pair.values())
                        or pair[comparison]["plan"]["acousticGenerator"]["seed"]!=pair["immersion"]["plan"]["acousticGenerator"]["seed"]
                        or any(normal_text(r["plan"]["text"])!=normal_text(prompt["text"]) for r in pair.values())):
                        raise ValueError("Unmatched identity or corpus")
                    for condition,path in [(comparison,baseline),("immersion",source)]:
                        tid="t"+secrets.token_hex(12)
                        metadata.append(dict(trial_id=tid,variety=lang,voice=family,condition=condition,prompt_id=prompt["id"],references=[prompt["text"],*prompt["variants"]]))
                        signals.append(read_pcm(path))
                        records.append(dict(trial_id=tid,raw_sha256=digest(path),renderer_receipt=pair[condition]))
            if digest(model)!=model_sha or digest(alternate)!=alternate_sha or digest(corpus.state_path)!=registry_sha:
                raise ValueError("Corpus/model changed during review generation")
            target, outputs=match_gain(signals)
            for m,x,r in zip(metadata,outputs,records):
                path=listener/(m["trial_id"]+".wav");write_pcm(path,x);path.chmod(0o600)
                r["listener_sha256"]=digest(path)
            ids=[m["trial_id"] for m in metadata];secrets.SystemRandom().shuffle(ids)
            page=listener/"index.html";page.write_text(make_html(ids),encoding="utf-8");page.chmod(0o600)
            write_json(private/"manifest.json",metadata)
            if alternative_model is not None:
                shutil.copyfile(alternate,private/"candidate-model.json")
                (private/"candidate-model.json").chmod(0o600)
            write_json(private/"receipt.json",dict(candidate_model_sha256=alternate_sha if alternative_model is not None else None,model_sha256=model_sha,registry_sha256=registry_sha,rms_target=target,
                       manifest_sha256=digest(private/"manifest.json"),trials=records,founder_acceptance=False,release_authorized=False))
            stage.rename(destination)
        finally:
            for folder in raw_folders: shutil.rmtree(folder,ignore_errors=True)
    return destination

def checked_packet(folder, response_paths, root):
    """Only score a current locally retained packet; external copies cannot be revoked."""
    folder=Path(folder).resolve();root=Path(root).resolve()
    if folder.parent!=root/"auditions" or not re.fullmatch(r"blind-[a-f0-9]{32}",folder.name):
        raise ValueError("Choose a local blind audition packet")
    private=folder/"private";r=json.loads((private/"receipt.json").read_text())
    manifest_path=private/"manifest.json";manifest=json.loads(manifest_path.read_text())
    if digest(manifest_path)!=r["manifest_sha256"] or digest(root/"registry.json")!=r["registry_sha256"]:
        raise ValueError("Trial references or corpus changed")
    langs={t["variety"] for t in manifest}
    if len(langs)!=1 or not langs<=LANGS or digest(root/(next(iter(langs))+"-model.json"))!=r["model_sha256"]:
        raise ValueError("Trial model changed")
    if r.get("candidate_model_sha256") is not None and digest(private/"candidate-model.json")!=r["candidate_model_sha256"]:
        raise ValueError("Candidate model changed")
    files={t["trial_id"]:t["listener_sha256"] for t in r["trials"]}
    if set(files)!={t["trial_id"] for t in manifest}:
        raise ValueError("Trial receipt and manifest disagree")
    for tid,h in files.items():
        if not re.fullmatch(r"t[a-f0-9]{24}",tid) or digest(folder/"listener"/(tid+".wav"))!=h:
            raise ValueError("Trial audio changed")
    responses=[]
    for path in response_paths:
        data=json.loads(Path(path).read_text())
        if not isinstance(data,list):raise ValueError("Expected response array")
        responses.extend(data)
    spec=importlib.util.spec_from_file_location("scorer",HERE/"lmmi-listening-review.py")
    scorer=importlib.util.module_from_spec(spec);spec.loader.exec_module(scorer)
    scores=scorer.score(manifest,responses)
    return manifest,responses,r,scores

def score_packet(folder,response_paths,root):
    return checked_packet(folder,response_paths,root)[3]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("plan",type=Path,help="Prompt plan JSON, or packet path with --score")
    p.add_argument("--score",nargs="+",type=Path,help="Score saved listener response JSON files")
    p.add_argument("--corpus",type=Path,default=Path.home()/"Library/Application Support/Lightek/VoiceCorpus")
    a=p.parse_args()
    root=a.corpus.expanduser().resolve()
    if not (root/"registry.json").is_file():p.error("No existing corpus registry")
    with (root/".lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:p.error("Stop the corpus server before preparing a trial")
        if a.score:
            print(json.dumps(score_packet(a.plan,a.score,root),indent=2,ensure_ascii=False,allow_nan=False));return
        plan=validate_plan(json.loads(a.plan.read_text()))
        spec=importlib.util.spec_from_file_location("corpus",HERE/"lmmi-caribbean-corpus.py")
        core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)
        folder=build(core.Corpus(root),plan)
    print("Private trial:",folder)
    print("Share ONLY listener/; keep private/ confidential. Open listener/index.html in a browser.")

if __name__=="__main__":main()
