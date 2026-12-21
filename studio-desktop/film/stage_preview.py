"""Run Studio's WebGL stage locally through an isolated surfaceless GLES context."""
import base64,ctypes as c,io,json,struct,subprocess,tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

P,I,F=c.c_void_p,c.c_int,c.c_float

def context(width,height):
    egl=c.CDLL('libEGL.so.1')
    for key in ['GetPlatformDisplay','CreateContext','CreatePbufferSurface']:
        getattr(egl,'egl'+key).restype=P
    display=P(egl.eglGetPlatformDisplay(0x31DD,None,None))
    config=P()
    def attrs(*args):return (I*(len(args)+1))(*args,0x3038)
    count=I()
    if not egl.eglInitialize(display,None,None):raise RuntimeError('No local EGL display')
    egl.eglChooseConfig(display,attrs(0x3033,1,0x3040,4,0x3024,8,0x3023,8,0x3022,8,0x3025,16),c.byref(config),1,c.byref(count))
    if not count.value:raise RuntimeError('No RGBA pbuffer')
    surface=P(egl.eglCreatePbufferSurface(display,config,attrs(0x3057,width,0x3056,height)))
    ctx=P(egl.eglCreateContext(display,config,None,attrs(0x3098,2)))
    if not egl.eglMakeCurrent(display,surface,surface,ctx):raise RuntimeError('Cannot initialize EGL context')
    return egl,display,c.CDLL('libGLESv2.so.2')

def render(doc,out,times,width=1280,height=720):
    if not (0<width<=4096 and 0<height<=4096 and times and all(0<=t<=doc['duration'] for t in times)):raise ValueError('Invalid frame request')
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    egl,display,g=context(width,height)
    images=[];frames=[];measurements=[]
    def execute(name,a,pipe):
        if name=='image':
            if not a[0].startswith('data:image/'):raise ValueError('Only embedded textures are supported')
            image=Image.open(io.BytesIO(base64.b64decode(a[0].split(',',1)[1],validate=True)))
            if max(image.size)>4096:raise ValueError('Oversized texture')
            images.append(image.convert('RGBA'));return len(images)-1
        if name in ('width','height'):return getattr(images[a[0]],name)
        if name=='composite':
            post,metrics=a
            measurements.append(dict(frame=len(frames),signal=post['signal'],**metrics))
            image=Image.frombytes('RGBA',(width,height),pipe.read(width*height*4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
            draw=ImageDraw.Draw(image,'RGBA')
            for x,y,alpha in post['particles']:
                x*=width;y*=height;r=height/360
                draw.ellipse((x-r,y-r,x+r,y+r),fill=(255,210,124,round(alpha*255)))
            for layer in post['layers']:
                size=max(8,min(height//4,round(layer['size']*height/720)))
                face='DejaVuSans-Bold.ttf' if layer['weight']>=600 else 'DejaVuSans.ttf'
                font=ImageFont.truetype(face,size)
                text=layer['text']
                if font.getlength(text)>width*.88:
                    font=ImageFont.truetype(face,max(1,int(size*width*.88/font.getlength(text))))
                x,anchor={'left':(.06,'lm'),'center':(.5,'mm'),'right':(.94,'rm')}[layer['align']]
                draw.text((width*x,height*layer['y']),text,font=font,anchor=anchor,
                          fill=(255,255,255,round(layer['opacity']*255)),stroke_width=1,stroke_fill=(0,0,0,155))
            path=out/f'stage-{len(frames):04d}.png'
            image.save(path)
            frames.append(path)
            print(json.dumps(dict(frame=len(frames),frames=len(times),metrics=metrics,signal=post['signal'])),flush=True)
            return 0
        if name=='capture':
            data=c.create_string_buffer(width*height*4)
            g.glReadPixels(0,0,width,height,6408,5121,data)
            path=out/f'stage-{len(frames):04d}.png'
            Image.frombytes('RGBA',(width,height),data.raw).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB').save(path)
            frames.append(path);print(json.dumps(dict(frame=len(frames),frames=len(times))),flush=True);return 0
        if name=='precision':
            p=I();g.glGetShaderPrecisionFormat(35632,36338,(I*2)(),c.byref(p));return p.value
        if name=='extension':
            g.glGetString.restype=c.c_char_p
            return int(('GL_'+a[0]).encode() in g.glGetString(7939).split())
        if name in ('createBuffer','createTexture','createFramebuffer','createRenderbuffer','deleteTexture'):
            v=I(a[0] if a else 0)
            getattr(g,'gl'+('Gen'+name[6:] if not a else 'DeleteTexture')+'s')(1,c.byref(v));return v.value
        if name in ('getProgramParameter','getShaderParameter'):
            kind='Program' if name=='getProgramParameter' else 'Shader'
            ok=I();getattr(g,'glGet'+kind+'iv')(*a,c.byref(ok))
            if not ok.value:
                log=c.create_string_buffer(8192);getattr(g,'glGet'+kind+'InfoLog')(a[0],8192,None,log)
                raise RuntimeError(log.value.decode())
            return 1
        if name=='shaderSource':g.glShaderSource(a[0],1,c.byref(c.c_char_p(a[1].encode())),None);return 0
        if name=='bufferData':
            data=pipe.read(a[1])
            if len(data)!=a[1]:raise ValueError('Incomplete geometry')
            g.glBufferData(a[0],c.c_ssize_t(len(data)),data,a[2]);return 0
        if name=='texImage2D':
            if len(a)==6:
                image=Image.new('RGBA',(512,256)) if a[5]['id']==-1 else images[a[5]['id']]
                a=a[:3]+[*image.size,0,*a[3:5],image.tobytes()]
            g.glTexImage2D(*a);return 0
        if name in ('getUniformLocation','getAttribLocation'):a[1]=a[1].encode()
        elif name=='uniform3fv':
            v=a[1];v=list(v.values()) if isinstance(v,dict) else v
            a=[a[0],1,(F*3)(*v[:3])]
        elif name in ('uniform1f','uniform2f'):a=[a[0],*map(F,a[1:])]
        elif name=='clearColor':a=list(map(F,a))
        elif name=='vertexAttribPointer':a[-1]=P(a[-1])
        elif name not in ('createProgram','createShader','attachShader','compileShader','deleteShader','linkProgram','activeTexture','bindBuffer','bindFramebuffer','bindRenderbuffer','bindTexture','clear','disable','disableVertexAttribArray','drawArrays','enable','enableVertexAttribArray','framebufferRenderbuffer','framebufferTexture2D','renderbufferStorage','texParameteri','uniform1i','useProgram','viewport'):
            raise ValueError('Unsupported stage call '+name)
        a=[0 if x is None else x for x in a]
        result=getattr(g,'gl'+name[0].upper()+name[1:])(*a)
        return result if name.startswith(('get','create')) else 0
    try:
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/'scene.json';file.write_text(json.dumps(doc,allow_nan=False))
            with subprocess.Popen(['node',str(Path(__file__).with_suffix('.mjs')),str(file),str(width),str(height),*map(str,times)],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as worker:
                try:
                    while line:=worker.stdout.readline():
                        name,*args=json.loads(line)
                        if name=='readback':
                            data=c.create_string_buffer(width*height*4)
                            g.glReadPixels(0,0,width,height,6408,5121,data)
                            worker.stdin.write(data.raw);worker.stdin.flush()
                            continue
                        result=execute(name,args,worker.stdout)
                        if error:=g.glGetError():raise RuntimeError(f'{name} GL error {error:x}')
                        worker.stdin.write(struct.pack('<i',result));worker.stdin.flush()
                finally:
                    if worker.poll() is None and len(frames)!=len(times):worker.kill()
            if worker.returncode or len(frames)!=len(times):raise RuntimeError('Studio stage did not complete')
    finally:
        egl.eglMakeCurrent(display,None,None,None);egl.eglTerminate(display)
    if measurements:(out/'metrics.json').write_text(json.dumps(measurements))
    return frames

def job(folder):
    import shutil
    meta=json.loads((folder/'job.json').read_text())
    doc=json.loads((folder/'input.json').read_text())
    clip=meta['mode']=='clip'
    from lmmi_delivery import encoding
    settings=json.loads(subprocess.check_output(['node',str(Path(__file__).with_suffix('.mjs')),
                        str(folder/'input.json'),'delivery',meta['mode']]))
    times=[i/settings['fps'] for i in range(settings['count'])] if clip else [meta['time']]
    w,h=settings['width'],settings['height']
    ext,options=encoding(settings.get('master'),settings['threads'])
    files=['preview.png']
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        tmp=Path(temp)
        if clip:
            subprocess.run(['node',str(Path(__file__).with_suffix('.mjs')),str(folder/'input.json'),'sound',str(tmp/'mix.wav')],check=True)
        frames=render(doc,tmp,times,w,h)
        if (tmp/'metrics.json').is_file():
            metrics=json.loads((tmp/'metrics.json').read_text())
            if metrics and (tmp/'mix.wav.audit.json').is_file():
                metrics[0]['audition']=json.loads((tmp/'mix.wav.audit.json').read_text())
            (folder/'metrics.json').write_text(json.dumps(metrics))
            files.append('metrics.json')
        shutil.copyfile(frames[min(range(len(times)),key=lambda i:abs(times[i]-meta['time']))],folder/'preview.png')
        if clip:
            name='master.'+ext
            subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-framerate',settings['rate'],
                            '-i',str(tmp/'stage-%04d.png'),'-i',str(tmp/'mix.wav'),*options,str(folder/name)],check=True)
            files.append(name)
    receipt=dict(meta,renderer='Studio WebGL stage · EGL',width=w,height=h,frames=len(times),
                 fps=settings['fps'],files=files,delivery=settings)
    if clip:
        from lmmi_review import review
        metrics=json.loads((folder/'metrics.json').read_text()) if 'metrics.json' in files else []
        evidence=review(folder/name,doc,settings,metrics)
        if evidence:receipt['review']=evidence
    (folder/'receipt.pending').write_text(json.dumps(receipt,indent=2))
    (folder/'receipt.pending').replace(folder/'receipt.json')

if __name__=='__main__':
    import sys
    job(Path(sys.argv[1]))
