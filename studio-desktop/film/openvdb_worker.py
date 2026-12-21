"""Isolated optional OpenVDB Python runtime. No file paths from LOM."""
import json,sys
from pathlib import Path
import numpy as np
try:
    import openvdb as vdb
except ImportError:
    import pyopenvdb as vdb

def main():
    if sys.argv[1]=='--probe':
        print(json.dumps({'version':'.'.join(map(str,vdb.LIBRARY_VERSION))}));return
    out=Path(sys.argv[1]);cfg=json.load(sys.stdin);n=cfg['resolution'];seed=cfg['seed'];strength=cfg['variation']
    assert type(n) is int and 16<=n<=96 and type(seed) is int and 0<=seed<=2147483647 and 0<=strength<=1
    # Index-space density: smooth layered mist, seeded phase and empty voxels.
    rng=np.random.default_rng(seed);x,y,z=np.meshgrid(*[np.linspace(0,1,n,dtype=np.float32)]*3,indexing='ij')
    waves=np.zeros_like(x)
    for frequency,weight in [(3,1),(7,.36),(15,.12)]:
        phase=rng.uniform(0,2*np.pi,3)
        waves+=weight*np.sin(frequency*x+phase[0])*np.sin(frequency*y+phase[1])*np.cos(frequency*z+phase[2])
    mask=np.clip(1-abs(y-.30)*2.2,0,1)*np.minimum(1,np.minimum(x,1-x)*8)*np.minimum(1,np.minimum(z,1-z)*8)
    data=np.maximum(0,mask*(.60+strength*waves)).astype(np.float32)
    data[data<.008]=0
    g=vdb.FloatGrid();g.name='density';g.copyFromArray(data);g.gridClass=vdb.GridClass.FOG_VOLUME
    try:g.prune()
    except AttributeError:pass
    path=out/'atmosphere.vdb';vdb.write(str(path),grids=[g])
    loaded=vdb.read(str(path),'density');recovered=np.zeros_like(data);loaded.copyToArray(recovered)
    assert np.array_equal(data,recovered),'OpenVDB density round trip changed voxels'
    # Mitsuba expects the array in z,y,x order.
    np.save(out/'atmosphere-density.npy',recovered.transpose(2,1,0).copy(),allow_pickle=False)
    print(json.dumps({'engine':'OpenVDB','version':'.'.join(map(str,vdb.LIBRARY_VERSION)),'activeVoxels':loaded.activeVoxelCount(),'resolution':n,'min':float(recovered.min()),'max':float(recovered.max()),'roundTrip':True}))
if __name__=='__main__':main()
