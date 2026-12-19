const digest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);

export function validDialogueHandoff(value){
  return value&&['AM','AN'].includes(value.mission)&&typeof value.title==='string'&&
    value.title.trim().length>0&&value.title.length<=100&&Number.isInteger(value.turn)&&
    value.turn>=1&&value.turn<=30&&digest(value.audioDigest)&&typeof value.reviewOnly==='boolean'&&
    (value.mission!=='AN'||value.reviewOnly);
}

export async function importDialogueHandoff({receiptFile,takeFile,turn,text,authorized,cleared}){
  if(!authorized)throw new Error('Confirm permission to use these recordings.');
  if(!receiptFile?.size||receiptFile.size>2_000_000||!takeFile?.size||takeFile.size>6_000_000)
    throw new Error('Choose the LMMI timeline receipt and a rendered WAV take.');
  const receipt=JSON.parse(await receiptFile.text());
  const record=receipt.turns?.[turn-1], take=record?.take;
  if(receipt.operation!=='lmmi.dialogue.voice.v1'||receipt.strategy!=='clarity'||receipt.external_inference!==false||
    receipt.sample_rate!==16000||!Array.isArray(receipt.turns)||receipt.turns.length>30||
    take?.operation!=='lmmi.dialogue.clarity.v1'||take.time_pitch_modified!==false||record.text!==text||
    !digest(take.sha256)||!digest(take.dry_sha256))
    throw new Error('Choose a clarity-mode take whose receipt matches this dialogue exactly.');
  const bytes=await takeFile.arrayBuffer();
  const header=new DataView(bytes);
  if(bytes.byteLength<44||header.getUint32(0)!==0x52494646||header.getUint32(8)!==0x57415645)
    throw new Error('Choose the original LMMI WAV.');
  const actual=await crypto.subtle.digest('SHA-256',bytes);
  const audioDigest=[...new Uint8Array(actual)].map(value=>value.toString(16).padStart(2,'0')).join('');
  if(audioDigest!==take.sha256&&audioDigest!==take.dry_sha256)
    throw new Error('This WAV does not match the selected receipt turn.');
  const mission=receipt.preflight?.continuity_guard===true?'AN':'AM';
  const provenance={mission,title:receipt.title,turn,audioDigest,reviewOnly:mission==='AN'||!cleared};
  if(!validDialogueHandoff(provenance))throw new Error('The take receipt is incomplete.');
  return {provenance,blob:new Blob([bytes],{type:'audio/wav'})};
}
