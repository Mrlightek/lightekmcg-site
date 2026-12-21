"""Studio portrait art checks. Pass a directory to write the diagnostic board."""
import sys,colorsys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from artistry.loft import recipe,sample,recognition,build
from artistry.contract import validate
from artistry.deferred import scene,SKIN,EYE,COTTON,HAIR,GOLD

def check(output=None):
    doc=build()
    validate(doc)
    ident=next(l['loft'] for l in doc['surfaces'] if 'loft' in l)['identity']
    ramp=ident.pop('ramp')
    validate(doc)
    ident['ramp']=ramp
    ramp[0][1]=101
    try:validate(doc)
    except ValueError:pass
    else:raise AssertionError('Invalid saturation accepted')
    p=sample(dict(recipe(),keys=recognition()),3.4)
    b=scene(dict(p,turn=0),2)
    plate=b.light()
    rgb=np.asarray(plate)[:,:,:3]
    samples={}
    for name,x,y in [('Forehead',0,-29),('Cheek',-36,22),('Nose',-3,27),('Shadow',51,29)]:
        patch=(abs(b.x-x)<=2)&(abs(b.y-y)<=2)
        assert (b.id[patch]==SKIN).all()
        h,s,v=colorsys.rgb_to_hsv(*rgb[patch].mean(0))
        assert abs(h*360-p['identity']['ramp'][1][0])<=3
        samples[name]=(h*360,s*100,v/2.55)
        print('%s  %.1f°  %.1f%%  %.1f%%'%(name,*samples[name]))
    assert samples['Shadow'][1]>samples['Forehead'][1]>samples['Cheek'][1]
    assert set(np.unique(b.id))=={0,SKIN,EYE,COTTON,HAIR,GOLD}
    if output:
        out=Image.new('RGB',(1320,1180),'#24252c')
        draw=ImageDraw.Draw(out)
        def tile(image,j,title):
            X,Y=j%3*440,j//3*590
            draw.text((X+20,Y+16),title,fill='#ffffff')
            crop=image.crop((0,44,440,584))
            out.paste(crop,(X,Y+39),crop)
        tile(b.light(True),0,'01   Lambert clay')
        tile(plate,1,'02   Painted')
        matte=Image.new('RGB',plate.size,'#24252c')
        matte.paste(plate,mask=plate.getchannel('A'))
        tile(matte.filter(ImageFilter.GaussianBlur(14)).convert('RGBA'),2,'03   Blur at 5% of face width')
        for i,(kind,name) in enumerate([(SKIN,'Skin'),(HAIR,'Silver ribbons'),(COTTON,'Satin wrap')],3):
            im=plate.copy()
            im.putalpha(Image.fromarray((255*(b.id==kind)).astype('uint8')))
            tile(im,i,'0%d   %s'%(i+1,name))
        out.save(Path(output)/'Granny-Paint-Checks.png')
if __name__=='__main__':check(sys.argv[1] if len(sys.argv)>1 else None)
