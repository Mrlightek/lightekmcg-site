import {meshSurface,meshVertexNormals} from './mesh-topology.mjs';
import {traceSurfaceArtwork,traceSurfaceMapping,traceTriangleUVs} from './mesh-trace-surface.mjs';
import {interleaved} from './stage3d-geometry.mjs';

// CPU-side mesh buffers and traced atlases are shared by both Stage renderers.
const meshes=new WeakMap();
export function preparedStageMesh(object){
  if(object.kind!=='mesh')return null;
  const surface=meshSurface(object);
  if(!surface?.length)return null;
  const mapping=traceSurfaceMapping(object.topology),key=mapping??surface;
  if(!meshes.has(key)){
    let bottom=Infinity;
    for(let i=1;i<surface.length;i+=3)bottom=Math.min(bottom,surface[i]);
    const normals=object.topology?.nose?meshVertexNormals(object.topology):null;
    meshes.set(key,{data:interleaved(surface,false,mapping?traceTriangleUVs(object.topology,mapping):null,normals),bottom,mapping});
  }
  return meshes.get(key);
}

export function preparedStageArtwork(mesh){
  return mesh?.mapping?traceSurfaceArtwork(mesh.mapping):null;
}
