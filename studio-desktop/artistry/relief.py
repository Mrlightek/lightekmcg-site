"""Signed sculpt strokes in source units. Compute normals before resampling plates."""
import numpy as np
from PIL import Image

def illuminate(image, shapes, draw, scale, rig=None, layer=None):
    strokes=[s for s in shapes if s.get("lift")]
    box=image.getbbox()
    if (not strokes and not rig) or not box:return image
    x,y,r,b=box
    if min(r-x,b-y)<2:return image
    z=np.zeros((b-y,r-x),np.float32)
    for stroke in strokes:
        mask=Image.new("RGBA",image.size)
        draw(mask,dict(stroke,opacity=1,feather=0),tuple(v//scale for v in image.size))
        alpha=mask.getchannel("A").crop(box)
        radius=max(.8,stroke.get("softness",5))*scale
        # Accumulate overlapping muscle masses and recessed folds before lighting.
        # Derivatives amplify 8-bit blur quantization into false contour lines.
        # Sample broad strokes on a smaller grid and convolve in floating point.
        step=max(1,int(radius/4))
        grid=tuple(max(2,round(v/step)) for v in alpha.size)
        field=np.asarray(alpha.resize(grid,Image.Resampling.BOX),dtype=np.float32)
        sigma=radius/step
        span=int(np.ceil(3*sigma))
        kernel=np.exp(-.5*(np.arange(-span,span+1,dtype=np.float32)/sigma)**2)
        kernel/=kernel.sum()
        for axis in (0,1):
            field=np.apply_along_axis(lambda row:np.convolve(np.pad(row,span),kernel,'valid'),axis,field)
        smooth=Image.fromarray(field).resize(alpha.size,Image.Resampling.BICUBIC)
        z+=np.asarray(smooth)*(stroke["lift"]/255)
    dy,dx=np.gradient(z,1/scale)
    nz=1/np.sqrt(1+dx*dx+dy*dy)
    if rig:return rig.surface(image,box,layer,scale,-dx*nz,-dy*nz,nz)
    key=np.clip((.68*dx+.64*dy+.36)*nz,0,1)
    rim=np.maximum(0,(-.92*dx+.28*dy-.18)*nz)**3
    sheen=np.maximum(0,(.41*dx+.39*dy+.82)*nz)**16
    a=np.array(image.crop(box))
    for i in range(3):
        value=a[:,:,i]*(.62+key*(.94,1.01,1.08)[i])
        value+=rim*(75,115,147)[i]+sheen*(26,23,21)[i]+(1-key)*(2,2,9)[i]
        a[:,:,i]=np.clip(value,0,255)
    image.paste(Image.fromarray(a),(x,y))
    return image
