"""Narrow, offline Gatekeeper repair for the verified Linux film prefix."""
import contextlib
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT=Path("/opt/lightek/studio-desktop")
PREFIX=Path("/opt/lightek/film-runtime")
STATE=Path("/var/lib/lightek/film-provider-repair")
BUSY=Path("/run/lightek-film-repair")


def main():
    if os.geteuid()!=0:raise ValueError("Guest repair requires local administrative authorization")
    op,rev=sys.argv[1:]
    if op not in ("checkpoint","repair") or (ROOT/"film-cloud-source-revision").read_text().strip()!=rev:
        raise ValueError("Invalid repair request")
    sys.path.insert(0,str(ROOT))
    from film.engine_registry import TOOLS,COMPONENTS
    from film.maintenance import Gatekeeper,Desk,inventory,signature
    from film.checkpoints import paths
    os.umask(0o077)
    STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
    if STATE.is_symlink() or STATE.stat().st_uid!=0 or STATE.stat().st_mode&0o077:
        raise ValueError("Unsafe repair store")
    lock=os.open(STATE/"lock",os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    backup=STATE/"verified"
    def probe():
        with tempfile.TemporaryDirectory(prefix="ltk-film-verify-") as tmp:
            # Unprivileged verifier writes its own receipt, never running film code as root.
            os.chmod(tmp,0o700)
            import pwd
            user=pwd.getpwnam("lightek-admin")
            os.chown(tmp,user.pw_uid,user.pw_gid)
            report=Path(tmp)/"verification.json"
            p=subprocess.run(["/usr/sbin/runuser","-u","lightek-admin","--",str(ROOT/"film-cloud-verify"),str(report)],
                             stdout=sys.stderr,stderr=sys.stderr,timeout=1900)
            if report.is_symlink() or not report.is_file():raise ValueError("Guest verification could not establish a repair target")
            r=json.loads(report.read_text())
            checks=r["engines"]
            passed=sum(c.get("verified") is True for c in checks.values())
            if set(checks)!=set(TOOLS) or r["source_revision"]!=rev or r["passed"]!=passed or r["total"]!=14 or p.returncode not in (0,1) or (p.returncode==0)!=(passed==14):
                raise ValueError("Invalid repair probe receipt")
            return r
    def check_backup():
        if backup.is_symlink() or not backup.is_dir():raise ValueError("No verified guest checkpoint")
        seal=json.loads((backup/"seal.json").read_text())
        if seal["revision"]!=rev or seal["receipt"]["passed"]!=14 or set(seal["receipt"]["engines"])!=set(TOOLS) or not all(c["verified"] is True for c in seal["receipt"]["engines"].values()) or seal["sha256"]!=inventory(backup/"prefix"):
            raise ValueError("Guest checkpoint integrity failed")
        return seal
    if op=="checkpoint" and backup.exists():
        check_backup()
        return {"status":"checkpointReady","revision":rev}
    fd=os.open(BUSY,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o644)
    os.close(fd)
    try:
        before=probe()
        if op=="checkpoint":
            if before["passed"]!=14:raise ValueError("Checkpoint requires 14 real engine passes")
            with tempfile.TemporaryDirectory(dir=STATE) as tmp:
                stage=Path(tmp)/"verified";stage.mkdir()
                shutil.copytree(PREFIX,stage/"prefix",symlinks=True)
                seal={"revision":rev,"receipt":before,"sha256":inventory(stage/"prefix")}
                (stage/"seal.json").write_text(json.dumps(seal))
                stage.rename(backup)
            return {"status":"checkpointReady","revision":rev}
        if before["passed"]==14:return {"status":"healthy","receipt":before}
        checks=before["engines"]
        failed=[n for n in TOOLS if not checks[n]["verified"]]
        desk=Desk(STATE,rev)
        with contextlib.redirect_stdout(sys.stderr):
            for n in failed:
                reason=checks[n].get("reason","probe failure")
                sig=desk.ticket(n,reason)
                desk.pending[n]={"signature":sig,"reason":reason,"action":"checkpoint"}
            steps=[];changed=[];touched=set()
            try:
                check_backup()
                source=backup/"prefix"
                recipes={}
                overrides={"denoise":["oidn"],"physics":["pybullet"],"topology":["openmesh"]}
                for n in failed:
                    component=TOOLS[n]["component"]
                    if component in ("volumes","host"):
                        raise ValueError("System provider requires a separately verified package checkpoint: "+n)
                    recipe=dict(COMPONENTS[component])
                    if component in overrides:recipe["wheels"]=overrides[component]
                    saved=paths(source,recipe)
                    live=paths(PREFIX,recipe)
                    if not saved or any(not (source/r).exists() and not (source/r).is_symlink() for r in saved):
                        raise ValueError("No complete component checkpoint: "+n)
                    # No writes outside the exact package-owned prefix paths.
                    recipes[component]=(saved,live)
                with tempfile.TemporaryDirectory(dir=STATE) as tmp:
                    rollback=Path(tmp)
                    def restore(prefix,name,key):
                        saved,live=recipes[TOOLS[name]["component"]]
                        for relative in sorted(saved|live):
                            if relative in touched:continue
                            touched.add(relative)
                            target=prefix/relative
                            if target.parent.resolve()!=target.parent or target.is_dir() and not target.is_symlink():
                                raise ValueError("Unsafe component target")
                            old=rollback/relative
                            existed=target.is_file() or target.is_symlink()
                            if existed:
                                old.parent.mkdir(parents=True,exist_ok=True)
                                shutil.copy2(target,old,follow_symlinks=False)
                            changed.append((relative,existed))
                            if existed:target.unlink()
                            if relative in saved:
                                target.parent.mkdir(parents=True,exist_ok=True)
                                shutil.copy2(source/relative,target,follow_symlinks=False)
                    try:
                        steps=Gatekeeper(PREFIX,rev,checks,None,restore,desk).execute({n:"checkpoint" for n in failed})
                        after=probe()
                        if after["passed"]!=14:raise ValueError("Post-repair probes did not all pass")
                        desk.finish(after["engines"],steps,True)
                    except BaseException:
                        for relative,existed in reversed(changed):
                            t=PREFIX/relative
                            if t.is_file() or t.is_symlink():t.unlink()
                            if existed:shutil.copy2(rollback/relative,t,follow_symlinks=False)
                        raise
                return {"status":"repaired","before":before,"receipt":after,"steps":steps}
            except Exception as exc:
                desk.finish(checks,steps,False,str(exc))
                return {"status":"blocked","receipt":before,"detail":str(exc)}
    finally:
        BUSY.unlink()


if __name__=="__main__":
    print(json.dumps(main()),flush=True)
