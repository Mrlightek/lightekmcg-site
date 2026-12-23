"""Material maps shared by local film renderers. No external paths in rig data."""
import base64,re
from pathlib import Path
import numpy as np
from film.character_contract import valid_map,MAP_KEYS,TEXTURE

def write(oiio,path,pixels):
    data=np.ascontiguousarray(pixels,dtype=np.uint8);h,w,c=data.shape
    image=oiio.ImageOutput.create(str(path))
    if not image or not image.open(str(path),oiio.ImageSpec(w,h,c,oiio.UINT8)) or not image.write_image(data):raise ValueError('Could not write local material map.')
    image.close()

def export_maps(material, object_, out, ident):
    import OpenImageIO as oiio
    results={};out=Path(out)
    for key in MAP_KEYS:
        val=object_.get(key,material.get(key))
        if not val:continue
        if not valid_map(val):raise ValueError('Invalid embedded character material map.')
        mime,data=TEXTURE.fullmatch(val).groups();path=out/(ident+'-'+key+'.'+mime)
        path.write_bytes(base64.b64decode(data,validate=True))
        image=oiio.ImageBuf(str(path));spec=image.spec()
        if spec.width<=0 or spec.height<=0 or spec.width*spec.height>4_194_304 or spec.nchannels not in (1,2,3,4):raise ValueError('Invalid character texture dimensions.')
        if key=='surfaceMap':
            if spec.nchannels<3:raise ValueError('Roughness/metalness map requires RGB channels.')
            raw=image.get_pixels(oiio.UINT8);path=out/(ident+'-rough.png');write(oiio,path,raw[:,:,1:2]);results['roughImage']=str(path.resolve())
            path=out/(ident+'-metal.png');write(oiio,path,raw[:,:,2:3]);results['metalImage']=str(path.resolve())
        elif key=='normalMap':
            if spec.nchannels<3:raise ValueError('Tangent normal map requires RGB channels.')
            results['normalImage']=str(path.resolve())
        else:
            tint=np.asarray(material.get('base',[1,1,1,1])[:3]);alpha=material.get('alphaMode')=='MASK'
            if not np.allclose(tint,1) and not alpha:
                data=image.get_pixels(oiio.FLOAT)[:,:,:3];linear=np.where(data<=.04045,data/12.92,((data+.055)/1.055)**2.4)*tint[None,None,:]
                rgb=np.where(linear<.0031308,12.92*linear,1.055*np.maximum(linear,0)**(1/2.4)-.055)
                path=out/(ident+'-tinted.png');write(oiio,path,np.clip(rgb*255+.5,0,255))
            results['image']=str(path.resolve());results['alpha']=alpha and spec.nchannels==4
    return results

def physical_surface(material):
    """One optical contract for both local Cycles providers. Surface maps
    carry absolute roughness, not baked illumination or skin-tone defaults."""
    profile=material.get('physicalSurface')
    if profile=='ocular/1':
        return {'physicalSurface':profile,'eye':{'cornea_ior':1.376,'wetness':.12,'specular_level':.20}}
    if profile=='skin/1':
        return {'physicalSurface':profile,'skin':{'spec_ior':1.42,'roughness':.53,'coat_weight':.06,
                        'sss_weight':.095,'sss_scale':1.15,'sss_radius':[1,.43,.24],
                        'pore_density':220,'pore_depth':.012,'micro_normal_strength':.075}}
    if profile=='lip/1':
        return {'physicalSurface':profile,'skin':{'spec_ior':1.43,'roughness':.41,'coat_weight':.10,
                        'sss_weight':.065,'sss_scale':.76,'sss_radius':[1,.39,.22],
                        'pore_density':220,'pore_depth':0,'micro_normal_strength':0}}
    if profile is not None:raise ValueError('Unknown physical surface profile.')
    return {}
