"""Use the actual desktop PNG sequence encoder and verify the on-disk streams."""
import json,subprocess,tempfile,wave
from pathlib import Path
from PIL import Image
from png_sequence import encoding_frames
from film.lmmi_delivery import encoding

with tempfile.TemporaryDirectory() as temp:
    folder=Path(temp)
    image=folder/'source.png'
    Image.new('RGB',(64,36),'teal').save(image)
    audio=folder/'audio.wav'
    with wave.open(str(audio),'wb') as w:
        w.setparams((1,2,48000,0,'NONE','not compressed'))
        w.writeframes(bytes(48000))
    for container,codec in [('mov','h264'),('mp4','h264'),('webm','vp9'),('mkv','h264')]:
        target=folder/('test.'+container)
        encoding_frames([image]*6,target,'ffmpeg',subprocess.check_call,'24',audio=[['-i',str(audio)]],
                        delivery=dict(master=dict(container=container,codec=codec,bitrate=1200),threads=2))
        streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(target)]))['streams']
        assert streams[0]['codec_name']==codec and streams[1]['codec_type']=='audio'
    for invalid in [dict(codec='h264',container='webm'),dict(codec='x'),dict(codec='prores',container='mov'),dict(bitrate=-1)]:
        try:encoding(invalid)
        except ValueError:continue
        raise AssertionError('Unsupported export was accepted')
    print('Desktop mux and decode metadata passed for MOV, MP4, WebM and MKV.')
