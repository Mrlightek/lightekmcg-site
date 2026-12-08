export const directorMoves={locked:'Static',left:'Pan left',right:'Pan right',tilt:'Tilt up',push:'Dolly / push',
  snapLeft:'Snap left',snapRight:'Snap right'};

export const storyboardShots=Object.freeze({
  master:{name:'Master shot',focal:35},
  medium:{name:'Medium shot',focal:50},
  close:{name:'Close-up',focal:85},
  reaction:{name:'Reaction insert',focal:75},
  shoulder:{name:'Over-the-shoulder',focal:50},
  wide:{name:'Establishing wide',focal:24}
});

export function validDirection(direction,actors){
  return direction&&!Array.isArray(direction)&&Object.prototype.hasOwnProperty.call(directorMoves,direction.move)
    &&(direction.subject==='both'||actors.has(direction.subject))
    &&(direction.shoulder===undefined||actors.has(direction.shoulder)&&direction.shoulder!==direction.subject)
    &&Number.isFinite(direction.focal)&&direction.focal>=8&&direction.focal<=600
    &&Number.isFinite(direction.amount)&&direction.amount>=1&&direction.amount<=25
    &&Number.isFinite(direction.frameX)&&Math.abs(direction.frameX)<=25
    &&direction.axis==='stage-front'
    &&typeof direction.mood==='string'&&direction.mood.length<=1400
    &&typeof direction.continuity==='string'&&direction.continuity.length<=400
    &&typeof direction.cues==='string'&&direction.cues.length<=450;
}

export function boardCamera(block){
  const preset=storyboardShots[block.shot];
  const direction=block.director;
  if(!direction)return {...preset,target:block.shot==='master'||block.shot==='wide'?'both':block.actor||'both'};
  return {...preset,focal:direction.focal,target:direction.subject,move:direction.move,moveAmount:direction.amount,
    frameX:direction.frameX,directorCoverage:block.shot,...(direction.shoulder?{directorShoulder:direction.shoulder}:{})};
}

export function directorPrompt(block){
  const direction=block.director;
  return direction?[
    'Camera movement: '+directorMoves[direction.move]+'.',
    ...(direction.mood?['Lighting / mood: '+direction.mood]:[]),
    ...(direction.continuity?['Continuity: '+direction.continuity]:[]),
    ...(direction.cues?[direction.cues]:[])
  ]:[];
}

export function cameraMoveProgress(move,progress){
  if(move!=='snapLeft'&&move!=='snapRight')return progress;
  const snap=Math.min(1,Math.max(0,(progress-.35)/.24));
  return snap*snap*(3-2*snap);
}
