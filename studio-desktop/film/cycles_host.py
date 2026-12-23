"""Fixed local rendering worker for the optional Cycles host.
Only job-generated geometry and validated scene JSON are consumed; no user scripts.
"""
import bpy,json,math,sys,time,shutil,hashlib
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film.hair_render import frame_vertices,renderer_uv,curve_geometry
out=Path(sys.argv[sys.argv.index('--')+1]);p=json.loads((out/'cycles-scene.json').read_text());s=p['scene'];assets=p['assets'];poses=np.load(out/'cycles-poses.npz',allow_pickle=False)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
if not bpy.app.build_options.cycles:raise RuntimeError('Host lacks Cycles.')
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=p['spp'];scene.cycles.use_denoising=False;scene.cycles.max_bounces=8
if p.get('portrait'):
    scene.render.use_persistent_data=True
    scene.cycles.max_bounces=4
scene.render.resolution_x=p['width'];scene.render.resolution_y=p['height'];scene.render.resolution_percentage=100
scene.render.fps=24;scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False;scene.view_settings.view_transform='AgX' if bpy.app.version >= (4,0,0) else 'Filmic';scene.view_settings.exposure=s['filmGrade']['exposure']
def xyz(v):return (v[0],-v[2],v[1])
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
def material(style):
    m=bpy.data.materials.new(style.get('name','Surface'));m.use_nodes=True;n=m.node_tree.nodes;links=m.node_tree.links;bs=n.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*style['color'],1);bs.inputs['Roughness'].default_value=style['roughness'];bs.inputs['Metallic'].default_value=style.get('metalness',0)
    bs.inputs['Subsurface Weight' if bpy.app.version >= (4,0,0) else 'Subsurface'].default_value=style.get('subsurface',0)
    if style.get('renderFiber'):
        bs.inputs['IOR'].default_value=style['fiberIOR']
        bs.inputs['Anisotropic'].default_value=style['fiberAnisotropy']
        bs.inputs['Anisotropic Rotation'].default_value=.25
        tangent=n.new('ShaderNodeTangent');tangent.direction_type='UV_MAP'
        links.new(tangent.outputs['Tangent'],bs.inputs['Tangent'])
    if 'openPBR' in style:
        modern=bpy.app.version >= (4,0,0)
        op=style['openPBR']
        for port,new,old in [('specular_ior','IOR','IOR'),('coat_weight','Coat Weight','Clearcoat'),
                             ('coat_roughness','Coat Roughness','Clearcoat Roughness'),('fuzz_weight','Sheen Weight','Sheen'),
                             ('transmission_weight','Transmission Weight','Transmission')]:
            bs.inputs[new if modern else old].default_value=op[port]
    if style.get('subsurface'):
        if 'Subsurface Scale' in bs.inputs:bs.inputs['Subsurface Scale'].default_value=.002
        else:bs.inputs['Subsurface Radius'].default_value=(.002,.00085,.00045)
    if style.get('image') or style.get('texture'):
        t=n.new('ShaderNodeTexImage');t.image=bpy.data.images.load(style.get('image') or assets[style['texture']],check_existing=True)
        links.new(t.outputs['Color'],bs.inputs['Base Color'])
        if style.get('alpha') or style.get('cutout'):links.new(t.outputs['Alpha'],bs.inputs['Alpha'])
    for field,socket in [('normalImage','Normal'),('roughImage','Roughness'),('metalImage','Metallic')]:
        if style.get(field):
            t=n.new('ShaderNodeTexImage');t.image=bpy.data.images.load(style[field],check_existing=False);t.image.colorspace_settings.name='Non-Color'
            if field=='normalImage':
                nm=n.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.48 if style.get('skin') else 1;links.new(t.outputs['Color'],nm.inputs['Color']);links.new(nm.outputs['Normal'],bs.inputs[socket])
            else:links.new(t.outputs['Color'],bs.inputs[socket])
    if style.get('eye'):
        eye=style['eye']
        bs.inputs['IOR'].default_value=eye['cornea_ior']
        bs.inputs['Coat Weight' if bpy.app.version >= (4,0,0) else 'Clearcoat'].default_value=eye['wetness']*.34
        if 'specular_level' in eye:bs.inputs['Specular IOR Level' if bpy.app.version >= (4,0,0) else 'Specular'].default_value=eye['specular_level']
    if style.get('skin'):
        skin=style['skin']
        bs.inputs['IOR'].default_value=skin['spec_ior']
        if style.get('physicalSurface') in ('skin/1','lip/1'):
            bs.inputs['Coat Weight' if bpy.app.version >= (4,0,0) else 'Clearcoat'].default_value=skin['coat_weight']
        bs.inputs['Subsurface Weight' if bpy.app.version >= (4,0,0) else 'Subsurface'].default_value=skin['sss_weight']
        scale=.001*skin['sss_scale']
        if 'Subsurface Scale' in bs.inputs:
            bs.inputs['Subsurface Scale'].default_value=scale
            scale=1
        bs.inputs['Subsurface Radius'].default_value=tuple(scale*v for v in skin['sss_radius'])
        if 'Specular IOR Level' in bs.inputs:bs.inputs['Specular IOR Level'].default_value=.34
        # UV anchoring keeps pores attached to the deforming face.
        coord=n.new('ShaderNodeTexCoord')
        pores=n.new('ShaderNodeTexNoise')
        pores.inputs['Scale'].default_value=1250*math.sqrt(skin['pore_density']/220)
        pores.inputs['Detail'].default_value=2
        links.new(coord.outputs['UV'],pores.inputs['Vector'])
        bump=n.new('ShaderNodeBump')
        bump.inputs['Distance'].default_value=skin['pore_depth']*.001
        bump.inputs['Strength'].default_value=skin['micro_normal_strength']
        links.new(pores.outputs['Fac'],bump.inputs['Height'])
        if bs.inputs['Normal'].is_linked:
            links.new(bs.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
        links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    return m
def mesh(id,verts,indices,style,uv=None,joined=False):
    data=bpy.data.meshes.new(id);data.from_pydata([xyz(v) for v in verts],[],[tuple(indices[i:i+3]) for i in range(0,len(indices),3)]);data.update()
    ob=bpy.data.objects.new(id,data);scene.collection.objects.link(ob);data.materials.append(material(style))
    for poly in data.polygons:poly.use_smooth=True
    if uv is not None:
        layer=data.uv_layers.new()
        for loop in data.loops:layer.data[loop.index].uv=uv[loop.vertex_index]
    if style.get('subsurface') and not joined:
        smooth=ob.modifiers.new('Skin smoothing','SUBSURF');smooth.render_levels=1
    return ob
def strand_material(style):
    # Actual Cycles longitudinal/radial strand scattering. The UV attribute
    # comes from the canonical posed strand packet, so root pigment remains
    # attached to the same fiber through animation.
    m=bpy.data.materials.new(style.get('name','Hair')+' / native fiber');m.use_nodes=True
    n=m.node_tree.nodes;l=m.node_tree.links;n.clear()
    hair=n.new('ShaderNodeBsdfHairPrincipled');hair.parametrization='COLOR'
    if hasattr(hair,'model'):hair.model='CHIANG'
    hair.inputs['Color'].default_value=(*style['color'],1)
    hair.inputs['Roughness'].default_value=style['roughness']
    hair.inputs['Radial Roughness'].default_value=max(.25,min(.55,style['roughness']*.92))
    hair.inputs['IOR'].default_value=style['fiberIOR']
    hair.inputs['Offset'].default_value=math.radians(2)
    hair.inputs['Random Roughness'].default_value=.08
    info=n.new('ShaderNodeHairInfo');l.new(info.outputs['Random'],hair.inputs['Random'])
    if style.get('image') or style.get('texture'):
        t=n.new('ShaderNodeTexImage');t.image=bpy.data.images.load(style.get('image') or assets[style['texture']],check_existing=True)
        t.extension='EXTEND'
        uv=n.new('ShaderNodeAttribute');uv.attribute_name='lsFiberUV'
        l.new(uv.outputs['Vector'],t.inputs['Vector']);l.new(t.outputs['Color'],hair.inputs['Color'])
    output=n.new('ShaderNodeOutputMaterial');l.new(hair.outputs['BSDF'],output.inputs['Surface'])
    return m

def curve_update(data,geometry):
    pos=geometry['positions']
    arr=np.column_stack((pos[:,0],-pos[:,2],pos[:,1])).astype(np.float32).ravel()
    data.attributes['position'].data.foreach_set('vector',arr)
    data.attributes['radius'].data.foreach_set('value',geometry['radius'])
    data.update_tag()

def strand_object(part,vertices):
    geometry=curve_geometry(part,vertices)
    data=bpy.data.hair_curves.new(part['id'])
    data.add_curves([geometry['pointsPerCurve']]*geometry['count'])
    if data.attributes.get('radius') is None:data.attributes.new('radius','FLOAT','POINT')
    data.attributes.new('lsFiberUV','FLOAT_VECTOR','POINT').data.foreach_set('vector',geometry['uv'].ravel())
    curve_update(data,geometry)
    ob=bpy.data.objects.new(part['id'],data);scene.collection.objects.link(ob)
    data.materials.append(strand_material(part['material']))
    return ob,geometry['count'],len(geometry['positions'])

objects={};parts={part['id']:part for part in p['parts']};curves=set();curve_count=curve_points=0
# Modern hosted Cycles can render actual strand primitives. Older hosts
# retain the tested anisotropic polygon renderer; disclose the fallback.
curve_api=False
if hasattr(bpy.data,'hair_curves'):
    probe=bpy.data.hair_curves.new('LS curve capability probe')
    curve_api=hasattr(probe,'add_curves');bpy.data.hair_curves.remove(probe)
for part in p['parts']:
    id=part['id'];verts=frame_vertices(part,poses,0)
    if 'hairRender' in part and curve_api:
        objects[id],count,points=strand_object(part,verts);curves.add(id);curve_count+=count;curve_points+=points
    else:objects[id]=mesh(id,verts,part['indices'],part['material'],renderer_uv(part),bool(part.get('joinedSurface')))
# Inspect the actual node connections installed by the executing provider,
# not merely the requested style payload.
optical_evidence=[]
for part in p['parts']:
    profile=part['material'].get('physicalSurface')
    if profile not in ('skin/1','ocular/1','lip/1'):continue
    nodes=objects[part['id']].data.materials[0].node_tree.nodes
    bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    record=dict(part=part['id'],profile=profile,ior=bs.inputs['IOR'].default_value,
                colorLinked=bs.inputs['Base Color'].is_linked,roughnessLinked=bs.inputs['Roughness'].is_linked,
                normalLinked=bs.inputs['Normal'].is_linked,coat=bs.inputs['Coat Weight' if bpy.app.version >= (4,0,0) else 'Clearcoat'].default_value,
                specularLevel=bs.inputs['Specular IOR Level' if bpy.app.version >= (4,0,0) else 'Specular'].default_value,
                scatter=bs.inputs['Subsurface Weight' if bpy.app.version >= (4,0,0) else 'Subsurface'].default_value)
    if not record['colorLinked'] or not record['roughnessLinked'] or (profile in ('skin/1','lip/1') and (not record['normalLinked'] or record['scatter']<=0)):
        raise RuntimeError('Physical surface missing executing shader dependency: '+str(record))
    optical_evidence.append(record)
if optical_evidence:(out/'physical-surface-provider.json').write_text(json.dumps(optical_evidence,indent=2))
if any('hairRender' in part for part in p['parts']):
    # Linear masters are denoised by the native OIDN finish pipeline. For
    # direct hosted strand previews use the executing local Cycles denoiser.
    denoise_unavailable=None
    if curves and not p.get('linearPass'):
        try:
            scene.cycles.denoiser='OPENIMAGEDENOISE'
            scene.cycles.use_denoising=True
        except (TypeError,ValueError):
            # Some local Cycles builds omit OIDN entirely. Render the
            # requested samples without claiming denoising occurred.
            scene.cycles.use_denoising=False
            denoise_unavailable='This hosted Cycles build has no OIDN.'
    hair_provider=dict(denoiser='Cycles OIDN' if scene.cycles.use_denoising else None,denoiserUnavailable=denoise_unavailable,hairProvider='cycles-native-curves' if curves else 'anisotropic-mesh-fallback',curveCount=curve_count,curvePoints=curve_points,curveParts=len(curves))
    (out/'hair-provider.json').write_text(json.dumps(hair_provider));print(json.dumps(hair_provider),flush=True)
mats={m['id']:m for m in s['filmMaterials']}
for o in s['filmObjects']:
    # Bake validated set transforms into the mesh vertices; do not depend on
    # context-sensitive primitive-add operators or delayed object matrices.
    if o['shape']=='cube':
        verts=[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]
        faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    else:verts=[(-1,-1,0),(1,-1,0),(1,1,0),(-1,1,0)];faces=[(0,1,2,3)]
    a,b,c=[math.radians(t) for t in o['rotation']]
    M=Matrix.Translation(Vector(o['position']))@Matrix.Rotation(c,4,'Z')@Matrix.Rotation(b,4,'Y')@Matrix.Rotation(a,4,'X')@Matrix.Diagonal(Vector([x/2 for x in o['size']]+[1]))
    data=bpy.data.meshes.new(o['id']);data.from_pydata([xyz(M@Vector(v)) for v in verts],[],faces);data.update()
    uv=data.uv_layers.new(name='UVMap')
    repeat=mats[o['material']].get('repeat',1)
    for loop in data.loops:uv.data[loop.index].uv=[(0,0),(repeat,0),(repeat,repeat),(0,repeat)][loop.index%4]
    ob=bpy.data.objects.new(o['id'],data);scene.collection.objects.link(ob);data.materials.append(material(mats[o['material']]))
# Actual HDR environment.
world=bpy.data.worlds.new('LOM HDR environment');world.use_nodes=True;scene.world=world
if p.get('portrait') and hasattr(world.cycles,'sampling_method'):world.cycles.sampling_method='NONE'
n=world.node_tree.nodes;l=world.node_tree.links;env=n.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(assets[s['filmEnvironment']['asset']],check_existing=True)
tex=n.new('ShaderNodeTexCoord');mapping=n.new('ShaderNodeMapping');mapping.inputs['Rotation'].default_value=(0,0,math.radians(s['filmEnvironment']['rotation']));l.new(tex.outputs['Generated'],mapping.inputs['Vector']);l.new(mapping.outputs['Vector'],env.inputs['Vector']);l.new(env.outputs['Color'],n['Background'].inputs['Color']);n['Background'].inputs['Strength'].default_value=s['filmEnvironment']['strength']
for light in s['filmLights']:
    data=bpy.data.lights.new(light['name'],'AREA');data.shape='DISK';data.size=light['size'];data.energy=light['power']*45;data.color=tuple(min(1,c) for c in light['color'])
    ob=bpy.data.objects.new(light['id'],data);scene.collection.objects.link(ob);ob.location=xyz(light['position']);ob.rotation_euler=(Vector(xyz(light['target']))-ob.location).to_track_quat('-Z','Y').to_euler()
# Read the real OpenVDB file generated and verified by the sparse-volume worker.
at=s.get('filmAtmosphere')
if p.get('vdb'):
    vol=bpy.data.volumes.new('OpenVDB density');vol.filepath=p['vdb'];ob=bpy.data.objects.new('Atmosphere',vol);scene.collection.objects.link(ob)
    size=at['size'];lo=[a-b/2 for a,b in zip(at['center'],size)];r=at['field']['resolution']-1
    ob.matrix_world=C@Matrix.Translation(lo)@Matrix.Diagonal(Vector([v/r for v in size]+[1]))
    material_=bpy.data.materials.new('Scattering medium');material_.use_nodes=True;n=material_.node_tree.nodes;l=material_.node_tree.links;n.clear();em=n.new('ShaderNodeVolumePrincipled');em.inputs['Density'].default_value=at['density'];em.inputs['Color'].default_value=(*at['color'],1);em.inputs['Anisotropy'].default_value=at.get('anisotropy',0);output=n.new('ShaderNodeOutputMaterial');l.new(em.outputs['Volume'],output.inputs['Volume']);vol.materials.append(material_)
elif at and at.get('density',0)>0:raise RuntimeError('Hosted Cycles requires an OpenVDB field for nonzero atmosphere.')
cam=bpy.data.cameras.new('LOM camera');camera=bpy.data.objects.new('Camera',cam);scene.collection.objects.link(camera);scene.camera=camera
shot=p['shot'];cam.lens=shot['focal'];cam.sensor_width=36;cam.dof.use_dof=True
sc=shot.get('camera3d');c=s['filmCamera']
if sc:
    az,el=map(math.radians,(sc['azimuth'],sc['elevation']));target=np.array([sc['targetX'],sc['targetY'],sc['targetZ']]);start=target+sc['distance']*np.array([math.sin(az)*math.cos(el),math.sin(el),math.cos(az)*math.cos(el)]);end=start+np.array([sc.get('travelX',0),sc.get('travelY',0),sc.get('travelZ',0)]);cam.dof.aperture_fstop=sc.get('aperture',5.6)
else:target=np.array(c['target']);start=np.array(c['start']);end=np.array(c['end']);cam.dof.aperture_fstop=c['fstop']
# Compute normals over canonical joined surfaces from the *posed* renderer
# vertices. Independent per-part Catmull-Clark shrinks both sides of a seam;
# disabling it and sharing the area-weighted normals preserves the LS weld
# while leaving semantic objects editable in the canonical project.
joined={}
for part in p['parts']:
    if part.get('joinedSurface'):
        joined.setdefault(part['joinedSurface'],[]).append(part)
def preserve_joined():
    evidence=dict(parts=0,comparisons=0,maxGap=0.,independentSubdivision=0)
    for group in joined.values():
        points={};accum={};comp=[]
        for part in group:
            ob=objects[part['id']];data=ob.data;links=part['surfaceLinks']
            assert len(links)==len(data.vertices),'Joined surface link count changed'
            evidence['parts']+=1
            evidence['independentSubdivision']+=sum(m.type=='SUBSURF' for m in ob.modifiers)
            verts=np.empty(len(data.vertices)*3,np.float32);data.vertices.foreach_get('co',verts);verts=verts.reshape(-1,3).astype(np.float64)
            tris=np.asarray(part['indices'],dtype=np.int64).reshape(-1,3)
            a,b,c=verts[tris[:,0]],verts[tris[:,1]],verts[tris[:,2]]
            cross=np.cross(b-a,c-a);norm=np.zeros_like(verts)
            for col in range(3):np.add.at(norm,tris[:,col],cross)
            for link,point,n in zip(links,verts,norm):
                if link in points:
                    evidence['comparisons']+=1
                    evidence['maxGap']=max(evidence['maxGap'],float(np.linalg.norm(point-points[link])))
                else:points[link]=point
                accum[link]=accum.get(link,np.zeros(3))+n
            comp.append((data,links))
        normals={k:n/max(1e-20,float(np.linalg.norm(n))) for k,n in accum.items()}
        for data,links in comp:
            values=[tuple(normals[k]) for k in links]
            data.normals_split_custom_set_from_vertices(values)
    if evidence['independentSubdivision'] or evidence['maxGap']>2e-6:raise RuntimeError('Hosted Cycles joined surface opened: '+str(evidence))
    # Every shared vertex is assigned the identical canonical normal vector.
    # No independent normal calculation remains on either side of the seam.
    return evidence
clock=time.monotonic();curve_pose_evidence=[];joined_evidence=[]
for frame in range(p['frames']):
    if frame in p.get('restored',[]):continue
    t=frame/max(1,p['frames']-1) if p['mode']=='clip' else .5;e=t*t*(3-2*t)
    location=start+(end-start)*e;camera.location=xyz(location);camera.rotation_euler=(Vector(xyz(target))-camera.location).to_track_quat('-Z','Y').to_euler();cam.dof.focus_distance=(Vector(xyz(target))-camera.location).length
    for id,ob in objects.items():
        data=frame_vertices(parts[id],poses,frame)
        if id in curves:curve_update(ob.data,curve_geometry(parts[id],data))
        else:
            arr=np.column_stack((data[:,0],-data[:,2],data[:,1])).astype(np.float32).flatten()
            ob.data.vertices.foreach_set('co',arr);ob.data.update()
    if joined:
        joined_evidence.append(dict(frame=frame,**preserve_joined()))
    if curves and p.get('curvePoseEvidence'):
        digest=hashlib.sha256()
        for id in sorted(curves):
            data=objects[id].data
            coords=np.empty(len(data.points)*3,dtype=np.float32)
            data.attributes['position'].data.foreach_get('vector',coords)
            digest.update(coords.tobytes())
        curve_pose_evidence.append({'frame':frame,'positionsSHA256':digest.hexdigest()})
    if p.get('linearPass'):
        scene.render.image_settings.file_format='OPEN_EXR'
        scene.render.filepath=str(out/('linear-%04d.exr'%frame))
        bpy.ops.render.render(write_still=True)
        if frame==p['frames']//2:shutil.copyfile(scene.render.filepath,out/'master.exr')
        print(json.dumps(dict(frame=frame+1,frames=p['frames'])),flush=True)
        continue
    filepath=out/('frame-%04d.png'%frame);scene.render.filepath=str(filepath);bpy.ops.render.render(write_still=True)
    if frame==p['frames']//2:
        shutil.copyfile(filepath,out/'preview.png');scene.render.image_settings.file_format='OPEN_EXR';bpy.data.images['Render Result'].save_render(str(out/'master.exr'),scene=scene);scene.render.image_settings.file_format='PNG'
    print(json.dumps({'frame':frame+1,'frames':p['frames'],'seconds':round(time.monotonic()-clock,2)}),flush=True)

if curves and p.get('curvePoseEvidence'):
    hair_provider['actualCurvePoses']=curve_pose_evidence
    (out/'hair-provider.json').write_text(json.dumps(hair_provider))

if joined_evidence:
    (out/'joined-surface-provider.json').write_text(json.dumps(joined_evidence));print(json.dumps({'joinedSurfaces':joined_evidence}),flush=True)
