export const neutralLight = {key:0,fill:0,exposure:0,side:'left',color:'#ffdfbf'};
export const standardPractical = {intensity:35,x:70,y:32,radius:22,color:'#ffc483'};

export function focusAmount(focus,timeInShot,subject) {
  if(!focus)return 0;
  const t=Math.max(0,Math.min(1,(timeInShot-focus.start)/focus.duration));
  const mix=t*t*(3-2*t);
  const softBefore=subject===focus.from?0:1;
  const softAfter=subject===focus.to?0:1;
  return (softBefore+(softAfter-softBefore)*mix)*focus.strength/100;
}

const finite=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
export function validFocus(focus,actors) {
  return focus&&(focus.from===''||actors.has(focus.from))&&(focus.to===''||actors.has(focus.to))
    &&finite(focus.start,0,60)&&finite(focus.duration,1/24,60)&&finite(focus.strength,0,100);
}

export function validLighting(lighting,actors) {
  if(!lighting||!lighting.cast||typeof lighting.cast!=='object'||Array.isArray(lighting.cast))return false;
  if(Object.entries(lighting.cast).some(([id,light])=>!actors.has(id)||!light||
      !finite(light.key,0,100)||!finite(light.fill,0,100)||!finite(light.exposure,-100,100)||
      !['left','right'].includes(light.side)||!color(light.color)))return false;
  const practical=lighting.practical;
  return practical===undefined||Boolean(practical&&finite(practical.intensity,0,100)&&
    finite(practical.x,0,100)&&finite(practical.y,0,100)&&finite(practical.radius,5,75)&&color(practical.color));
}
