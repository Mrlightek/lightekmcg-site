// Preserve vectors for later revisions. Scene and library use the same cutout.
export function sketch(root,commit){
  root.innerHTML='<summary>Freehand character</summary><small>Draw any silhouette. Each closed stroke adds a filled shape. Saved as a flat cutout.</small><div class="lc-bar"><input aria-label="Drawing colour" type="color" value="#48b4ca"><button type="button">Undo shape</button><button type="button">Clear drawing</button><button type="button">Add drawing</button></div><canvas width="640" height="800" aria-label="Character sketch" style="width:min(100%,320px);touch-action:none;background:#152234"></canvas>';
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),ink=root.querySelector('input');
  const [undo,clear,save]=root.querySelectorAll('button');
  let shapes=[],active=null;
  function paint(){
    ctx.clearRect(0,0,640,800);
    for(const {color,points} of shapes){
      ctx.fillStyle=color;ctx.beginPath();
      for(const [x,y] of points)ctx.lineTo(x,y);
      ctx.closePath();ctx.fill();
    }
  }
  function point(e){
    if(active!==e.pointerId)return;
    const box=canvas.getBoundingClientRect(),points=shapes[shapes.length-1].points;
    if(points.length>=1024)return;
    points.push([Math.round(640*(e.clientX-box.left)/box.width),Math.round(800*(e.clientY-box.top)/box.height)]);
    paint();
  }
  canvas.onpointerdown=e=>{
    if(active!==null||shapes.length>=128)return;
    canvas.setPointerCapture(e.pointerId);active=e.pointerId;
    shapes.push({color:ink.value,points:[]});point(e);
  };
  canvas.onpointermove=point;
  canvas.onlostpointercapture=e=>{
    if(active!==e.pointerId)return;
    active=null;if(shapes[shapes.length-1].points.length<3)shapes.pop();paint();
  };
  undo.onclick=()=>{active=null;shapes.pop();paint();};
  clear.onclick=()=>{active=null;shapes=[];paint();};
  save.onclick=()=>commit(shapes.length?canvas.toDataURL():null,JSON.parse(JSON.stringify(shapes)));
  return data=>{
    active=null;
    shapes=Array.isArray(data)&&data.length<=128&&data.every(s=>s&&/^#[a-f0-9]{6}$/i.test(s.color)&&Array.isArray(s.points)&&s.points.length<=1024&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))?JSON.parse(JSON.stringify(data)):[];
    paint();
  };
}
