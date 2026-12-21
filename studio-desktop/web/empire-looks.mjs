// Source pixel landmarks, kept apart from the generic reference compiler.
const faces={
  0:[271,72,94,116,283,124,321,119,299,141,301,154,19],
  1:[272,94,86,106,286,145,321,140,300,159,303,170,16],
  2:[402,68,74,94,412,104,442,100,421,120,425,135,11],
  3:[254,61,130,155,291,122,348,122,319,145,319,167,23],
  4:[414,61,74,94,425,99,454,95,433,115,437,131,11],
  5:[447,58,58,61,455,80,474,78,458,91,462,97,8],
  6:[250,69,138,170,289,136,350,136,319,165,319,191,23],
  7:[250,69,138,170,289,136,350,136,319,164,319,190,23],
  8:[286,119,67,70,304,149,333,149,318,162,318,172,11],
  10:[283,86,76,91,318,117,343,116,344,135,340,151,10],
  12:[403,65,74,94,413,102,443,98,422,118,426,131,11]
};
const ellipse=(x,y,a,b)=>Array.from({length:32},(_,i)=>[Math.round(x+a*Math.cos(i*Math.PI/16)),Math.round(y+b*Math.sin(i*Math.PI/16))]);
export function empireRecipe(index,actors){
  const regions=[],add=(group,name,material,outline)=>regions.push({group,name,material,outline});
  const polygon=(name,material,points)=>add('Set',name,material,points.split(' ').map(p=>p.split(',').map(Number)));
  if([0,1,2,4,12].includes(index)){
    polygon('gallery','stone','0,42 91,81 110,169 0,209');
    polygon('balcony','stone','527,92 639,45 639,193 534,163');
  }
  if([3,6,7,8,10].includes(index)){
    const [x,y,r]=index===8?[207,170,109]:[25,164,145];
    add('Set','vault','metal',ellipse(x,y,r,r).map(([a,b])=>[Math.max(0,a),b]));
  }
  if([5,9,11].includes(index)){
    polygon('sky','sky','0,0 639,0 639,161 575,149 502,157 417,148 347,168 244,153 133,168 0,143');
    polygon('terrace','stone','0,297 146,269 321,263 535,261 639,284 639,359 0,359');
  }
  if(index===11){
    for(const [j,x,y,r] of [[1,81,185,16],[2,133,112,15],[3,470,106,14],[4,509,71,11],[5,552,143,18],[6,600,174,11]]){
      add('Set','lantern'+j,'emission',ellipse(x,y,r,r*1.58));
    }
  }
  if(index===9)polygon('lamp','metal','5,16 38,16 50,38 41,87 29,104 20,104 11,87 2,43');
  if(index===5)polygon('microphone','metal','424,103 446,102 453,109 445,140 437,144 433,329 425,329 428,142 416,134');
  let face;
  for(const {name,chibiRig:r} of actors){
    for(const p of r.parts){
      const material=r.name==='Microphone'?'metal':p.name==='head'?'hair':p.name.startsWith('hand')?'skin':'cloth';
      add(name,p.name,material,p.outline);
    }
    if(r.name!=='Lead'||!faces[index])continue;
    const [x,y,w,h,lx,ly,rx,ry,nx,ny,mx,my,mw]=faces[index];
    face={group:name,box:[x,y,w,h],eyes:[[lx,ly],[rx,ry]],mouth:[mx,my,mw],nose:[nx,ny]};
    if(index===0||index===1)add(name,'diadem','gold',ellipse(322,index===0?53:78,18,12));
    const base=regions.find(p=>p.group===name&&p.name==='torso');
    if(base&&['Guardian','Crown'].includes(name))base.material='metal';
  }
  return {regions,face};
}
