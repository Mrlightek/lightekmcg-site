import {clamp} from './project.mjs';

const smooth = value => {
  const t=clamp(value,0,1);
  return t*t*(3-2*t);
};

function bump(value,center,radius) {
  return 1-smooth(Math.abs(value-center)/radius);
}

// The field stays anchored above the nose bridge and fades below the chin.
// Coordinates are normalized by the width of each character's own lips.
export function lowerFaceOffset(x,y,pose) {
  const [opening,width,teeth,rounding,,,cornerLift]=pose;
  const side=Math.abs(x);
  const jawX=1-smooth((side-.83)/1.30);
  const jawY=smooth((y-.12)/.74)*(1-smooth((y-1.24)/1.06));
  const jaw=opening*(.35-.075*rounding)*jawX*jawY;
  const cheek=bump(side,1.19,.89)*bump(y,-.18,1.04);
  const smile=clamp((width-1)*.75+cornerLift*1.26+teeth*.047,-.16,.18);
  const cheekRise=(smile-rounding*.072)*cheek;
  const pull=clamp((width-1)*.30-rounding*.11,-.20,.13)*cheek;
  return [Math.sign(x)*pull,jaw-cheekRise];
}

export function resample(source,destination,width,height,x,y,index) {
  const left=clamp(Math.floor(x),0,width-1), top=clamp(Math.floor(y),0,height-1);
  const right=Math.min(left+1,width-1), bottom=Math.min(top+1,height-1);
  const dx=clamp(x-left,0,1), dy=clamp(y-top,0,1);
  const a=(top*width+left)*4, b=(top*width+right)*4;
  const c=(bottom*width+left)*4, d=(bottom*width+right)*4;
  const wa=(1-dx)*(1-dy)*source[a+3], wb=dx*(1-dy)*source[b+3];
  const wc=(1-dx)*dy*source[c+3], wd=dx*dy*source[d+3];
  const alpha=wa+wb+wc+wd;
  if(alpha>0) {
    for(let channel=0;channel<3;channel++) {
      destination[index+channel]=(wa*source[a+channel]+wb*source[b+channel]
        +wc*source[c+channel]+wd*source[d+channel])/alpha;
    }
  }
  destination[index+3]=alpha;
}

export function moveLowerFace(context,canvas,scale,cx,cy,spread,pose) {
  const anchorX=cx*scale, anchorY=cy*scale, radius=spread*scale;
  const left=Math.max(0,Math.floor(anchorX-radius*2.26));
  const top=Math.max(0,Math.floor(anchorY-radius*1.42));
  const right=Math.min(canvas.width,Math.ceil(anchorX+radius*2.26));
  const bottom=Math.min(canvas.height,Math.ceil(anchorY+radius*2.48));
  const width=right-left, height=bottom-top;
  if(width<2||height<2)return;
  const source=context.getImageData(left,top,width,height);
  const output=context.createImageData(width,height);
  output.data.set(source.data);
  for(let y=0;y<height;y++) {
    const ny=(top+y-anchorY)/radius;
    for(let x=0;x<width;x++) {
      const nx=(left+x-anchorX)/radius;
      const [dx,dy]=lowerFaceOffset(nx,ny,pose);
      if(Math.abs(dx)+Math.abs(dy)<.001)continue;
      resample(source.data,output.data,width,height,x-dx*radius,y-dy*radius,(y*width+x)*4);
    }
  }
  context.putImageData(output,left,top);
}
