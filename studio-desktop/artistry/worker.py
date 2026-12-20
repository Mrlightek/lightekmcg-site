"""Bounded local worker; stdin is a validated artistry recipe."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from artistry.render import compile_character,render_review
if __name__=="__main__":
    q=json.load(sys.stdin)
    print(json.dumps(render_review(q["source"],q["crop"]) if "crop" in q else compile_character(q["source"],q.get("preview",False)),separators=(",",":")))
