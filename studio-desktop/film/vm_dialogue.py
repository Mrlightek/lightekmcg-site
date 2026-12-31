"""Resolve scene dialogue briefs through Nevaeh's existing local model before VM dispatch."""
from copy import deepcopy
import hashlib
import json


def resolve(plan):
    from nevaeh_director import draft_exchange,model_name
    source=deepcopy(plan)
    results=[]
    for scene in source["scenes"]:
        cues=scene["dialogue"]
        i=0
        while i<len(cues):
            cue=cues[i]
            if "brief" not in cue:
                i+=1
                continue
            group=cues[i:i+3]
            if len(group)!=3 or not all("brief" in c and c["text"]==cue["text"] for c in group):
                raise ValueError("Incomplete draft cue in screenplay")
            speakers=[c["speaker"] for c in group]
            if speakers[0]==speakers[1] or speakers[0]!=speakers[2]:
                raise ValueError("Draft exchange needs alternating speakers")
            lines=draft_exchange(scene["heading"],scene["actions"],speakers[:2],cue["brief"])
            if len(lines)!=3:raise ValueError("Local Nevaeh did not produce three lines")
            for turn,line in zip(group,lines):
                turn.pop("brief")
                turn["text"]=line
            results.append({"scene":scene["heading"],"firstCue":i,
                            "sha256":hashlib.sha256(json.dumps(lines,ensure_ascii=False).encode()).hexdigest()})
            i+=3
    return source,{"provider":"local Nevaeh Ollama","model":model_name(),"exchanges":results} if results else None

