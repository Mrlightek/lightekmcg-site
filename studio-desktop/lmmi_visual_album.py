"""Render a frame-editable label shot list with local FFmpeg and libass."""
import json,subprocess,sys,math,random
from pathlib import Path
fps=24
def plan(profile):
    beats=[8,4,4,8,4,4,4,2,2,8,4,4,4,4,8,4,4,4,2,2,4,4,8,4,4,4,4,2,2,4,4,4,4,2,2,4,4,4,4,8,8]
    order=[5,3,1,0,6,2,1,4,3,0,5,6,1,2,0,4,1,6,2,3,0,5,1,4,6,0,3,1,2,5,6,1,0,4,2,6,0,1,3,5,0]
    end=math.ceil(profile['seconds']*fps)
    shots=[]
    start=count=0
    for i,(n,id) in enumerate(zip(beats,order)):
        count+=n
        stop=min(end,round((profile['phase']+count*60/profile['bpm'])*fps))
        if stop>end-26 or i==len(order)-1:stop=end
        shots.append(dict(image=id,frames=stop-start,inward=i%3!=1,scale=[1.04,1.23,1.09,1.16,1.02][i%5],x=[.52,.39,.58][i%3]))
        start=stop
        if start==end:break
    return shots
def clock(t):
    return '0:%02d:%05.2f'%(int(t//60),t%60)
def titles(length):
    rng=random.Random(82)
    lines=['''[Script Info]
PlayResX: 1280
PlayResY: 720
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,DejaVu Serif,62,&H00DCFAFF,&H00FFFFFF,&H0020130A,&H90000000,0,0,0,0,100,100,4,0,1,0,1,5,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text''']
    def cue(a,b,v):
        lines.append(f'Dialogue: 0,{clock(a)},{clock(b)},Main,,0,0,0,,{v}')
    for i in range(int(length*8)):
        start=rng.random()*length
        z=rng.uniform(.25,1)
        x,y=rng.randint(-70,1280),rng.randint(90,800)
        cue(start,start+4/z,r'{\move(%d,%d,%d,%d)\fad(850,1400)\blur%.2f\shad0\alpha&H70&\1c&H80CBFF&\fs%d}●'%(x,y,x+115,y-300,z*3,int(11*z)))
    cue(.15,6.6,r'{\pos(640,527)\blur8\bord5\shad0\fad(1100,700)\fs17\fsp6\fnDejaVu Sans}LIGHTEK   MUSIC')
    cue(.5,6.7,r'{\pos(640,596)\blur5\bord3\shad0\fad(1200,750)\fsp5}EMPIRE OF GRACE')
    cue(length-6,length-.3,r'{\pos(640,595)\blur4\bord2\fad(900,900)\fs25\fsp6}EMPIRE OF GRACE')
    return '\n'.join(lines)
def film(src,out):
    profile=json.loads((out/'session.json').read_text())
    shots=out/'timeline.json'
    if not shots.exists():shots.write_text(json.dumps(plan(profile),indent=2))
    timeline=json.loads(shots.read_text())
    assert sum(s['frames'] for s in timeline)==math.ceil(profile['seconds']*fps)
    images=sorted(src.glob('Gemini_Generated_Gif_*.gif'))
    (out/'light.ass').write_text(titles(profile['seconds']))
    parts=[]
    def run(*args):
        subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-filter_threads','1',*args],check=True,cwd=out)
    for i,s in enumerate(timeline):
        name=f'shot{i:02}.mp4'
        n=s['frames']
        u=f'(1-cos(PI*on/{n}))/2'
        z=f"{s['scale']}+0.14*"+(u if s['inward'] else f'(1-{u})')
        vf=f"crop=592:333:24:14,scale=2560:1440:flags=lanczos,format=yuv444p,zoompan=z='{z}':x='(iw-iw/zoom)*{s['x']}':y='(ih-ih/zoom)*.34':d={n}:s=1280x720:fps=24,setsar=1,eq=contrast=1.035:saturation=1.08,unsharp=5:5:0.32,ass=light.ass:shaping=simple"
        vf=vf.replace('ass=',f'setpts=PTS+{sum(a["frames"] for a in timeline[:i])}/24/TB,ass=')+',setpts=N'
        if i==0:vf+=',fade=in:n=23'
        if i==len(timeline)-1:vf+=f',fade=out:s={n-26}:n=25'
        run('-ignore_loop','1','-i',str(images[s['image']]),'-vf',vf,'-frames:v',str(n),'-pix_fmt','yuv420p','-c:v','libx264','-preset','ultrafast','-threads','3','-crf','17',name)
        parts.append("file "+name)
        print(i,n,flush=True)
    (out/'cut.txt').write_text('\n'.join(parts))
    run('-f','concat','-i','cut.txt','-i',str(src/profile['source']),'-map','0:v','-map','1:a','-vf','setpts=N/(24*TB)','-r','24','-threads','4','-preset','veryfast','-crf','20','-c:v','libx264','-c:a','aac','-b:a','256k','-movflags','faststart','Empire-of-Grace.mp4')
if __name__=='__main__':film(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())
