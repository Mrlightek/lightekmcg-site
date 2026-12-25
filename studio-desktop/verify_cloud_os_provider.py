"""Hardware acceptance: run through the real Studio LOM API with the VM selected."""
import argparse
import json
from pathlib import Path
import tempfile
import time

from film.engine_registry import ENGINES
from film import vm_transport
from lom import Engine


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--receipt",required=True,type=Path)
    parser.add_argument("--render",action="store_true")
    args=parser.parse_args()
    if args.receipt.exists():raise ValueError("Choose a new receipt path.")
    if not vm_transport.selection()["configured"]:raise ValueError("Select Cloud OS in Studio before hardware acceptance.")
    with tempfile.TemporaryDirectory(prefix="ls-vm-acceptance-") as scratch:
        engine=Engine(Path(scratch)/"acceptance.sqlite3")
        result=engine.action({"action":"filmInventory","verify":True})
        checks=result["engines"]
        target=result.get("executionTarget")
        if not target or target.get("provider")!="cloud-os-utm":
            raise ValueError("Studio did not execute probes on the VM.")
        if set(checks)!=set(ENGINES) or len(checks)!=14 or not all(r.get("verified") is True for r in checks.values()):
            raise ValueError("Native probes failed: "+json.dumps({n:r.get("reason",r.get("status")) for n,r in checks.items() if not r.get("verified")}))
        if len(result.get("evidence",[]))!=14 or not all(r["ext"]["executionTarget"]==target for r in result["evidence"]):
            raise ValueError("Studio did not return target-scoped LPI evidence.")
        with engine.connect() as db:
            count=db.execute("SELECT count(*) FROM lpi_record WHERE type='lpi.Evidence'").fetchone()[0]
            if count<14:raise ValueError("LPI probe evidence was not persisted.")
        receipt=dict(status="VERIFIED_LS_VM_PROBES",passed=14,total=14,executionTarget=target,
                     guestReceipt=result["guestReceipt"],engineEvidence=result["evidence"])
        if args.render:
            preset=engine.action({"action":"filmPreset"})
            project=preset["project"]
            job=engine.action(dict(action="filmStart",project=project["id"],revision=project["revision"],mode="still"))
            deadline=time.monotonic()+3600
            while job["status"]=="rendering" and time.monotonic()<deadline:
                time.sleep(2)
                job=engine.action(dict(action="filmJob",job=job["job"]))
            if job["status"]!="completed" or job.get("receipt",{}).get("executionTarget")!=target:
                raise ValueError("Studio native review render did not complete on the selected VM: "+str(job.get("error",job["status"])))
            artifact=engine.action(dict(action="filmArtifact",job=job["job"],file="preview.png"))
            if not artifact.get("data"):raise ValueError("Missing actual review frame.")
            receipt["nativeReview"]=job["receipt"]
            planned=engine.action(dict(action="intelligenceRun",project=project["id"],
                                       revision=project["revision"],selector="film.exportTimeline",arguments={}))["result"]
            deadline=time.monotonic()+300
            while planned["status"]=="rendering" and time.monotonic()<deadline:
                time.sleep(1)
                planned=engine.action(dict(action="filmJob",job=planned["job"]))
            if (planned["status"]!="completed" or planned.get("receipt",{}).get("executionTarget")!=target
                or planned["receipt"].get("engine")!="OpenTimelineIO"):
                raise ValueError("Nevaeh native timeline operation did not complete on the VM.")
            artifact=engine.action(dict(action="filmArtifact",job=planned["job"],file="timeline.otio"))
            if not artifact.get("data"):raise ValueError("Missing real Nevaeh timeline artifact.")
            receipt["nevaehTimeline"]=planned["receipt"]
        with args.receipt.open("x") as file:json.dump(receipt,file,indent=2)
        print("Verified 14/14 engines through Studio LOM. Evidence:",args.receipt)


if __name__=="__main__":
    main()
