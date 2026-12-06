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

function furniture(c,prop) {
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
  [...set.props].sort((a,b)=>b.z-a.z).forEach(prop=>furniture(c,prop));
}
