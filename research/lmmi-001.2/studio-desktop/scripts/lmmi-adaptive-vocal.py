#!/usr/bin/env python3
"""Bounded feedback-guided correction of reviewed conversational overlays."""
import argparse
import copy
import fcntl
import importlib.util
import json
from pathlib import Path
import statistics
import tempfile

HERE=Path(__file__).resolve().parent
def load(name):
    spec=importlib.util.spec_from_file_location(name,HERE/name)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
b=load("lmmi-blind-audition.py")
s=load("lmmi-listening-review.py")
METRICS=("wer",*s.RATINGS)

def wer(refs,heard):
    hyp=s.tokenise(heard)
    return min(s.edits(ref,hyp)/len(ref) for ref in map(s.tokenise,refs))

def paired(manifest,responses,left,right):
    """Matched listener and prompt evidence. Positive deltas mean right is better."""
    s.score(manifest,responses)
    langs={t["variety"] for t in manifest}
    if len(langs)!=1 or not langs<=b.LANGS:raise ValueError("Use one supported variety")
    trials={ (t["prompt_id"],t["voice"],t["condition"]):t for t in manifest}
    prompts=sorted({t["prompt_id"] for t in manifest})
    expected={(p,v,c) for p in prompts for v in b.FAMILIES for c in (left,right)}
    if set(trials)!=expected or len(prompts)<3:raise ValueError("Incomplete paired trial")
    for p in prompts:
        if len({tuple(trials[p,v,c]["references"]) for v in b.FAMILIES for c in (left,right)})!=1:
            raise ValueError("Unmatched prompt references")
    rows={t["trial_id"]:{} for t in manifest}
    for r in responses:rows[r["trial_id"]][r["listener_id"]]=r
    listeners=set.intersection(*(set(x) for x in rows.values()))
    if len(listeners)<5:raise ValueError("At least five complete paired listeners required")
    deltas={}
    for p in prompts:
        for v in b.FAMILIES:
            a,z=trials[p,v,left],trials[p,v,right]
            per=[]
            for listener in sorted(listeners):
                x,y=rows[a["trial_id"]][listener],rows[z["trial_id"]][listener]
                per.append({"wer":wer(a["references"],x["transcript"])-wer(z["references"],y["transcript"]),
                            **{k:y[k]-x[k] for k in s.RATINGS}})
            deltas[p,v]={k:statistics.median(d[k] for d in per) for k in METRICS}
    return next(iter(langs)),prompts,listeners,trials,deltas

def during(segments,overlay):
    """Reconstruct the same keys used by the renderer's immersion overlay."""
    result=set()
    for i,x in enumerate(segments):
        if x["phone"]=="REST":continue
        prev=segments[i-1]["phone"] if i else "#"
        nxt=segments[i+1]["phone"] if i+1<len(segments) else "#"
        k="|".join((prev,x["phone"],str(x["stress"]),nxt))
        if k in overlay["timing"]:result.add(("timing",k))
        k=x["phone"]+">"+nxt
        if nxt not in ("REST","#") and k in overlay["boundaries"]:result.add(("boundaries",k))
    return result

def propose(manifest,responses,receipt,model):
    lang,prompts,listeners,trials,deltas=paired(manifest,responses,"baseline","immersion")
    if model.get("evidence")!="reviewed_speech" or model.get("acceptance")!="research_only":
        raise ValueError("Reviewed acoustic research model required")
    overlay=model["immersion"]["languages"][lang]
    by_id={r["trial_id"]:r["renderer_receipt"] for r in receipt["trials"]}
    used={}
    for p in prompts:
        vo=[]
        for v in b.FAMILIES:
            r=by_id[trials[p,v,"immersion"]["trial_id"]]
            a=r["plan"]["acousticGenerator"]
            if a["language"]!=lang or a["evidence"]!="reviewed_speech" or r["corpus_sha256"]!=model["corpus_sha256"]:
                raise ValueError("Mismatched reviewed receipt")
            vo.append(during(r["plan"]["segments"],overlay))
        if vo[0]!=vo[1]:raise ValueError("Voices disagree on applied context")
        used[p]=vo[0]
    # Conservative association: both voices get worse on WER or naturalness.
    bad={p for p in prompts if all(deltas[p,v]["wer"]<=-.10 or deltas[p,v]["naturalness"]<=-1 for v in b.FAMILIES)}
    controls=set(prompts)-bad
    report={"variety":lang,"status":"no_supported_correction","bad_prompts":sorted(bad),
            "complete_listeners":len(listeners),"prompt_deltas":[{"prompt_id":p,"voice":v,**deltas[p,v]} for p in prompts for v in b.FAMILIES],
            "founder_acceptance":False,"release_authorized":False}
    if len(bad)<2 or not controls:return report,None
    candidates=set.union(*(used[p] for p in bad))
    ranked=[]
    for key in candidates:
        affected={p for p in prompts if key in used[p]}
        if len(affected)>=2 and affected<=bad and all(len(used[p])>1 for p in affected):
            ranked.append((-len(affected),key,sorted(affected)))
    if not ranked:return report,None
    ranked.sort()
    # Do not arbitrarily choose among equally supported correlates.
    if len(ranked)>1 and ranked[0][0]==ranked[1][0]:return report,None
    _,(kind,key),affected=ranked[0]
    revised=copy.deepcopy(model)
    del revised["immersion"]["languages"][lang][kind][key]
    report.update(status="candidate_requires_validation",correction={"kind":kind,"key":key,"affected_prompts":affected},
                  discovery_listener_ids=sorted({r["listener_id"] for r in responses}),
                  discovery_texts=sorted({b.normal_text(t["references"][0]) for t in manifest}))
    return report,revised

def verify_independence(report,manifest,responses):
    if {r["listener_id"] for r in responses}&set(report["discovery_listener_ids"]):
        raise ValueError("Use fresh listeners for validation")
    if {b.normal_text(t["references"][0]) for t in manifest}&set(report["discovery_texts"]):
        raise ValueError("Use fresh prompts for validation")

def evaluate(report,manifest,responses,receipt,model):
    verify_independence(report,manifest,responses)
    lang,prompts,listeners,trials,deltas=paired(manifest,responses,"immersion","candidate")
    if lang!=report["variety"]:raise ValueError("Validation variety changed")
    overlay=model["immersion"]["languages"][lang]
    k=report["correction"];target=(k["kind"],k["key"])
    by_id={r["trial_id"]:r for r in receipt["trials"]}
    affected=set()
    for p in prompts:
        hits=[]
        for v in b.FAMILIES:
            a=by_id[trials[p,v,"immersion"]["trial_id"]];z=by_id[trials[p,v,"candidate"]["trial_id"]]
            hit=target in during(a["renderer_receipt"]["plan"]["segments"],overlay)
            if hit and a["raw_sha256"]==z["raw_sha256"]:raise ValueError("Affected candidate output did not change")
            if not hit and a["raw_sha256"]!=z["raw_sha256"]:raise ValueError("Unaffected candidate output unexpectedly changed")
            hits.append(hit)
        if hits[0]!=hits[1]:raise ValueError("Mismatched affected prompt")
        if hits[0]:affected.add(p)
    sufficient=len(affected)>=2 and len(affected)<len(prompts)
    # No median regression on any prompt/voice/dimension. Each voice must improve
    # either WER or naturalness on at least two affected fresh prompts.
    safe=all(d>=-1e-9 for row in deltas.values() for d in row.values())
    improves=all(sum(deltas[p,v]["wer"]>=.10 or deltas[p,v]["naturalness"]>=1 for p in affected)>=2 for v in b.FAMILIES)
    status="research_candidate_preferred" if sufficient and safe and improves else "retain_current"
    return {"status":status,"complete_listeners":len(listeners),"affected_prompts":sorted(affected),
            "prompt_deltas":[{"prompt_id":p,"voice":v,**deltas[p,v]} for p in prompts for v in b.FAMILIES],
            "founder_acceptance":False,"release_authorized":False}

def core(root):
    return load("lmmi-caribbean-corpus.py").Corpus(root)

def read_candidate(discovery,root):
    discovery=Path(discovery).resolve()
    if discovery.parent!=root/"auditions" or not discovery.name.startswith("blind-"):
        raise ValueError("Choose a local discovery packet")
    p=discovery/"private";r=json.loads((p/"adaptive-proposal.json").read_text())
    candidate=p/"adaptive-candidate.json"
    if r["variety"] not in b.LANGS or r["status"]!="candidate_requires_validation" or b.digest(candidate)!=r["candidate_sha256"] or b.digest(root/"registry.json")!=r["registry_sha256"] or b.digest(root/(r["variety"]+"-model.json"))!=r["model_sha256"]:
        raise ValueError("Stale or changed correction candidate")
    if b.digest(p/"manifest.json")!=r["discovery_manifest_sha256"] or b.digest(p/"receipt.json")!=r["discovery_receipt_sha256"]:
        raise ValueError("Discovery packet changed")
    # Verify exactly one target removal, never changed learned numeric targets.
    original=json.loads((root/(r["variety"]+"-model.json")).read_text())
    expected=copy.deepcopy(original);k=r["correction"]
    if k["kind"] not in ("timing","boundaries"):raise ValueError("Invalid correction kind")
    del expected["immersion"]["languages"][r["variety"]][k["kind"]][k["key"]]
    if expected!=json.loads(candidate.read_text()):raise ValueError("Candidate changes more than the proposed correction")
    return r,candidate

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--corpus",type=Path,default=Path.home()/"Library/Application Support/Lightek/VoiceCorpus")
    sub=p.add_subparsers(dest="action",required=True)
    discover=sub.add_parser("learn");discover.add_argument("packet",type=Path);discover.add_argument("responses",nargs="+",type=Path)
    validate=sub.add_parser("validate");validate.add_argument("discovery",type=Path);validate.add_argument("plan",type=Path)
    judge=sub.add_parser("decide");judge.add_argument("discovery",type=Path);judge.add_argument("validation",type=Path);judge.add_argument("responses",nargs="+",type=Path)
    a=p.parse_args();root=a.corpus.expanduser().resolve()
    if not (root/"registry.json").is_file():p.error("No existing corpus")
    with (root/".lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError:p.error("Stop the local corpus server first")
        if a.action=="learn":
            m,rows,r,_=b.checked_packet(a.packet,a.responses,root)
            lang=m[0]["variety"];model=json.loads((root/(lang+"-model.json")).read_text())
            report,candidate=propose(m,rows,r,model)
            if candidate is not None:
                private=a.packet.resolve()/"private"
                if (private/"adaptive-proposal.json").exists():raise ValueError("This discovery packet already has a frozen proposal")
                b.write_json(private/"adaptive-candidate.json",candidate)
                report.update(candidate_sha256=b.digest(private/"adaptive-candidate.json"),registry_sha256=r["registry_sha256"],
                    model_sha256=r["model_sha256"],discovery_manifest_sha256=b.digest(private/"manifest.json"),
                    discovery_receipt_sha256=b.digest(private/"receipt.json"))
                b.write_json(private/"adaptive-proposal.json",report)
            print(json.dumps(report,indent=2,ensure_ascii=False));return
        report,candidate=read_candidate(a.discovery,root)
        link=a.discovery.resolve()/"private"/"adaptive-validation.json"
        if a.action=="validate":
            if link.exists():raise ValueError("Candidate already has a frozen validation packet")
            plan=b.validate_plan(json.loads(a.plan.read_text()))
            if plan["variety"]!=report["variety"] or {b.normal_text(x["text"]) for x in plan["prompts"]}&set(report["discovery_texts"]):
                raise ValueError("Use fresh prompts in the same variety")
            folder=b.build(core(root),plan,alternative_model=candidate)
            b.write_json(link,{"folder":folder.name,"receipt_sha256":b.digest(folder/"private"/"receipt.json"),
                "proposal_sha256":b.digest(a.discovery.resolve()/"private"/"adaptive-proposal.json")})
            print("Validation packet:",folder);return
        linkage=json.loads(link.read_text())
        if (a.validation.resolve()!=root/"auditions"/linkage["folder"] or
            b.digest(a.validation.resolve()/"private"/"receipt.json")!=linkage["receipt_sha256"] or
            b.digest(a.discovery.resolve()/"private"/"adaptive-proposal.json")!=linkage["proposal_sha256"]):
            raise ValueError("Validation packet or frozen proposal changed")
        m,rows,r,_=b.checked_packet(a.validation,a.responses,root)
        if r.get("candidate_model_sha256")!=report["candidate_sha256"]:raise ValueError("Validation candidate mismatch")
        model=json.loads((root/(report["variety"]+"-model.json")).read_text())
        result=evaluate(report,m,rows,r,model)
        # A single result per candidate/validation packet, never overwrites the model.
        out=a.validation.resolve()/"private"/"adaptive-decision.json"
        if out.exists():raise ValueError("Validation decision already recorded")
        b.write_json(out,{**result,"candidate_sha256":report["candidate_sha256"],"model_sha256":r["model_sha256"]})
        print(json.dumps(result,indent=2,ensure_ascii=False))

if __name__=="__main__":main()
