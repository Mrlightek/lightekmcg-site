"""Offline U2NETP candidate probe; no production adapter or fallback."""
import sys,resource,json,hashlib,time,argparse
from pathlib import Path
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("model",type=Path)
parser.add_argument("output",type=Path)
args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=False)
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film.managed import acquire_production
from png_verify import verify_png
cap=5120*1024**2
soft,hard=resource.getrlimit(resource.RLIMIT_AS)
assert 0<soft<=hard<=cap
with acquire_production():
    import numpy as np
    import onnxruntime as ort
    from PIL import Image,ImageDraw
    model=args.model
    sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    assert sha(model)=='309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8'
    im=Image.new('RGB',(128,160),(230,230,237));d=ImageDraw.Draw(im);d.ellipse((42,12,86,56),fill=(145,80,56));d.polygon([(33,55),(95,55),(110,144),(18,144)],fill=(30,50,75));im=im.convert('RGBA')
    rgb=np.asarray(im.convert('RGB').resize((320,320),Image.Resampling.LANCZOS),dtype=np.float32)
    rgb/=max(float(rgb.max()),1.0)
    tensor=((rgb-np.array([.485,.456,.406],np.float32))/np.array([.229,.224,.225],np.float32)).transpose(2,0,1)[None]
    opt=ort.SessionOptions();opt.intra_op_num_threads=1;opt.inter_op_num_threads=1;opt.enable_cpu_mem_arena=False;opt.enable_mem_pattern=False
    session=ort.InferenceSession(str(model),opt,providers=['CPUExecutionProvider'])
    inp=session.get_inputs()[0];t=time.monotonic()
    output=np.squeeze(session.run(None,{inp.name:tensor})[0])
    assert output.ndim==2 and np.isfinite(output).all()
    lo,hi=float(output.min()),float(output.max())
    assert hi-lo>.1, 'Uniform/weak raw segmentation'
    mask=Image.fromarray(np.round((output-lo)/(hi-lo)*255).astype('uint8')).resize(im.size,Image.Resampling.LANCZOS)
    a=np.asarray(mask);center=float(np.mean(a[65:125,45:83]));border=float(np.mean(a[:8,:]))
    assert center>border+60,'Synthetic foreground/background separation missing'
    im.putalpha(mask);dest=args.output/'u2netp-output.png';im.save(dest)
    verify_png(dest,im.size)
    r={'status':'LOCAL_DIAGNOSTIC_PASS','productionDispatch':'BLOCKED','mac':'UNVERIFIED_ON_MAC','modelSha256':sha(model),'sourceRelease':'danielgatis/rembg v0.0.0 u2netp.onnx; upstream v2.0.67 checksum matched','ortVersion':ort.__version__,'provider':session.get_providers(),'inputResolution':[320,320],'inputShape':inp.shape,'rawRange':[lo,hi],'foregroundMeanAlpha':center,'borderMeanAlpha':border,'peakRssMiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/(1024**2 if sys.platform=='darwin' else 1024),'addressSpaceCapMiB':soft/1024**2,'inferenceSeconds':time.monotonic()-t,'outputSha256':sha(dest),'artifactVerified':True}
    (args.output/'u2netp-probe.json').write_text(json.dumps(r,indent=2))
    print(json.dumps(r,indent=2))
