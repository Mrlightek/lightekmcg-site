const project=(x,y,z)=>[640+460*x/z,360+460*(1.6-y)/z];

function polygon(c,fill,points,stroke) {
  c.beginPath();
  points.forEach((point,i)=>i?c.lineTo(...project(...point)):c.moveTo(...project(...point)));
  c.closePath();
  c.fillStyle=fill;
  c.fill();
  if(stroke){c.strokeStyle=stroke;c.lineWidth=.8;c.stroke();}
}

function shade(color,amount) {
  const rgb=[1,3,5].map(start=>Math.round(Math.min(255,parseInt(color.slice(start,start+2),16)*amount)));
  return `rgb(${rgb.join(',')})`;
}

function wall(c,color,l,r,b,t,z) {
  polygon(c,color,[[l,b,z],[r,b,z],[r,t,z],[l,t,z]]);
}

function floor(c,color,l,r,n,f,y=0,stroke) {
  polygon(c,color,[[l,y,n],[r,y,n],[r,y,f],[l,y,f]],stroke);
}

function box(c,color,l,r,b,t,n,f) {
  if(l>0)polygon(c,shade(color,.78),[[l,b,f],[l,b,n],[l,t,n],[l,t,f]]);
  if(r<0)polygon(c,shade(color,.72),[[r,b,n],[r,b,f],[r,t,f],[r,t,n]]);
  if(t<=1.6)floor(c,shade(color,1.16),l,r,n,f,t);
  else if(b>=1.6)floor(c,shade(color,.64),l,r,n,f,b);
  wall(c,color,l,r,b,t,n);
}

function legacyFurniture(c,prop) {
  const {x,z,width,depth,height,kind,color}=prop;
  const l=x-width/2,r=x+width/2,n=z-depth/2,f=z+depth/2;
  const seat=kind==='chair'?prop.seat:height;
  const thickness=kind==='desk'?.055:.07;
  const leg=Math.min(.055,width*.16,depth*.16);
  floor(c,'#120d0b55',l,r,n,f,.002);
  const legs=(at)=>[l+.025,r-.025-leg].forEach(side=>
    box(c,shade(color,.63),side,side+leg,0,seat-thickness,at,at+leg));
  legs(f-leg-.025);
  if(kind==='chair')box(c,shade(color,.91),l,r,seat,height,f-.075,f);
  legs(n+.025);
  box(c,color,l,r,seat-thickness,seat,n,f);
}

function furniture(c,prop) {
  if(!prop.yaw&&['chair','desk','bench'].includes(prop.kind)){legacyFurniture(c,prop);return;}
  const {x,z,width,depth,height,kind,color}=prop;
  const yaw=(prop.yaw??0)*Math.PI/180, cosine=Math.cos(yaw),sine=Math.sin(yaw);
  const point=([localX,y,localZ])=>[x+localX*cosine+localZ*sine,y,z-localX*sine+localZ*cosine];
  const piece=(fill,l,r,b,t,n,f)=>{
    const verts=[[l,b,n],[r,b,n],[r,b,f],[l,b,f],[l,t,n],[r,t,n],[r,t,f],[l,t,f]].map(point);
    const faces=[[0,1,5,4,1],[1,2,6,5,.82],[2,3,7,6,.66],[3,0,4,7,.75],[4,5,6,7,1.16],[3,2,1,0,.64]];
    const area=ids=>ids.map(i=>project(...verts[i])).reduce((sum,pos,i,all)=>{
      const next=all[(i+1)%all.length];
      return sum+pos[0]*next[1]-next[0]*pos[1];
    },0);
    faces.filter(face=>area(face.slice(0,4))<0).sort((a,b)=>
      b.slice(0,4).reduce((n,i)=>n+verts[i][2],0)-a.slice(0,4).reduce((n,i)=>n+verts[i][2],0))
      .forEach(face=>polygon(c,shade(fill,face[4]),face.slice(0,4).map(i=>verts[i])));
  };
  const l=-width/2,r=width/2,n=-depth/2,f=depth/2;
  polygon(c,'#120d0b55',[[l,.002,n],[r,.002,n],[r,.002,f],[l,.002,f]].map(point));
  if(kind==='plinth'||kind==='counter'){piece(color,l,r,0,height,n,f);return;}
  if(kind==='sign'){
    const board=height*.74;
    piece(color,-.045,.045,0,board,n+.03,f-.03);
    piece(color,l,r,board,height,n,n+.07);
    const a=project(...point([l,board,n-.002])),b=project(...point([r,board,n-.002]));
    const center=project(...point([0,(height+board)/2,n-.003])),w=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(Math.cos(yaw)>0&&w>6){
      c.save();c.translate(...center);c.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));
      c.fillStyle=prop.ink;c.textAlign='center';c.textBaseline='middle';
      const size=Math.min(w/5,Math.abs(project(...point([0,height,n]))[1]-center[1])*1.1);
      c.font=(prop.recipe==='plaque'?'bold '+size+'px serif':'bold '+size+'px sans-serif');
      if(prop.recipe==='neon'){c.shadowColor=prop.ink;c.shadowBlur=8;}
      if(prop.recipe==='theater')c.strokeStyle=prop.ink,c.strokeRect(-w*.46,-size*.72,w*.92,size*1.45);
      c.fillText(prop.lettering,0,0,w*.88);c.restore();
    }
    return;
  }
  if(kind==='shelf'){
    piece(color,l,l+.05,0,height,n,f);piece(color,r-.05,r,0,height,n,f);
    for(let i=0;i<4;i++){const top=height*(i+1)/4;piece(color,l,r,top-.04,top,n,f);}
    return;
  }
  const seat=kind==='chair'?prop.seat:height, thickness=kind==='desk'?.055:.07;
  const leg=Math.min(.055,width*.16,depth*.16);
  const legs=at=>[l+.025,r-.025-leg].forEach(side=>piece(color,side,side+leg,0,seat-thickness,at,at+leg));
  legs(f-leg-.025);
  if(kind==='chair')piece(color,l,r,seat,height,f-.075,f);
  legs(n+.025);piece(color,l,r,seat-thickness,seat,n,f);
}

export function drawMeasuredStage(c,set) {
  const {width,depth,height,wallColor,floorColor,doorway:door}=set;
  const l=-width/2,r=width/2,n=.65;
  c.fillStyle='#211c19';
  c.fillRect(-6500,-3500,14300,8000);

  if(set.walls?.back!==false&&door.enabled){
    const a=door.x-door.width/2,b=door.x+door.width/2;
    wall(c,'#251e1c',a,b,0,door.height,depth);
    wall(c,wallColor,l,a,0,height,depth);
    wall(c,wallColor,b,r,0,height,depth);
    wall(c,wallColor,a,b,door.height,height,depth);
    for(const x of [a,b-.044])wall(c,shade(wallColor,.63),x,x+.044,0,door.height,depth-.006);
    wall(c,shade(wallColor,.63),a,b,door.height-.044,door.height,depth-.006);
  } else if(set.walls?.back!==false)wall(c,wallColor,l,r,0,height,depth);

  for(const [side,x] of [['left',l],['right',r]]){
    if(set.walls?.[side]===false)continue;
    polygon(c,shade(wallColor,x<0?.73:.85),[[x,0,n],[x,0,depth],[x,height,depth],[x,height,n]]);
  }
  floor(c,shade(wallColor,.59),l,r,n,depth,height);
  floor(c,floorColor,l,r,n,depth);
  for(let x=l;x<r;x+=.48){
    floor(c,shade(floorColor,Math.floor((x-l)/.48+1e-6)%2?.94:1.03),x,Math.min(x+.48,r),n,depth,.001,'#1f191850');
  }
  const drawables=set.props.map(prop=>({z:prop.z,draw:()=>furniture(c,prop)}));
  for(const divider of set.dividers??[]){
    drawables.push({z:(divider.z1+divider.z2)/2,draw:()=>{
      const dx=divider.x2-divider.x1,dz=divider.z2-divider.z1,length=Math.hypot(dx,dz),half=divider.thickness/2;
      const x=dz/length*half,z=-dx/length*half;
      const corners=[[divider.x1+x,divider.z1+z],[divider.x2+x,divider.z2+z],
        [divider.x2-x,divider.z2-z],[divider.x1-x,divider.z1-z]];
      for(const i of [2,3,1,0]){
        const [a,b]=[corners[i],corners[(i+1)%4]];
        polygon(c,shade(divider.color,i%2?.8:1),[[a[0],0,a[1]],[b[0],0,b[1]],
          [b[0],divider.height,b[1]],[a[0],divider.height,a[1]]]);
      }
      polygon(c,shade(divider.color,1.12),corners.map(([x,z])=>[x,divider.height,z]));
    }});
  }
  drawables.sort((a,b)=>b.z-a.z).forEach(item=>item.draw());
}
