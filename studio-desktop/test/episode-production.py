"""Exercise Studio's real Kaiso panel and FFmpeg export with an isolated object database."""
import array
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]


def exercise(page,target):
    page.set_default_timeout(30000)
    script="""Title: Last Crossing

EXT. FERRY QUAY - NIGHT

Mara waves.

MARA
Ready?

JO
Yes!

INT. STATION - DAWN

Jo nods.

JO
We made it.

MARA
Welcome home."""
    page.evaluate("""async script=>{
    const {blankProject}=await import('/project.mjs');
    const token=(await (await fetch('/api/status')).json()).token;
    window.lom=async data=>{
      const response=await fetch('/api/lom',{method:'POST',headers:{'X-Studio-Token':token},body:JSON.stringify(data)});
      const r=await response.json();if(!response.ok)throw Error(r.error);return r;
    };
    window.originProject=(await lom({action:'import',document:{...blankProject(),planning:{script,notes:'',casting:{}}}})).project;
    document.querySelector('#lom-projects').click()
    }""",script)
    page.on('console',lambda msg:print('CONSOLE',msg.text,flush=True) if msg.type=='error' else None)

    dialog=page.locator('#lom-browser')
    dialog.get_by_text('Storyboard · New Kaiso variation',exact=True).click()
    dialog.get_by_text('Nevaeh · Intelligence registry',exact=True).click()
    dialog.get_by_label("Intelligence capability").select_option('nevaeh.produceEpisode')
    assert dialog.get_by_label('Kaiso intelligence expression').input_value()=='Nevaeh.produceEpisode()'
    with page.expect_download(timeout=240000) as event:
        dialog.get_by_text('Run Kaiso expression',exact=True).click()
        page.wait_for_function("document.querySelector('#status').classList.contains('failure') || document.querySelector('#status').textContent.includes('MP4 export ready')",timeout=235000)
        print(page.locator('#status').inner_text(),flush=True)
        assert 'MP4 export ready' in page.locator('#status').inner_text()
    event.value.save_as(target)
    check=page.evaluate("""async()=>{
     const projects=(await lom({action:'list'})).projects;
     const episode=projects.find(p=>p.origin_commit===originProject.head);
     const cut=(await lom({action:'open',project:episode.id})).document;
     const [opening,a,b,closing]=cut.clips.map(c=>c.scene);
     const original=(await lom({action:'open',project:originProject.id})).project;
     return {unchanged:original.head===originProject.head,roles:[opening.sequenceRole.role,closing.sequenceRole.role],
       sets:[a.procedural.recipe,b.procedural.recipe],clips:cut.clips.length,
       shots:[a.shots.length,b.shots.length],frames:cut.clips.reduce((n,c)=>n+c.outFrame,0),
       voices:[...a.lines,...b.lines].every(l=>l.takes[0].audio.startsWith('data:audio/wav')&&l.takes[0].cues.length),
       cast:a.actors[0].art!==a.actors[1].art&&a.actors.every(x=>x.chibiRig&&b.actors.some(y=>x.id===y.id&&x.art===y.art&&x.x===y.x)),
       performance:a.actors.some(x=>x.chibiRig.clips.some(c=>c.name==='wave'))};
    }""")
    print(check,flush=True)
    assert check['unchanged'] and check['roles']==['opening','closing'] and check['sets']==['quay','interior']
    assert check['cast'] and check['performance'] and check['voices'] and check['shots']==[3,3]

    streams=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",target]))["streams"]
    video=next(t for t in streams if t["codec_type"]=="video")
    audio=next(t for t in streams if t["codec_type"]=="audio")
    assert (video["width"],video["height"],video["r_frame_rate"])==(1280,720,"24/1")
    assert int(video["nb_frames"])==check["frames"]
    assert abs(float(video["duration"])-float(audio["duration"]))<1/24
    subprocess.run(["ffmpeg","-v","error","-xerror","-i",target,"-f","null","-"],check=True)
    samples=subprocess.check_output(["ffmpeg","-v","error","-i",target,"-ac","1","-f","s16le","-"])
    assert max(array.array("h",samples))>1000


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        env=dict(os.environ,HOME=tmp,LIGHTEK_OBJECT_DB=str(Path(tmp)/"test.db"))
        server=subprocess.Popen([sys.executable,"studio.py","--no-browser"],cwd=ROOT,env=env,stdout=subprocess.PIPE)
        try:
            url=server.stdout.readline().decode().strip()
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True)
            page=browser.new_page()
            page.goto(url)
            page.wait_for_selector("#lom-projects",state="attached")
            exercise(page,Path(tmp)/"episode.mp4")
            browser.close()
        finally:
            server.terminate()
            server.wait(timeout=10)
