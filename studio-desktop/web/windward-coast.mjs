// Layers share stage coordinates. Camera travel shifts the dune grass more
// than the headlands, and the kite pose is deterministic at every frame.
export function drawWindwardCoast(c,time,pan,seed){
  const shape=(color,points)=>{
    c.fillStyle=color;c.beginPath();
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.closePath();c.fill();
  };
  const band=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const stroke=(color,width,points)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.stroke();
  };
  const sky=c.createLinearGradient(0,-150,0,510);
  for(const [stop,color] of [[0,'#092536'],[.3,'#26606c'],[.67,'#d48970'],[.83,'#ffcc8c'],[1,'#e79060']])sky.addColorStop(stop,color);
  band(-3000,-2500,7500,3400,sky);
  c.save();c.translate(pan*.14,0);
  const sun=c.createRadialGradient(690,347,33,690,347,144);
  sun.addColorStop(0,'#ffe6a3c0');sun.addColorStop(1,'#ffd3a000');
  band(540,197,300,300,sun);
  c.fillStyle='#ffe9af';c.beginPath();c.arc(690,347,52,0,Math.PI*2);c.fill();
  for(let i=0;i<13;i++){
    const x=((i*281+seed*13)%2130)-400, y=71+(i*41)%250;
    shape(i%3?'#ffd9a319':'#e4bdd236',[[x-110,y],[x+60,y-4],[x+143,y+1],[x+39,y+6]]);
  }
  shape('#6c6868',[[-2800,409],[-200,345],[42,305],[140,333],[236,318],[364,359],[470,396],
    [796,409],[930,379],[1038,341],[1154,367],[1385,323],[1870,378],[3100,412]]);
  shape('#285960',[[-3000,430],[-180,377],[15,364],[170,401],[270,389],[430,425],[875,429],
    [1055,414],[1190,395],[1440,409],[1650,371],[3200,411],[3200,456],[-3000,456]]);
  c.restore();
  const ocean=c.createLinearGradient(0,412,0,622);
  ocean.addColorStop(0,'#b0a17d');ocean.addColorStop(.25,'#477979');ocean.addColorStop(1,'#164c56');
  band(-3000,431,7400,600,ocean);
  for(let i=0;i<104;i++){
    const depth=(i/103)**2, y=433+depth*234;
    const x=((i*457+seed*49)%2640)-650+Math.sin(time*(.84+depth)+i)*27*depth;
    band(x,y,12+(i%7+2)*depth*18,1+depth*1.4,i%5===0?'#ffd79c8b':'#a3d2b64d');
  }
  const sand=c.createLinearGradient(0,540,0,750);
  sand.addColorStop(0,'#7f6254');sand.addColorStop(1,'#18383b');
  shape(sand,[[-3200,538],[-400,534],[100,548],[390,580],[720,596],[1060,577],[1740,550],[3600,530],
    [3600,1750],[-3200,1750]]);
  c.save();c.translate(pan*.7,0);
  for(let i=0;i<75;i++){
    const x=(i*379+seed)%2000-400,y=619+(i*31)%161;
    const height=18+(i*19)%78,sway=Math.sin(time*1.6+i*.51)*height*.21;
    shape(i%4?'#1d4143':'#a08a55',[[x-3,y],[x+2,y-height*.57],[x+12+sway,y-height],[x+8+sway,y-height*.18],[x+8,y]]);
  }
  c.restore();
  if(time<7.8)return;
  const rise=Math.min(1,(time-7.8)/6);
  const x=638+rise*103+Math.sin(time*1.29)*22, y=466-rise*247+Math.sin(time*1.62+1)*10;
  const tail=Array.from({length:20},(_,i)=>[x+22*Math.sin(i*.36-time*2)*(i/19)+i*1.5,y+36+i*5.5]);
  stroke('#ffe7ad9e',1.2,[[612,666],[637,532],[x+9,y+53],[x,y]]);
  stroke('#f6db9c',2,tail);
  for(let i=3;i<tail.length;i+=5){
    const [tx,ty]=tail[i];
    shape('#efad66',[[tx-6,ty-4],[tx+8,ty+3],[tx-6,ty+6]]);
  }
  c.save();c.translate(x,y);c.rotate(Math.sin(time*1.3)*.22+.08);
  shape('#431f36',[[0,-45],[40,-13],[0,61],[-38,-13]]);
  shape('#ec6146',[[0,-39],[34,-11],[0,53]]);
  shape('#ffba62',[[0,-39],[-32,-11],[0,53]]);
  stroke('#ffd5a8',1.5,[[-31,-11],[33,-11]]);
  stroke('#ffe7ad',1,[[0,-38],[0,54]]);
  c.restore();
}
