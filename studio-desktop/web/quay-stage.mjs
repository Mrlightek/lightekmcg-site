// The quay is drawn in stage coordinates so a camera move reveals different
// parts of the same set. The wave phase is evaluated at the cut's sample time.
export function drawQuay(c, time, seed) {
  const fill=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const shape=(color,points)=>{
    c.beginPath();
    c.moveTo(...points[0]);
    for(const point of points.slice(1))c.lineTo(...point);
    c.closePath();
    c.fillStyle=color;
    c.fill();
  };
  const sky=c.createLinearGradient(0,0,0,391);
  sky.addColorStop(0,'#0a1327');
  sky.addColorStop(.64,'#354e62');
  sky.addColorStop(1,'#a97167');
  fill(sky,-2800,-1800,6880,2250);
  for(let i=0;i<11;i++){
    const x=(i*419+seed*17)%2650-540;
    const y=85+(i*31)%188;
    c.save();
    c.translate(x,y);
    c.scale(1,.12+((i*7)%4)*.025);
    const haze=c.createRadialGradient(0,0,12,0,0,220+i%3*42);
    haze.addColorStop(0,i%2?'#15233788':'#513f5785');
    haze.addColorStop(1,'#161e3400');
    fill(haze,-310,-310,620,620);
    c.restore();
  }
  shape('#25354b',[[-2200,376],[-430,341],[-230,313],[-93,291],[41,306],[195,264],[295,301],
    [409,316],[577,356],[755,359],[943,318],[1099,287],[1260,306],[1451,278],[2100,319],[3500,369]]);
  shape('#1c2b3d',[[-2200,386],[-200,344],[-9,327],[77,352],[222,341],[418,374],[790,377],
    [1006,352],[1152,320],[1361,334],[1650,314],[3500,385]]);
  const water=c.createLinearGradient(0,372,0,570);
  water.addColorStop(0,'#526477');
  water.addColorStop(.3,'#294a62');
  water.addColorStop(1,'#15273c');
  fill(water,-2600,380,6500,350);
  for(let i=0;i<90;i++){
    const depth=(i/89)**2;
    const y=384+depth*196;
    const x=((i*647+seed*73)%2840)-800+Math.sin(time*(1.9-depth)+i)*35*depth;
    const width=15+(i%9+1)*depth*16;
    fill(i%5===0?'#d79d7348':i%2?'#aab8be37':'#11203848',x,y,width,1+depth*2);
  }
  for(const [x,y,size] of [[68,374,.65],[306,386,.82],[880,382,1],[1240,374,.58]]){
    const bob=Math.sin(time*1.35+x)*size*1.7;
    shape('#172632',[[x-28*size,y+bob],[x+30*size,y+bob],[x+17*size,y+7*size+bob],[x-18*size,y+6*size+bob]]);
    fill('#1e2a39',x-3*size,y-40*size+bob,2*size,40*size);
    fill('#f4ae65',x-4*size,y-41*size+bob,3*size,3*size);
  }
  const decking=c.createLinearGradient(0,491,0,800);
  decking.addColorStop(0,'#353746');
  decking.addColorStop(1,'#171e2d');
  fill(decking,-2700,501,6800,1700);
  fill('#182530',-2600,465,6600,15);
  fill('#614d4c',-2600,465,6600,3);
  for(let i=-6;i<10;i++){
    const x=i*212;
    fill('#252f3e',x,449,11,84);
    fill('#66616d',x+2,451,2,80);
  }
  for(let i=0;i<12;i++){
    const y=514+i*i*2.4;
    fill('#161e2b',-2700,y,6800,1.6+i*.11);
    fill('#7d6b6a44',-2700,y+2,6800,1.3);
  }
  const x=1022;
  fill('#1a2631',x-7,308,14,270);
  fill('#625a60',x-4,310,2.7,270);
  const glow=c.createRadialGradient(x,290,3,x,291,108);
  glow.addColorStop(0,'#ffd084bb');glow.addColorStop(.23,'#f39c5857');glow.addColorStop(1,'#f39c5800');
  fill(glow,x-109,182,218,218);
  shape('#202734',[[x-15,282],[x,267],[x+15,282]]);
  fill('#f8bc79',x-8,283,16,21);
  fill('#ffe4a1',x-4,285,4,17);
  fill('#26303e',x-13,304,26,5);
}

export function drawLanternAction(c,{x,y,w,h,mirror,progress,time}) {
  const lifted=Math.min(1,Math.max(0,(progress-.18)/.58));
  const rise=lifted*lifted*(3-2*lifted);
  const shoulder=[x+w*(mirror?.23:.77),y+h*.59];
  const hand=[x+w*(mirror?-.19:1.19),y+h*(.89-.29*rise)];
  const elbow=[shoulder[0]+(hand[0]-shoulder[0])*.54,shoulder[1]+h*(.25-.05*rise)];
  const scale=h/480;
  c.lineCap='round';
  c.lineJoin='round';
  const arm=(width,color)=>{
    c.beginPath();
    c.moveTo(...shoulder);
    c.quadraticCurveTo(...elbow,hand[0],hand[1]+5*scale);
    c.lineWidth=width*scale;c.strokeStyle=color;c.stroke();
  };
  arm(27,'#172833');
  arm(19,mirror?'#764135':'#3c6b68');
  const [hx,hy]=hand;
  c.lineWidth=3*scale;
  c.strokeStyle='#b69469';
  c.beginPath();
  c.moveTo(hx-13*scale,hy+24*scale);
  c.quadraticCurveTo(hx-18*scale,hy-11*scale,hx,hy-7*scale);
  c.quadraticCurveTo(hx+18*scale,hy-11*scale,hx+13*scale,hy+24*scale);
  c.stroke();
  const glow=c.createRadialGradient(hx,hy+36*scale,4*scale,hx,hy+36*scale,76*scale);
  glow.addColorStop(0,'#ffe091a0');
  glow.addColorStop(.28,'#fcb46966');
  glow.addColorStop(1,'#e8732900');
  c.fillStyle=glow;c.fillRect(hx-76*scale,hy-40*scale,152*scale,152*scale);
  c.fillStyle='#252832';c.fillRect(hx-15*scale,hy+17*scale,30*scale,40*scale);
  c.fillStyle='#ffb663';c.fillRect(hx-9*scale,hy+24*scale,18*scale,25*scale);
  c.fillStyle='#ffedab';c.fillRect(hx-(1+Math.sin(time*9))*scale,hy+30*scale,4*scale,16*scale);
  c.fillStyle='#7a5945';c.fillRect(hx-17*scale,hy+52*scale,34*scale,6*scale);
  c.fillStyle=mirror?'#875545':'#b06b50';
  c.beginPath();c.ellipse(hx,hy,9*scale,5.6*scale,-.14,0,Math.PI*2);c.fill();
  c.strokeStyle='#ffba8260';c.lineWidth=scale;
  for(let finger=-1;finger<=1;finger++){
    const x=hx+finger*4*scale;
    c.beginPath();c.moveTo(x,hy-3*scale);c.lineTo(x+scale,hy+3*scale);c.stroke();
  }
}
