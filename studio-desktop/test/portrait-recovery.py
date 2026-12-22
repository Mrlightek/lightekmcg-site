"""A resumed portrait must match both pose data and the renderer inputs."""
from pathlib import Path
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


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:check(Path(tmp))
    print('PASS recovery rejects corrupt frames, changed shots, poses and textures')
