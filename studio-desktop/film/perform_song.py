import os,json,subprocess,sys,base64,tempfile
from pathlib import Path
from film.lmmi_delivery import encoding
from film.lmmi_review import review
def render(doc,out):
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)
        (path/'score.json').write_text(json.dumps(doc))
        song=path/'track.mp3'
        song.write_bytes(base64.b64decode(doc['audio'].split(',')[1],validate=True))
        master=next(r['values'] for r in doc['production']['lmmi']['specifications'] if r['kind']=='LMMI.Master')
        container,options=encoding(master,threads=2)
        if container!='mp4' or master['codec']!='h264':
            raise ValueError('Use H.264 MP4 for the Studio performance player')
        metrics=path/'frames.json'
        with subprocess.Popen(['node',str(Path(__file__).with_name('perform-song.mjs')),str(path/'score.json')],stdout=subprocess.PIPE,env=dict(os.environ,LIGHTEK_STAGE_REVIEW=str(metrics))) as worker:
            subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','640x360','-r','24','-i','-','-i',str(song),'-vf','crop=640:280:0:40,scale=1280:560:flags=lanczos,setsar=1','-filter_threads','1','-preset','veryfast',*options,'-af','volume=-3dB',str(out)],stdin=worker.stdout,check=True)
            if worker.wait():raise RuntimeError('Incomplete video')
        data=json.loads(metrics.read_text())
        return review(out,doc['production'],data['settings'],data['metrics'])
if __name__=='__main__':
    import lom_music_label
    render(lom_music_label.act(dict(action='performance',id='bundled-empire-grace'),sys.argv[1])['film'],sys.argv[2])
