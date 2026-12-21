import json,subprocess,sys,base64,tempfile
from pathlib import Path
def render(doc,out):
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)
        (path/'score.json').write_text(json.dumps(doc))
        song=path/'track.mp3'
        song.write_bytes(base64.b64decode(doc['audio'].split(',')[1],validate=True))
        with subprocess.Popen(['node',str(Path(__file__).with_name('perform-song.mjs')),str(path/'score.json')],stdout=subprocess.PIPE) as worker:
            subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','640x360','-r','24','-i','-','-i',str(song),'-vf','crop=640:280:0:40,scale=1280:560:flags=lanczos,setsar=1','-filter_threads','1','-c:v','libx264','-crf','17','-threads','3','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','256k','-movflags','faststart',str(out)],stdin=worker.stdout,check=True)
            if worker.wait():raise RuntimeError('Incomplete video')
if __name__=='__main__':
    import lom_music_label
    render(lom_music_label.act(dict(action='performance',id='bundled-empire-grace'),sys.argv[1])['film'],sys.argv[2])
