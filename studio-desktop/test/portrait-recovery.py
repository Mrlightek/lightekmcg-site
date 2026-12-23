"""A resumed portrait must match both pose data and the renderer inputs."""
from pathlib import Path
import hashlib
import json
import sys
import tempfile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_jobs
film_jobs.command()
from film.portrait_finish import restore_frames, oiio, np


def check(root):
    source=root/'old'
    output=root/'new'
    for folder in (source,output):
        folder.mkdir()
        (folder/'rig-0-1-baseMap.jpeg').write_bytes(b'fixture')
    plan=dict(width=8,height=8,frames=3,assets={},shot={'lens':85})
    (source/'cycles-scene.json').write_text(json.dumps(plan))
    poses=dict(head=np.ones((3,5,3),dtype=np.float32))
    np.savez(source/'cycles-poses.npz',**poses)
    f=oiio.ImageOutput.create(str(source/'linear-0000.exr'))
    assert f.open(str(source/'linear-0000.exr'),oiio.ImageSpec(8,8,3,oiio.FLOAT))
    assert f.write_image(np.ones((8,8,3),np.float32))
    f.close()
    (source/'linear-0001.exr').write_bytes(b'incomplete')
    assert restore_frames(source,output,plan,poses)==[0]
    assert not (output/'linear-0001.exr').exists()
    for config,rig in [(dict(plan,shot={'lens':65}),poses),(plan,dict(head=poses['head']*2))]:
        try:restore_frames(source,output,config,rig)
        except ValueError:continue
        raise AssertionError('Mismatched frames reused')
    (output/'rig-0-1-baseMap.jpeg').write_bytes(b'changed')
    try:restore_frames(source,output,plan,poses)
    except ValueError:return
    raise AssertionError('Changed texture was ignored')


def standalone(root):
    source=root/'native-old';out=root/'native-new'
    source.mkdir();out.mkdir()
    plan=dict(width=8,height=8,frames=3,assets={},shot={'lens':85},scene={'renderer':'cycles'})
    (source/'cycles-scene.json').write_text(json.dumps(plan))
    poses=dict(head=np.ones((3,5,3),dtype=np.float32));np.savez(source/'cycles-poses.npz',**poses)
    manifest={}
    for i in range(3):
        path=source/f'frame-{i:04d}.png'
        f=oiio.ImageOutput.create(str(path));assert f.open(str(path),oiio.ImageSpec(8,8,3,oiio.UINT8))
        assert f.write_image(np.full((8,8,3),i+3,np.uint8));f.close()
        manifest[str(i)]=hashlib.sha256(path.read_bytes()).hexdigest()
    # No matching EXR for frame 1; corrupt frame 2. Only frame 0 is recoverable.
    (source/'frame-0002.png').write_bytes(b'not a render')
    (source/'cycles-frames.json').write_text(json.dumps(manifest))
    assert restore_frames(source,out,plan,poses)=={'0':manifest['0']}
    assert (out/'frame-0000.png').read_bytes()==(source/'frame-0000.png').read_bytes()
    assert not (out/'frame-0001.png').exists()
    assert not (out/'frame-0002.png').exists()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        check(Path(tmp));standalone(Path(tmp))
    print('PASS recovery rejects corrupt frames, changed shots, poses and textures')
