/** Resolve named Studio IDs from a lightek.cad-scene v1 artifact. */
export function openCadScene(scene, continuityHash) {
  if (scene?.format !== 'lightek.cad-scene' || scene.version !== 1 ||
      !/^[0-9a-f]{64}$/.test(scene.continuity_hash) ||
      (continuityHash !== undefined && scene.continuity_hash !== continuityHash)) {
    throw new TypeError('Invalid CAD scene or continuity hash.');
  }
  function find(collection, id) {
    if (!Object.prototype.hasOwnProperty.call(collection, id)) throw new RangeError('Unknown CAD reference ' + id + '.');
    return collection[id];
  }
  const anchor = id => find(scene.anchors, id);
  const geometry = id => find(scene.geometry, id);
  function camera(id = scene.active_camera_id) {
    const rig = find(scene.cameras, id);
    return {
      rig, mount: anchor(rig.anchor_id), target: anchor(rig.target_anchor_id),
      guide: rig.guide_anchor_id ? anchor(rig.guide_anchor_id) : null
    };
  }
  function target({target_type, target_id}) {
    if (target_type === 'geometry') {
      const part = geometry(target_id);
      return {part, mount: anchor(part.anchor_id)};
    }
    if (target_type === 'camera') return camera(target_id);
    throw new TypeError('Unknown CAD animation target type.');
  }
  return {anchor, geometry, camera, target, continuityHash: scene.continuity_hash, sceneHash: scene.scene_hash};
}
