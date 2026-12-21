import {cutoutPivot,defaultDepth,lipGuide} from './artwork.mjs';
import {createCharacter} from './characters.mjs';

const width=320,height=480;
const blank=()=>{
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  return canvas;
};

function plate(c,x,y,w,h,r,paint,edge='#1b262c'){
  c.fillStyle=paint;c.strokeStyle=edge;c.lineWidth=2;
  c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);
  c.quadraticCurveTo(x+w,y,x+w,y+r);c.lineTo(x+w,y+h-r);
  c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);
  c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);
  c.quadraticCurveTo(x,y,x+r,y);c.closePath();c.fill();c.stroke();
}
function dot(c,x,y,r,paint){
  c.fillStyle=paint;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function metal(c,y,h,color){
  const fill=c.createLinearGradient(0,y,0,y+h);
  fill.addColorStop(0,'#ece4d2');fill.addColorStop(.075,color);
  fill.addColorStop(.66,color);fill.addColorStop(1,'#34454b');
  return fill;
}
function segment(c,x,y,w,h,r,color){
  plate(c,x,y,w,h,r,metal(c,y,h,color));
  plate(c,x+4,y+6,w*.25,h-12,2,'#bbc5c243','#0000');
  dot(c,x+w/2,y+8,2.6,'#53676a');
}

export function fabricateCharacter({id,name,shell,coat,design,accessory}){
  if(typeof name!=='string'||!name.trim()||name.length>55||
    ![shell,coat].every(value=>/^#[\da-f]{6}$/i.test(value))||
    !['rounded','angular'].includes(design)||!['receiver','utility'].includes(accessory))
    throw new Error('Choose a character name, two colors, a shell profile and an accessory.');
  const layers={};
  function part(role,painter){
    const canvas=blank();
    painter(canvas.getContext('2d'));
    layers[role]={art:canvas.toDataURL('image/png'),x:0,y:0,opacity:1,depth:defaultDepth(role),
      joint:{pivot:cutoutPivot(role).slice(),rotation:0}};
  }
  for(const [side,arm,leg] of [['R',86,123],['L',213,171]]){
    part('upper_arm_'+side,c=>segment(c,arm,235,24,77,11,coat));
    part('forearm_'+side,c=>segment(c,arm-1,299,26,72,10,shell));
    part('hand_'+side,c=>{
      plate(c,arm-3,352,30,39,9,metal(c,352,39,shell));
      plate(c,arm+4,370,17,8,3,'#33484e');
    });
    part('thigh_'+side,c=>segment(c,leg,349,29,62,9,coat));
    part('shin_'+side,c=>segment(c,leg-2,397,33,65,8,shell));
    part('foot_'+side,c=>segment(c,leg-8,451,46,22,9,'#46575a'));
  }
  part('hips',c=>plate(c,114,326,92,40,13,metal(c,326,40,'#546167')));
  part('torso',c=>{
    plate(c,106,215,108,124,design==='rounded'?26:11,metal(c,215,124,coat));
    plate(c,120,234,80,38,6,'#263b40');
    plate(c,131,245,58,9,4,shell);
    plate(c,113,308,94,13,4,'#3a484d');
    if(accessory==='utility'){
      plate(c,174,278,29,37,5,metal(c,278,37,'#ca9f4e'));
      dot(c,188,285,2.8,'#283638');
    }else{
      dot(c,188,295,10,'#30484d');dot(c,188,295,5,'#bbf0df');
    }
  });
  part('head',c=>{
    const radius=design==='rounded'?39:15;
    plate(c,101,70,118,141,radius,metal(c,70,141,shell));
    plate(c,118,111,84,33,13,'#22373c');
    for(const x of [138,182]){
      dot(c,x,126,9,'#49626a');dot(c,x,126,5,'#b5eee2');dot(c,x-2,124,2,'#e9fff7');
    }
    plate(c,134,159,52,9,4,'#253a40');
    plate(c,134,181,52,5,2,'#ffffff43','#0000');
    if(accessory==='receiver'){
      plate(c,206,86,16,47,6,'#64787d');
      plate(c,211,58,6,34,3,'#d6b174');dot(c,214,57,5,'#f6d19b');
    }else{
      plate(c,106,88,108,13,4,'#d4ae62');dot(c,112,129,6,'#40535a');dot(c,208,129,6,'#40535a');
    }
  });
  const face=lipGuide([[.42,.34],[.58,.34],[.5,.337],[.5,.345]]);
  return {...createCharacter(id,name.trim(),blank().toDataURL('image/png')),...face,layers,layerMode:'flat'};
}
