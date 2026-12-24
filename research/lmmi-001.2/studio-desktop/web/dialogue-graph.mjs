const graphSchema='lightek.utterance';
export const takeSchema='lightek.desktop.take-manifest';
const word=value=>typeof value==='string'&&value.length>0&&value.length<=100;
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

export function graphDocument(graph){
  if(graph?.schema!==graphSchema||graph.schema_version!==3||!['conversation','musical'].includes(graph.dialect)||
    !Array.isArray(graph.segments)||!graph.segments.length||graph.segments.length>64||
    !graph.segments.every(segment=>segment&&word(segment.id)&&typeof segment.text==='string'&&
      Number.isFinite(segment.start)&&Number.isFinite(segment.end)&&segment.start>=0&&segment.end>=segment.start&&
      segment.end<=120_000&&Array.isArray(segment.syllables)&&segment.syllables.length<=1000)||
    JSON.stringify(graph).length>1_000_000)throw new Error('Invalid timed utterance graph.');
  return graph;
}

export function validatePinned(take){
  if(take.pin===undefined)return;
  const pin=take.pin;
  if(!pin||!word(pin.revisionID)||!hash(pin.sha256)||!word(pin.createdAt)||
    (pin.graph!==null&&pin.graph?.take_ref?.take_id!==take.id)||
    (pin.graph!==null&&pin.graph?.take_ref?.revision_id!==pin.revisionID))throw new Error('Invalid pinned take manifest.');
  if(pin.graph)graphDocument(pin.graph);
}

export async function audioDigest(url){
  const source=await fetch(url).then(response=>response.arrayBuffer());
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',source));
  return [...bytes].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export async function pinTake(take,graph,revisionID){
  const digest=await audioDigest(take.audio);
  const snapshot=graph?JSON.parse(JSON.stringify(graph)):null;
  if(snapshot)snapshot.take_ref={take_id:take.id,revision_id:revisionID};
  return {sha256:digest,revisionID,createdAt:new Date().toISOString(),graph:snapshot};
}

export async function recoverTake(file){
  if(file?.format!==takeSchema||file.version!==1||!file.take?.pin||
    typeof file.take.audio!=='string'||!/^data:audio\/(wav|wave|x-wav|mpeg|mp4|ogg|webm|aiff|aac);base64,[A-Za-z0-9+/]+={0,2}$/.test(file.take.audio))
    throw new Error('Choose a Lightek pinned take manifest with audio.');
  validatePinned(file.take);
  if(await audioDigest(file.take.audio)!==file.take.pin.sha256)throw new Error('The take audio does not match the pinned revision.');
  return file.take;
}
