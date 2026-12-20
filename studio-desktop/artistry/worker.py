"""Bounded local worker; stdin is a validated artistry recipe."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from artistry.render import compile_character,render_review
if __name__=="__main__":
    q=json.load(sys.stdin)
    source=q['source']
    if q.get('view') in ('artistryFace','artistryCamera','artistryPerformance','artistryBody'):
        from artistry.render import png,validate
        from artistry.camera import Camera
        from artistry.portrait import head
        validate(source)
        params=next((l['loft'] for l in source['surfaces'] if 'loft' in l),None)
        if not params:raise ValueError('Select a lofted head.')
        if q['view']=='artistryPerformance':
            import base64,tempfile
            from artistry.camera import encode
            with tempfile.TemporaryDirectory() as folder:
                path=Path(folder)/'performance.mp4'
                encode(Camera(source),path)
                result={'art':'data:video/mp4;base64,'+base64.b64encode(path.read_bytes()).decode('ascii')}
        else:
            if q['view']=='artistryFace':image=head(params,2)
            elif q['view']=='artistryBody':image=Camera(source).frame((1440,2560),full=True,quality=2)
            else:image=Camera(source).frame((1620,2025),quality=6)
            result={'art':png(image)}
    elif 'crop' in q:result=render_review(source,q['crop'])
    else:result=compile_character(source,q.get('preview',False))
    print(json.dumps(result,separators=(',',':')))
