const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;
  return value>>>0;
});
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}

const encoder=new TextEncoder();
// Stored ZIP entries keep the original reference pixels and require no codec.
export function referenceZip(files){
  const local=[],central=[];
  let offset=0,centralSize=0;
  for(const [path,bytes] of files){
    const name=encoder.encode(path),crc=crc32(bytes),size=bytes.length;
    const header=new Uint8Array(30),index=new Uint8Array(46);
    const l=new DataView(header.buffer),c=new DataView(index.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);
    l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,size,true);l.setUint32(22,size,true);
    l.setUint16(26,name.length,true);
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);
    c.setUint16(8,0x800,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);
    c.setUint32(20,size,true);c.setUint32(24,size,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);
    local.push(header,name,bytes);
    central.push(index,name);
    offset+=header.length+name.length+size;
    centralSize+=index.length+name.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);
  e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}

const textFile=(name,value)=>[name,encoder.encode(value)];
export function compileReferencePack({profile,characters,prompt},assets){
  const files=[textFile('prompt.txt',prompt+'\n')];
  const cast=characters.map(({id,identity,acting,views})=>{
    const images=Object.fromEntries(Object.entries(views).map(([view,path])=>{
      const data=assets[path].data,kind=data.slice(11,data.indexOf(';'));
      const filename=path+'.'+(kind==='jpeg'?'jpg':kind);
      files.push([filename,Uint8Array.from(atob(data.split(',')[1]),ch=>ch.charCodeAt(0))]);
      return [view,filename];
    }));
    return {id,identity,acting,images};
  });
  const {id,name,preset,style,locked}=profile;
  files.push(textFile('manifest.json',JSON.stringify({
    format:'lightek.reference-pack',version:1,series:{id,name,preset,style,locked},prompt:'prompt.txt',cast
  },null,2)+'\n'));
  return referenceZip(files);
}
