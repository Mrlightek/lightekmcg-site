// Independent clothing plates in exactly the same rest coordinates as the
// painter's skeleton. The shared bodyMap transforms art AND bone pivots.
export function paintWardrobe({r,add,bodyMap,bodyX,path,linear,mix,rgba,ellipse}){
 const c=r.components,P=r.palette,kind=c.outfit,top=P.garment,bottom=c.bottomColor,accent=P.accent;
 const cloth=(g,d,col,x,X,y,Y)=>{
  path(g,d,linear(g,x,y,X,y,[[0,mix(col,'#100c17',.65)],[.22,col],[.43,mix(col,'#ffffff',.15)],[.68,col],[1,mix(col,'#100c17',.57)]]),rgba(mix(col,'#100c17',.7),.65),1.6);
  g.save();g.clip(new Path2D(d));
  const folds=[.12,.76,.88];for(let j=0;j<folds.length;j++){const yy=y+(Y-y)*folds[j],span=(X-x)*(.38+j*.09);path(g,`M${x-3} ${yy+14} Q${x+span*.55} ${yy-10} ${x+span} ${yy+7}`,null,rgba('#100c17',.15),5);path(g,`M${x-3} ${yy+10} Q${x+span*.55} ${yy-14} ${x+span} ${yy+3}`,null,rgba('#ffffff',.08),2.1);}
  g.restore();
 };
 const panel=(name,parent,pivot,z,fn)=>add(name,parent,[bodyX(pivot[0]),pivot[1]],z,g=>bodyMap(g,fn),null,'garment');
 const formal=kind==='formal',jacket=formal||kind==='street';
 // A waist/seat panel follows the torso and meets each leg at its hip.
 // The seat is continuous even when the thighs spread during a pose.
 panel('trouser_waist','torso',[520,750],2.5,g=>{
  const d='M413 748 Q520 769 627 748 Q659 779 673 832 Q684 883 648 927 Q613 952 570 949 Q548 954 520 955 Q492 954 470 949 Q424 950 392 927 Q355 883 365 832 Q379 779 413 748 Z';
  cloth(g,d,bottom,358,686,748,960);
  path(g,'M414 767 Q520 787 626 767',null,mix(bottom,'#0b0b13',.42),8);
  path(g,'M520 798 L520 917 Q527 921 532 915',null,rgba('#08090e',.28),2.5);
 });
 // Two trouser plates per leg, bound to the existing thigh and shin.
 for(const [s,x,k,a] of [['r',433,406,365],['l',607,613,598]]){
  panel('trouser_upper_'+s,'leg_'+s,[x,832],3,g=>cloth(g,`M${x-66} 808 Q${x-82} 875 ${x-62} 960 L${k-54} 1173 Q${k} 1212 ${k+56} 1173 L${x+63} 923 Q${x+73} 836 ${x+44} 803 Z`,bottom,x-85,x+80,800,1200));
  panel('trouser_lower_'+s,'shin_'+s,[k,1165],2,g=>{cloth(g,`M${k-55} 1140 Q${k-64} 1210 ${k-48} 1280 L${a-38} 1420 Q${a} 1432 ${a+39} 1420 L${k+56} 1206 Q${k+65} 1153 ${k+27} 1136 Z`,bottom,a-45,k+65,1140,1430);path(g,`M${a-37} 1412 Q${a} 1421 ${a+38} 1412`,null,rgba('#ffffff',.14),2);});
 }
 const torso='M430 471 Q470 458 479 471 Q520 508 561 471 Q605 459 669 486 L687 525 Q661 574 642 629 Q630 688 652 747 L684 848 Q620 874 520 858 Q418 874 356 848 L388 747 Q410 688 398 629 Q379 574 353 525 Q377 485 430 471 Z';
 panel('shirt','torso',[520,750],6,g=>{
  cloth(g,torso,top,352,688,471,870);
  path(g,'M478 473 Q520 512 562 473',null,mix(top,'#08080b',.42),8);
  path(g,'M359 844 Q520 875 680 844',null,rgba('#ffffff',.16),3);
  if(jacket){
   const trim=mix(top,'#121019',.38);
   cloth(g,'M433 469 L483 472 L514 799 L520 850 Q443 876 356 848 L388 747 Q405 683 394 625 L353 525 Q377 485 433 469 Z',trim,352,518,469,870);
   cloth(g,'M607 469 L557 472 L526 799 L520 850 Q597 876 684 848 L652 747 Q635 683 646 625 L687 525 Q663 485 607 469 Z',trim,522,689,469,870);
   path(g,'M483 475 L464 535 L492 547 L473 574 L514 799 M557 475 L576 535 L548 547 L567 574 L526 799',null,mix(top,'#ffffff',.22),4);
   for(const y of [705,754,803])ellipse(g,527,y,4.5,4.5,accent);
   if(formal){path(g,'M508 501 L532 501 L528 521 L540 674 L520 696 L500 674 L512 521 Z',accent);path(g,'M595 593 L635 587 L635 595 L595 602 Z',accent);}
  }
 });
 for(const [s,x,ex,w] of [['r',381,327,285],['l',659,708,754]]){
  panel('shirt_sleeve_'+s,'arm_'+s,[x,525],15,g=>{
   const d=jacket?`M${x-46} 484 Q${x-60} 511 ${x-49} 558 L${ex-39} 685 Q${ex} 733 ${ex+40} 691 L${x+49} 559 Q${x+62} 500 ${x+29} 483 Z`:`M${x-46} 484 Q${x-62} 511 ${x-49} 558 L${(x+ex)/2-38} 620 Q${(x+ex)/2} 639 ${(x+ex)/2+42} 620 L${x+49} 558 Q${x+62} 500 ${x+29} 483 Z`;
   cloth(g,d,jacket?mix(top,'#121019',.38):top,Math.min(x,ex)-65,Math.max(x,ex)+65,484,740);
  });
  if(jacket)panel('jacket_cuff_'+s,'forearm_'+s,[ex,700],16,g=>{cloth(g,`M${ex-35} 674 Q${ex-48} 699 ${ex-34} 747 L${w-29} 879 Q${w} 901 ${w+34} 879 L${ex+38} 727 Q${ex+42} 682 ${ex+10} 672 Z`,mix(top,'#121019',.38),Math.min(ex,w)-48,Math.max(ex,w)+48,670,900);path(g,`M${w-29} 869 Q${w} 883 ${w+32} 869`,null,rgba('#ffffff',.19),3);});
 }
}
export function paintFootwear({g,ankle:a,r,path,linear,mix,rgba,ellipse}){
 const c=r.components,col=c.shoeColor,dark=mix(col,'#101017',.71),hi=mix(col,'#fff4e0',.42),sole='#18171b';
 const fill=linear(g,a-46,1390,a+57,1515,[[0,dark],[.35,col],[.52,hi],[.76,col],[1,dark]]);
 const style=c.shoes;
 if(style==='heels'){
  path(g,`M${a-35} 1393 Q${a} 1402 ${a+32} 1393 L${a+30} 1407 Q${a} 1415 ${a-31} 1405 Z`,fill);
  path(g,`M${a-39} 1501 Q${a-9} 1475 ${a+45} 1492 L${a+49} 1506 Q${a+5} 1492 ${a-29} 1512 Z`,fill);
  path(g,`M${a-39} 1510 Q${a} 1524 ${a+51} 1512 L${a+48} 1524 L${a-38} 1524 Z`,sole);
  ellipse(g,a-31,1400,6,8,hi);return;
 }
 const upper=style==='boots'?1370:1438;
 path(g,`M${a-36} ${upper} Q${a} ${upper+9} ${a+35} ${upper} L${a+31} 1470 Q${a+58} 1485 ${a+59} 1506 Q${a+56} 1521 ${a+26} 1524 L${a-38} 1522 Q${a-56} 1514 ${a-41} 1480 Z`,fill,dark,2);
 path(g,`M${a-47} 1509 Q${a} 1520 ${a+59} 1509 L${a+56} 1525 Q${a} 1532 ${a-45} 1525 Z`,style==='sneakers'?'#e6dfd2':sole);
 if(style==='sneakers'||style==='boots'){for(let i=0;i<4;i++){const y=(style==='boots'?1404:1455)+i*10;path(g,`M${a-16} ${y} L${a+17} ${y+4} M${a+17} ${y} L${a-16} ${y+4}`,null,style==='sneakers'?'#e6dfd2':hi,2.7);}}
 else path(g,`M${a-30} 1468 Q${a} 1485 ${a+38} 1468`,null,dark,8);
}
