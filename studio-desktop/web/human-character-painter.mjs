import {humanSurfaceLayers,surfacePainter} from './human-surface.mjs';
import {partProfile} from './anatomy-library.mjs';
import {humanMotionLibrary,mouthShapes} from './performance-library.mjs';
// LMMI local painted-human component compiler. Original path geometry, material
// shading and deterministic textile/skin detail; no remote services or stock art.
// Output uses the existing Studio layered-rig and animation contract.
import {evaluateHumanGraph,validateHumanGraph} from './human-character-graph.mjs';
import {paintPortraitMaterial} from './human-portrait-material.mjs';
import {paintCinematicHead,paintCinematicBrow,paintCinematicEye,paintCinematicMouth} from './human-cinematic-face.mjs';
import {projectAnatomy,deformAnatomyPoint,makeAnatomyWarp,applyAnatomyWarp} from './human-anatomy.mjs';
import {validateChibiRig} from './chibi-rig.mjs';
const W=720,H=1150;
const clamp=(n,l=0,h=1)=>Math.max(l,Math.min(h,n));
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const hex=v=>'#'+v.map(n=>Math.round(clamp(n,0,255)).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>hex(rgb(a).map((n,i)=>n+(rgb(b)[i]-n)*clamp(t)));
const alpha=(h,a)=>h+Math.round(clamp(a)*255).toString(16).padStart(2,'0');
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function path(c,d,fill,stroke,width=1){
 const p=new Path2D(d);
 if(fill){c.fillStyle=fill;c.fill(p);}
 if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='round';c.lineCap='round';c.stroke(p);}
 return p;
}
function oval(c,x,y,rx,ry,fill,stroke,width=.7,rot=0){
 c.beginPath();c.ellipse(x,y,rx,ry,rot,0,Math.PI*2);
 if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
const line=(c,d,stroke,width=1)=>path(c,d,null,stroke,width);
function grad(c,x,y,x2,y2,stops){const g=c.createLinearGradient(x,y,x2,y2);stops.forEach(([p,k])=>g.addColorStop(p,k));return g;}
function glow(c,x,y,rx,ry,k,op=.4){
 c.save();c.translate(x,y);c.scale(1,ry/rx);
 const g=c.createRadialGradient(0,0,0,0,0,rx);g.addColorStop(0,alpha(k,op));g.addColorStop(1,alpha(k,0));
 oval(c,0,0,rx,rx,g);c.restore();
}
const clip=(c,d,fn)=>{c.save();c.clip(new Path2D(d));fn();c.restore();};
function random(seed){let z=seed>>>0;return()=>{z=(1664525*z+1013904223)>>>0;return z/4294967296;};}
const seedPattern=1234235;

export function paintHumanModel(graph){
 const evaluated=evaluateHumanGraph(graph),p={...evaluated,skin:{...evaluated.skin}},{body,face,skin,hair,wardrobe,light,motion}=p,cinematic=graph.appearance==='cinematic';
 if(cinematic&&graph.skinMap)skin.map=graph.skinMap;
 const age=clamp((face.age-35)/55),wrinkles=clamp((face.age-45)/42);
 const tone=mix(skin.tone,'#aa5a39',skin.warmth*.18),highlight=mix(tone,light.key,.29+light.strength*.3);
 const mid=mix(tone,highlight,.35),dark=mix(tone,light.fill,.35),shadow=mix(dark,'#201922',.48);
 const rim=mix(highlight,light.key,light.rim*.62),rimLine=alpha(rim,light.rim*.75);
 const cloth=wardrobe.dress,clothLight=mix(cloth,light.key,.17+light.strength*.14);
 const clothShade=mix(cloth,light.fill,.27),clothDark=mix(clothShade,'#10232e',.55);
 const gold='#cda15e',accent=wardrobe.accent,wrap=hair.wrap,wrapDark=mix(wrap,'#35242a',.48),wrapLight=mix(wrap,light.key,.28);
 const grey=hair.hair,greyDark=mix(grey,'#28242e',.6),greyLight=mix(grey,light.key,.28);
 const flesh=(c,x,y,x2,y2)=>grad(c,x,y,x2,y2,cinematic?[[0,mix(tone,shadow,.35)],[.26,mix(tone,highlight,.56)],[.48,tone],[.74,mix(tone,dark,.58)],[.91,shadow],[1,mix(tone,dark,.4)]]:[[0,highlight],[.22,mid],[.48,tone],[.78,dark],[1,shadow]]);
 const fabric=(c,x,y,x2,y2)=>grad(c,x,y,x2,y2,cinematic?[[0,mix(cloth,clothDark,.25)],[.22,clothLight],[.43,cloth],[.73,mix(cloth,clothDark,.53)],[.91,clothDark],[1,clothShade]]:[[0,clothLight],[.24,cloth],[.54,clothShade],[.78,cloth],[1,clothDark]]);
 const fold=(c,d,w=3,op=.27)=>line(c,d,alpha(clothDark,op),w);
 const foldLight=(c,d,w=2,op=.28)=>line(c,d,alpha(clothLight,op),w);
 const crease=(c,d,w=1.15,op=.6)=>line(c,d,alpha(shadow,op*.72),w*.83);
 const raised=(c,d,w=.9,op=.44)=>line(c,d,alpha(highlight,op),w);
 function texture(c,d,x,y,w,h,seed,amount,base=tone){
  if(amount<=0)return;
  const rng=random(seed);clip(c,d,()=>{
    c.fillStyle=alpha(mix(base,'#38252c',.45),.13*amount);
    for(let i=0;i<Math.floor(w*h*.035*amount);i++){
      const px=x+w*rng(),py=y+h*rng(),r=.24+rng()*.57;
      c.fillRect(px,py,r,r*.8);
    }
    c.fillStyle=alpha(mix(base,light.key,.42),.16*amount);
    for(let i=0;i<w*h*.016*amount;i++)c.fillRect(x+w*rng(),y+h*rng(),.55,.6);
  });
 }
 function textile(c,d,x,y,w,h,seed){
  const rng=random(seed),opacity=cinematic?.18:.26;
  clip(c,d,()=>{
    if(wardrobe.pattern==='botanical'){
      for(let j=0;j<h/31;j++)for(let i=0;i<w/38;i++){
       const xx=x+i*38+(j%2)*18+6*rng(),yy=y+j*31+6*rng(),a=alpha(accent,opacity*(.48+.42*rng()));
       line(c,`M${xx} ${yy+9} q7 -15 14 -20`,a,.75);
       path(c,`M${xx+4} ${yy+1} q-8 -8 -10 -2 q3 6 10 2 M${xx+8} ${yy-6} q10 -9 13 -7 q-2 9 -13 7`,a);
       oval(c,xx+14,yy-12,1.8,1.4,alpha(accent,.36));
      }
    }else if(wardrobe.pattern==='stripe'){
      for(let i=-h;i<w+h;i+=18)line(c,`M${x+i} ${y} L${x+i+20} ${y+h}`,alpha(accent,.38),1.2);
    }
    // Woven strands and irregular brushed flecks, with no repeated raster tile.
    for(let i=0;i<w*h*.018;i++){const px=x+w*rng(),py=y+h*rng();
      c.fillStyle=alpha(i%2?clothDark:clothLight,.09+rng()*.05);
      c.fillRect(px,py,.35+rng()*.65,.55+rng()*1.6);}
    // Cotton fibre follows the cloth without needing a sampled texture.
    for(let i=0;i<w*h*.008;i++){c.fillStyle=alpha(clothLight,.08);c.fillRect(x+w*rng(),y+h*rng(),.55,.95);}
  });
 }
 const formal=['regalia','tailored','concert'].includes(wardrobe.pattern);
 const armor=wardrobe.pattern==='regalia';
 const metal=c=>grad(c,267,285,434,380,[[0,'#ffe4a1'],[.24,accent],[.41,'#744221'],[.63,'#fff2bb'],[.8,accent],[1,'#855227']]);
 function bracer(c,d,x,y){
   if(!formal||wardrobe.pattern==='concert')return;
   oval(c,x,y,18,19,fabric(c,x-19,y,x+18,y));
   path(c,d,fabric(c,x-30,430,x+20,440));
   clip(c,d,()=>{
     for(const h of [534,540])line(c,'M190 '+h+' l65 9 M416 '+h+' l61 9',metal(c),armor?2:1);
     if(armor)line(c,'M226 422 L232 476 L218 523 M456 416 L466 465 L440 520',metal(c),2);
   });
 }
 const layers=[];
 // All layers and anatomical pivots share the same transform. Height alters
 // stature; posture changes the actual silhouette rather than applying a badge.
 const child=body.frame==='child',pants=wardrobe.outfit!=='dress',shorts=wardrobe.outfit==='shorts',athletic=body.frame==='athletic';
 const sy=child?.78:1+(body.height-1.58)*.065,shear=body.lean/100;
 const hy=cinematic?(child?.89:sy*.85):(child?1.03:sy), headAnchor=1126+(242-1126)*sy;
 const frameWidth=body.build*(athletic?1.1:body.frame==='lean'?.94:1);
 const hx=cinematic?(child?.91:(.91+(body.build-1)*.24)*.86):(child?1.02:.91+(body.build-1)*.24);
 const transform=(x,y,head=false)=>[360+(x-360)*(head?hx:frameWidth)+shear*(1126-y),head?headAnchor+(y-242)*hy:1126+(y-1126)*sy];
 const add=(name,parent,pivot,z,depth,paint,head=false)=>layers.push({name,parent,pivot,z,depth,paint,head});
 // Far calf and feet. Bare ankles and simple leather walking sandals.
 for(const [side,x,offset] of [['r',398,14],['l',325,-9]]){
  add('thigh_'+side,'body',[x,562],0,.24,c=>{
   const d=`M${x-27} 534 Q${x+5} 522 ${x+28} 544 L${x+22} 752 Q${x-4} 773 ${x-24} 752 Z`;
   if(pants){const clothPath=`M${x-34} 529 Q${x} 518 ${x+35} 538 L${x+30} ${shorts?715:758} Q${x} ${shorts?727:765} ${x-30} ${shorts?715:758} Z`;
     path(c,d,flesh(c,x-30,540,x+29,750));path(c,clothPath,fabric(c,x-32,545,x+31,545));fold(c,`M${x-22} 550 Q${x-12} 620 ${x-19} ${shorts?719:752}`,3,.4);line(c,`M${x+22} 544 L${x+23} ${shorts?718:750}`,alpha(accent,.25),1);
   }else path(c,d,flesh(c,x-30,540,x+29,750));
  });
  add('shin_'+side,'thigh_'+side,[x,746],1,.26,c=>{
   const d=`M${x-23} 737 Q${x} 746 ${x+23} 737 Q${x+20} 835 ${x+12} 925 Q${x+7} 1003 ${x+10} 1075 Q${x-3} 1086 ${x-18} 1076 Q${x-14} 1008 ${x-24} 924 Q${x-32} 830 ${x-23} 737 Z`;
   if(pants&&!shorts){const trouser=`M${x-30} 739 Q${x} 745 ${x+31} 737 Q${x+35} 893 ${x+20} 1069 Q${x} 1081 ${x-26} 1068 Q${x-21} 936 ${x-33} 838Z`;oval(c,x,746,27,26,fabric(c,x-32,752,x+31,752));path(c,trouser,fabric(c,x-32,752,x+31,752));fold(c,`M${x-12} 750 Q${x-3} 875 ${x-13} 1068`,3,.45);line(c,`M${x+12} 750 Q${x+8} 902 ${x+14} 1060`,alpha(clothLight,.28),2);}
   else {oval(c,x,746,22,24,flesh(c,x-22,730,x+20,765));path(c,d,flesh(c,x-22,820,x+20,1070));glow(c,x-7,1028,16,42,highlight,.22);}
   crease(c,`M${x-13} 1062 q10 5 17 1`,.9,.5);
  });
  add('foot_'+side,'shin_'+side,[x-3,1074],3,.34,c=>{
   const d=`M${x-18} 1064 Q${x-5} 1071 ${x+10} 1067 Q${x+14} 1082 ${x+30+offset} 1096 Q${x+47+offset} 1106 ${x+39+offset} 1117 Q${x+1} 1124 ${x-24} 1115 Q${x-30} 1109 ${x-22} 1094 Z`;
   oval(c,x-3,1074,14,16,flesh(c,x-22,1063,x+18,1091));path(c,d,flesh(c,x-22,1074,x+31,1117));path(c,`M${x-23} 1111 Q${x+9} 1122 ${x+40+offset} 1112 L${x+39+offset} 1122 Q${x+7} 1130 ${x-25} 1120Z`,grad(c,x,1108,x,1126,[[0,'#624735'],[1,'#211e24']]));
   path(c,`M${x-20} 1089 Q${x-5} 1083 ${x+10} 1091 L${x+17} 1100 Q${x-3} 1091 ${x-22} 1099 Z`, '#513125');
   path(c,`M${x+5} 1099 Q${x+27+offset} 1096 ${x+33+offset} 1104 L${x+35+offset} 1111 Q${x+15} 1106 ${x+7} 1114 Z`,'#5b3d29');
   for(let i=0;i<3;i++)line(c,`M${x+23+offset+i*4} 1108 l3 2`,alpha(shadow,.34),.7);
  });
 }
 // Far upper arm, forearm and weathered hand.
 const upperR='M419 272 Q446 273 457 299 Q476 351 475 410 Q468 423 443 421 Q435 372 414 331 Q403 299 419 272Z';
 add('arm_r','body',[425,298],4,.34,c=>{
   path(c,'M430 333 Q451 341 460 352 Q472 396 475 427 Q467 441 447 437 L432 418 Q431 376 417 346Z',flesh(c,424,346,476,440));
   path(c,upperR,fabric(c,413,272,466,421));textile(c,upperR,413,270,68,155,101);
   fold(c,'M421 291 Q442 339 443 367',4,.35);foldLight(c,'M430 287 Q459 340 462 365',2,.41);
   path(c,'M443 411 Q458 417 475 408 L474 421 Q457 430 444 421 Z',clothDark);
   line(c,'M445 416 Q458 421 473 415',alpha(accent,.58),.9);
 });
 add('forearm_r','arm_r',[461,424],5,.36,c=>{
   const d='M445 422 Q459 417 476 422 Q484 461 470 500 Q463 527 448 557 Q437 561 426 553 Q433 524 433 499 Q435 456 445 422Z';
   oval(c,461,424,17,19,flesh(c,440,411,483,440));path(c,d,flesh(c,433,433,478,552));glow(c,448,462,17,37,highlight,.3);
   crease(c,'M449 434 Q462 441 469 434',1,.42);
   texture(c,d,432,423,50,139,122,skin.texture*.65);bracer(c,d,461,424);
 });
 add('hand_r','forearm_r',[437,554],6,.37,c=>{
   const d='M427 548 Q438 550 449 550 Q455 571 446 590 Q442 603 431 604 Q423 601 423 594 Q413 600 410 593 Q409 586 416 577 Q411 580 407 575 Q405 568 419 559Z';
   oval(c,437,553,12,13,flesh(c,425,543,451,563));path(c,d,flesh(c,411,552,450,602));glow(c,426,569,12,16,highlight,.3);
   crease(c,'M426 572 Q434 574 438 580 M423 581 q4 5 3 12 M435 583 l-3 13 M441 576 q3 8 0 14',1,.5);
   raised(c,'M420 562 Q428 559 435 561 M437 570 q4 3 5 5',.7,.5);
 });
 // Neck and one continuous draping dress; skirt detaches at the hip so the
 // hem can move while upper torso and neck stay attached to the body.
 const skirt='M285 478 Q338 492 389 486 L418 479 Q439 563 450 657 Q464 766 479 884 Q482 937 461 1003 Q413 1016 360 1008 Q306 1020 257 1002 Q243 971 244 935 Q257 809 260 708 Q265 582 285 478Z';
 add('skirt','body',[354,493],7,.43,c=>{
   if(pants){
    const hem=wardrobe.outfit==='tunic'?632:554;
    const panel=`M285 478 Q350 496 418 479 L${wardrobe.outfit==='tunic'?434:429} ${hem} Q355 ${hem+14} ${wardrobe.outfit==='tunic'?268:279} ${hem} Z`;
    path(c,panel,fabric(c,282,482,429,hem));
    textile(c,panel,280,480,150,hem-476,seedPattern);line(c,`M283 ${hem-9} Q350 ${hem+2} 427 ${hem-9}`,alpha(accent,.4),1.2);
    return;
   }
   path(c,skirt,fabric(c,254,555,481,938));
   clip(c,skirt,()=>{
    // Broad folds are shaped gradients rather than hard contour stripes.
    path(c,'M291 479 Q278 620 292 744 Q285 894 260 1007 L294 1019 Q329 853 315 706 Q313 586 315 483Z',grad(c,265,600,328,605,[[0,alpha(clothDark,.4)],[.55,alpha(clothDark,.78)],[1,alpha(cloth,.03)]]));
    path(c,'M343 489 Q320 615 336 759 Q344 889 319 1011 L353 1018 Q381 887 369 760 Q359 611 360 489Z',grad(c,321,600,379,600,[[0,alpha(clothLight,.06)],[.45,alpha(clothLight,.45)],[1,alpha(clothDark,.52)]]));
    path(c,'M397 485 Q436 632 424 758 Q417 892 443 1012 L472 1005 Q446 889 455 754 Q464 622 418 479Z',grad(c,394,650,476,650,[[0,alpha(clothDark,.09)],[.4,alpha(clothDark,.75)],[.83,alpha(clothLight,.22)],[1,alpha(clothDark,.32)]]));
    glow(c,309,699,44,240,clothLight,.26);glow(c,396,725,39,244,clothDark,.30);
    glow(c,364,796,34,200,clothLight,.13);
    textile(c,skirt,245,481,240,540,seedPattern);
    for(const d of ['M296 517 Q282 639 296 751 Q285 920 277 991','M321 504 Q318 637 329 744 Q337 876 320 982','M361 517 Q350 629 363 786 Q372 912 353 991','M409 512 Q443 651 422 799 Q418 911 439 992'])fold(c,d,4,.38);
    for(const d of ['M306 540 Q293 661 308 759 Q295 912 295 966','M345 535 Q337 650 352 809 Q357 909 343 985','M428 569 Q452 687 437 815 Q432 912 450 980'])foldLight(c,d,3.4,.28);
    path(c,'M247 972 Q298 990 350 981 Q405 992 475 969 L473 1005 Q396 1028 350 1012 Q291 1022 253 1005Z',grad(c,250,970,470,1008,[[0,clothDark],[.4,cloth],[.85,clothDark],[1,clothShade]]));
    line(c,'M254 984 Q300 999 351 991 Q409 1000 468 981',alpha(accent,.5),1.4);
    line(c,'M257 998 Q305 1011 350 1003 Q405 1011 461 994',alpha(clothLight,.55),1);
   });
   line(c,'M285 491 Q275 598 263 723 Q257 913 253 966',rimLine,1.4);
 });
 const bodice=cinematic&&athletic?'M306 254 Q278 264 252 281 Q236 298 246 329 L265 388 Q275 429 280 473 L283 496 Q350 508 420 496 L421 472 Q421 428 438 380 L455 322 Q461 292 434 276 L393 257 L381 248 Q346 278 322 246Z':'M306 254 Q285 265 266 277 Q246 290 249 315 Q254 349 276 385 Q284 426 280 468 L285 497 Q337 514 391 504 L419 494 Q418 465 421 434 Q425 400 441 359 Q459 320 440 288 Q427 270 393 257 L381 248 Q346 278 322 246Z';
 add('body','root',[355,494],8,.45,c=>{
   const neck='M318 223 Q343 241 378 224 L385 257 Q389 272 404 280 Q375 305 348 309 Q317 302 295 280 Q317 266 318 223Z';
   path(c,neck,flesh(c,315,218,390,302));
   glow(c,346,242,34,17,shadow,.54);glow(c,330,277,20,27,highlight,.22);crease(c,'M322 250 Q344 267 379 250 M324 261 Q346 276 377 262',1,.43*wrinkles);
   path(c,bodice,fabric(c,263,284,438,489));
   clip(c,bodice,()=>{
    path(c,'M269 290 Q254 328 284 396 Q298 433 286 492 L315 500 Q319 451 298 397 Q282 351 291 306Z',grad(c,263,345,316,350,[[0,clothShade],[.35,alpha(clothDark,.66)],[1,alpha(cloth,.1)]]));
    path(c,'M383 271 Q409 320 404 378 Q387 442 401 499 L421 495 Q425 442 434 402 Q450 351 437 296Z',grad(c,379,306,439,443,[[0,alpha(clothLight,.04)],[.46,alpha(clothLight,.35)],[.8,alpha(clothDark,.3)],[1,alpha(clothDark,.48)]]));
    if(cinematic&&(athletic||child)){glow(c,343,333,94,51,clothLight,.31);glow(c,351,397,55,36,clothDark,.12);}else{glow(c,308,338,50,57,clothLight,.40);glow(c,388,338,41,52,clothLight,.20);}
    glow(c,356,405,95,26,clothDark,.31);glow(c,424,420,35,72,clothDark,.44);
    textile(c,bodice,249,276,200,232,seedPattern+10);
    // Neckline reveals flesh as separate form, with a narrow woven binding.
    path(c,'M307 253 Q328 296 349 308 Q378 305 399 259 Q382 249 379 241 Q345 263 320 239Z',flesh(c,309,249,395,308));
    if(armor){
      path(c,'M305 253 Q349 277 396 252 L403 286 L352 323 L301 286Z',fabric(c,303,267,401,271));
      for(const y of [255,262])line(c,'M307 '+y+' q42 22 87 -2',metal(c),2);
      for(const side of [-1,1]){
        c.save();c.translate(351,0);c.scale(side,1);
        path(c,'M3 300 L50 259 L92 290 L65 364 L18 403 L3 380 Z',grad(c,0,300,86,370,[[0,'#10121a'],[.4,clothLight],[.65,cloth],[1,'#101119']]),metal(c),1.8);
        for(let j=0;j<3;j++)line(c,'M'+(10+j*6)+' '+(302+j*3)+' l34 -29 l27 17 l-15 48 l-33 34',metal(c),1.2);
        line(c,'M9 388 L21 411 L57 375 L54 418 L26 454 L26 483',metal(c),2.5);
        for(let j=0;j<7;j++)oval(c,41+j*4,292+j*2,1.35,1.35,metal(c));
        c.restore();
      }
      path(c,'M351 310 L361 331 L351 358 L341 331Z',metal(c));
      path(c,'M351 317 L356 332 L351 345 L346 332Z','#1a1921');
      line(c,'M351 355 V477',metal(c),2);
    }else if(wardrobe.pattern==='tailored'){
      path(c,'M303 256 L353 306 L396 254 L350 424Z','#10121b');
      path(c,'M302 257 L278 300 L309 313 L298 330 L350 425Z M396 255 L421 293 L392 315 L405 326 L350 425Z',fabric(c,290,280,410,363),alpha(clothLight,.8),2);
      line(c,'M303 258 L350 425 L396 256',alpha(accent,.64),1.2);
      for(const y of [432,461])oval(c,353,y,3,3,metal(c));
    }else if(pants&&wardrobe.outfit!=='tunic'){
       path(c,'M305 256 Q335 280 353 283 Q379 278 396 255 L408 273 Q379 315 355 329 Q331 310 295 275Z',fabric(c,298,254,407,321));
       path(c,'M307 256 L350 286 L335 304 L296 274 Z',grad(c,296,257,352,305,[[0,clothLight],[1,clothDark]]));
       path(c,'M396 255 L355 286 L375 304 L407 274 Z',grad(c,355,270,406,300,[[0,clothLight],[1,clothDark]]));
       line(c,'M352 286 L354 475',alpha(clothDark,.67),2.4);
       for(let y=321;y<470;y+=29)oval(c,356,y,2.2,2.4,accent);
    }else line(c,'M305 256 Q327 300 349 315 Q380 304 400 263',clothDark,5);
    if(!pants||wardrobe.outfit==='tunic')line(c,'M306 256 Q328 300 349 313 Q380 304 399 265',alpha(accent,.78),1.45);
    if(!cinematic||(!athletic&&!child))fold(c,'M278 327 Q294 354 312 362 M434 317 Q418 351 394 362 M293 422 Q313 435 349 429 M395 420 Q373 435 350 429',2.2,.48);else fold(c,'M267 316 Q271 382 281 411 M440 313 Q434 383 426 426 M290 455 Q316 462 341 458',2.2,.32);
    foldLight(c,'M290 310 Q304 343 316 351 M423 305 Q418 337 404 347',1.4,.4);
    path(c,'M280 473 Q339 485 417 474 L419 491 Q355 510 284 497 Z',grad(c,281,477,419,492,[[0,clothDark],[.38,clothLight],[.68,cloth],[1,clothDark]]));
    line(c,'M284 479 Q350 491 416 480',alpha(accent,.48),1.2);
   });
   line(c,'M307 255 Q284 266 269 282 Q251 296 252 319',rimLine,1.5);
 });
 // Near arm hangs naturally with an elbow bend. Separate sleeve, forearm, hand.
 const sleeve='M284 275 Q267 268 249 281 Q227 309 222 353 L219 416 Q237 434 260 418 Q264 377 282 346 Q303 306 284 275Z';
 add('arm_l','body',[270,297],9,.54,c=>{
   path(c,'M224 362 Q244 354 262 369 Q265 400 250 437 Q240 447 224 442 Q216 420 218 398Z',flesh(c,215,361,267,439));
   path(c,sleeve,fabric(c,230,274,283,416));textile(c,sleeve,219,269,80,160,seedPattern+20);
   fold(c,'M256 285 Q240 326 240 372',5,.42);foldLight(c,'M263 283 Q250 322 248 369',2.8,.42);
   path(c,'M219 405 Q238 417 261 405 L260 419 Q239 435 219 418 Z',grad(c,218,405,261,419,[[0,clothLight],[.5,cloth],[1,clothDark]]));
   line(c,'M221 412 Q240 423 258 412',alpha(accent,.64),1.1);line(c,'M249 283 Q232 302 227 329',rimLine,1.15);
 });
 add('forearm_l','arm_l',[237,429],10,.57,c=>{
   const d='M222 427 Q237 431 249 425 Q255 452 244 487 Q238 511 234 556 Q225 569 213 562 Q207 543 211 507 Q215 473 216 449Z';
   oval(c,237,429,17,20,flesh(c,215,414,253,445));path(c,d,flesh(c,213,439,249,553));
   glow(c,225,482,13,42,highlight,.36);
   crease(c,'M220 438 Q231 443 242 438 M218 549 q10 4 15 -1',1.1,.43);
   raised(c,'M225 468 Q226 503 219 531',1.1,.44);
   line(c,'M235 487 Q233 527 229 544',alpha(mix(tone,light.fill,.35),.48),.8);
   texture(c,d,209,424,48,144,127,skin.texture*.8);bracer(c,d,237,429);
 });
 add('hand_l','forearm_l',[222,557],11,.62,c=>{
   const d='M211 552 Q223 555 234 550 Q239 563 239 577 Q245 591 239 595 Q234 598 229 585 L229 611 Q227 620 220 616 Q215 624 210 615 Q202 618 202 609 Q195 609 196 599 L199 578 Q204 568 211 552Z';
   oval(c,222,557,12,14,flesh(c,209,545,235,569));path(c,d,flesh(c,199,552,241,615));glow(c,213,580,12,15,highlight,.23);
   crease(c,'M209 575 Q217 579 219 588 M204 587 L202 603 M212 587 L210 611 M220 588 L219 611 M214 570 q10 1 15 5',.9,.5);
   raised(c,'M205 582 Q212 579 216 582 M212 590 l-2 12 M220 592 l-1 10',.65,.57);
   texture(c,d,195,552,49,67,151,skin.texture*.85);
 });
 // Anatomical face. Light/colour planes are painted into the cheek, brow,
 // nose, jaw and temples independently. Wrinkle geometry grows with age.
 const cx=366, cheek=face.cheeks, jaw=9*age, jawW=(face.jaw-1)*42, head='M288 117 Q291 82 324 66 Q363 49 395 66 Q430 80 439 119 L439 159 Q438 190 421 217 Q407 243 379 254 Q361 261 341 253 Q310 244 296 220 Q282 195 280 166 Q277 142 288 117Z';
 const headPaint=(c,expression=0)=>{
   if(cinematic){paintCinematicHead(c,face,skin,light,expression);return;}
   // Ear behind near cheek; age-sensitive lobe and natural outer fold.
   const ear=partProfile(face,'ear');c.save();c.translate(276,170);c.scale(ear.width,ear.height);c.translate(-276,-170);
   path(c,'M286 146 Q270 137 264 151 Q260 168 271 185 Q277 195 289 189Z',flesh(c,264,148,288,189));
   path(c,'M278 151 Q268 149 269 165 Q272 178 282 181 L281 171 Q274 168 274 161Z',alpha(shadow,.6));
   raised(c,'M268 156 Q268 178 278 184',1.25,.65);c.restore();
   // Jaw, curved temple and a gentle asymmetric three-quarter turn.
   let d=`M288 117 Q291 82 324 66 Q363 49 395 66 Q430 80 439 119 L439 159 Q${440-3*age} 190 421 217 Q${419+jawW} ${228+jaw*.6} ${396+jawW*.6} 243 Q381 255 369 256 Q355 ${259+jaw*.2} ${341-jawW*.48} 252 Q${318-5*age-jawW} 247 ${303-3*age-jawW} 232 Q${289-5*age} 219 285 199 Q281 182 280 166 Q277 142 288 117Z`;
   const shape=face.parts?.jaw??'classic';
   if(shape==='angular')d='M288 117 Q287 77 324 66 Q360 48 395 66 Q430 80 439 119 L439 184 Q437 216 418 235 L385 253 Q358 260 333 250 L297 233 Q284 206 280 171 Q277 140 288 117Z';
   if(shape==='round')d='M284 117 Q291 75 328 65 Q365 48 399 69 Q436 84 441 126 Q451 166 438 201 Q428 237 399 248 Q369 263 338 251 Q304 245 286 221 Q270 195 278 160 Q278 136 284 117Z';
   if(shape==='tapered')d='M288 117 Q291 82 324 66 Q363 49 395 66 Q430 80 439 119 L440 160 Q438 196 414 224 L381 250 Q369 260 354 253 Q310 230 295 211 Q280 191 280 166 Q277 142 288 117Z';
   path(c,d,grad(c,288,106,442,224,[[0,highlight],[.22,mid],[.42,tone],[.72,mix(tone,dark,.52)],[1,shadow]]));
   clip(c,d,()=>{
     paintPortraitMaterial(c,face,skin,light,expression);
     glow(c,342,107,52,37,highlight,.17);
     glow(c,413,124,27,41,dark,.18);
     glow(c,305,194,27,33,shadow,.18);
     glow(c,337,184,28*cheek,18*cheek,highlight,.27);
     glow(c,409,185,24*cheek,18*cheek,mid,.24);
     glow(c,402,191,22,13,mix(tone,'#b76858',.32),.18);
     glow(c,314,211,24,23,shadow,.19);
     glow(c,385,231,29,14,shadow,.2);
     glow(c,355,243,23,10,highlight,.25);
     glow(c,327,152,22,14,shadow,.16);glow(c,398,152,19,14,shadow,.18);
     glow(c,328,172,26,11,mix(shadow,tone,.35),.11);glow(c,401,171,24,10,shadow,.10);
     glow(c,372,203,16,12,shadow,.15);
     texture(c,d,279,61,161,200,3141,skin.texture*.65);
     // fine dark freckles and solar pigmentation; not exaggerated linework
     const rnd=random(38);
     for(let i=0;i<44*wrinkles*skin.texture;i++){let x=306+rnd()*110,y=178+rnd()*27;oval(c,x,y,.25+rnd()*.6,.18+rnd()*.4,alpha(shadow,.09+rnd()*.12));}
   });
   // Forehead, eyebrow ridge, laugh lines and cheek creases.
   const fw=wrinkles*.40;
   crease(c,'M305 111 Q331 103 354 109 Q371 113 387 105',1.2,fw);raised(c,'M306 109 Q332 101 354 107 Q371 111 387 103',.85,fw*.71);
   crease(c,'M314 121 Q337 115 351 119 M368 119 Q389 115 404 120',.92,fw*.84);
   raised(c,'M315 119 Q336 113 351 117 M369 117 Q389 113 403 118',.65,fw*.58);
   crease(c,'M357 129 Q354 135 357 142 M365 129 Q367 136 364 143',.93,fw);
   // Nose bridge, ala, nostrils and cast shadow. All widths are driven by face node.
   c.save();c.translate(373,171);const nose=partProfile(face,'nose');c.scale(face.nose*nose.width,nose.length);c.translate(-373,-171);
   glow(c,384,165,15,26,shadow,.16);
   glow(c,367,163,8,22,highlight,.21);
   glow(c,370,179,12,9,highlight,.34);
   glow(c,355,183,8,7,mid,.24);glow(c,390,184,7,6,shadow,.21);
   glow(c,374,191,14,5,shadow,.22);
   path(c,'M354 186 Q357 181 362 184 Q365 186 360 188 Q356 190 354 186Z',grad(c,355,182,362,188,[[0,mix(tone,shadow,.6)],[1,mix(shadow,'#21151a',.62)]]));
   path(c,'M381 186 Q384 182 390 185 Q391 188 387 189 Q384 189 381 186Z',grad(c,381,183,389,189,[[0,mix(shadow,tone,.3)],[1,mix(shadow,'#23171c',.5)]]));
   crease(c,'M353 180 Q350 185 353 189 M390 180 Q395 185 391 190',.8,.5);
   raised(c,'M356 181 Q359 179 361 181 M367 190 Q373 192 378 189',.55,.34);
   c.restore();
   const ln=wrinkles*.44;
   crease(c,'M353 190 Q344 192 340 205 Q337 212 337 219 M393 191 Q401 199 405 212 Q407 219 405 225',1.7,ln);
   raised(c,'M350 191 Q342 194 337 208 M397 191 Q406 202 408 213',.9,ln*.84);
   crease(c,'M304 160 Q296 162 291 166 M304 166 Q298 171 293 173 M305 170 Q300 176 296 180 M418 162 Q425 164 431 170 M419 169 Q425 172 429 177',.9,fw*.88);
   crease(c,'M310 177 Q328 189 347 177 M380 177 Q400 188 418 177',1.12,fw*.85);
   raised(c,'M312 180 Q327 191 343 180 M383 180 Q399 189 416 180',.7,fw*.57);
   crease(c,'M343 226 Q357 231 372 227 M344 244 Q359 250 376 245',1.25,fw*.69);
   raised(c,'M346 231 Q358 235 371 231',.76,fw*.48);
   if(face.beard!=='none'){
    const beard=face.beard==='goatee'?'M340 215 Q357 221 374 221 Q391 220 404 215 L398 246 Q371 261 346 245Z':'M284 175 Q291 207 310 218 Q328 229 341 212 Q357 224 374 225 Q393 223 404 211 Q428 204 437 177 Q438 219 406 244 Q368 268 332 250 Q289 232 284 175Z';
    clip(c,d,()=>{path(c,beard,grad(c,296,190,423,247,[[0,alpha(greyDark,.59)],[.6,alpha(greyDark,.82)],[1,alpha('#1c1519',.77)]]));
      clip(c,beard,()=>{const rr=random(183);for(let i=0;i<1800;i++){const x=279+162*rr(),y=173+85*rr();line(c,`M${x} ${y} q1 1 1.2 2`,alpha(i%4?greyDark:greyLight,.46),.36);}});
      path(c,'M342 204 Q357 191 373 200 Q388 193 402 204 L398 208 Q374 201 345 208Z',alpha(greyDark,.84));
    });
   }
   line(c,'M287 131 Q284 151 286 175 Q289 190 296 203',rimLine,1.35);
   if(expression>.01){const v=expression;raised(c,'M305 175 Q321 167 339 172 M390 172 Q407 168 421 177',1.3,v*.33);crease(c,'M340 190 Q333 201 335 213 M395 190 Q404 202 407 214',1.4,v*.39);}
   else if(expression<-.01){const v=-expression;crease(c,'M357 126 Q351 134 356 143 M366 127 Q371 135 365 144',1.4,v*.49);glow(c,358,235,18,8,highlight,v*.22);}
 };
 add('head','body',[354,242],12,.73,c=>headPaint(c),true);
 layers[layers.length-1].variants={lift:c=>headPaint(c,1),tension:c=>headPaint(c,-1)};
 // Hair mass and silver individual strands. Alternate hair styles are real
 // geometry rather than color variations of a single silhouette.
 add('hair','head',[359,103],13,.8,c=>{
   if(hair.style==='bald')return;
   if(hair.style==='crop'){
    const d='M281 145 Q275 113 286 92 Q299 62 329 55 Q363 45 397 60 Q428 72 441 113 L438 143 Q431 117 417 106 Q404 97 390 99 L321 100 Q296 112 289 145Z';
    path(c,d,grad(c,282,55,442,144,[[0,greyLight],[.35,grey],[1,greyDark]]));clip(c,d,()=>{const rand=random(515);for(let i=0;i<3400;i++){const x=278+165*rand(),y=50+100*rand(),r=.65+rand()*1.75; if(cinematic){oval(c,x,y,r,r*.75,alpha(greyDark,.65));line(c,`M${x-r} ${y} q0 -${r} ${r} -${r} q${r*1.4} 0 ${r*.9} ${r}`,alpha(greyLight,.16+rand()*.51),.28+rand()*.28);}else oval(c,x,y,.6+rand()*1.25,.52+rand(),alpha(i%3?greyDark:greyLight,.48));}});return;
   }
   if(hair.style==='locs'){
    const rng=random(267);for(let i=0;i<12;i++){const side=i<6?-1:1,j=i%6,x=360+side*(62+j*3.8),y=75+j*9,end=360+side*(83+j*2.8),bottom=222+rng()*58;
      const d=`M${x-8} ${y} Q${end-9} ${y+43} ${end-7} ${bottom-11} Q${end} ${bottom+9} ${end+8} ${bottom-4} Q${end+11} ${y+41} ${x+8} ${y} Z`;
      path(c,d,grad(c,x-15,y,end+10,bottom,[[0,greyLight],[.43,grey],[.8,greyDark],[1,grey]]));clip(c,d,()=>{for(let j=0;j<16;j++){let yy=y+6+j*(bottom-y)/17;line(c,`M${x-15} ${yy} q20 4 40 -3`,alpha(greyLight,.25),.65);}});
    }
    const top='M284 140 Q269 99 291 74 Q323 37 367 46 Q415 44 438 87 Q446 111 440 139 Q424 107 397 96 Q361 76 335 94 Q302 101 289 140Z';path(c,top,grad(c,280,47,442,139,[[0,greyLight],[.45,grey],[1,greyDark]]));for(let i=0;i<11;i++){const x=293+i*13;line(c,`M${x} 89 Q${x+14} 66 365 51`,alpha(greyLight,.34),2.4);}return;
   }
   const cap='M281 152 Q275 119 284 93 Q298 49 345 42 Q389 35 417 63 Q446 90 443 126 L438 147 Q428 108 417 95 Q407 98 391 95 Q369 81 345 89 Q314 98 300 115 Q294 133 289 152Z';
   if(!(cinematic&&hair.style==='wrap'))path(c,cap,grad(c,288,59,437,148,cinematic?[[0,greyDark],[.34,mix(grey,greyDark,.45)],[.73,greyDark],[1,mix(greyDark,'#251c25',.5)]]:[[0,greyLight],[.34,grey],[.73,greyDark],[1,mix(greyDark,'#251c25',.5)]]));
   clip(c,cap,()=>{glow(c,282,145,15,19,greyDark,.55);glow(c,435,140,13,20,greyDark,.35);});
   const rand=random(587);clip(c,cap,()=>{
     for(let i=0;i<350*hair.detail;i++){
      const x=290+rand()*150,y=50+rand()*92,r=3+rand()*7;line(c,`M${x-3} ${y+6} q-4 -${r} 5 -${r} q7 3 0 8`,alpha(i%3===0?greyLight:greyDark,.28+rand()*.38),.25+rand()*.5);
     }
   });
   // wisps at the temples
   for(let i=0;i<32*hair.detail;i++){
       let x=281+i*.52,y=118+(i%4)*2;
       line(c,`M${x} ${y} q-2.5 4 .4 7 q1.4 2.6 -1 6`,alpha(i%3?greyDark:greyLight,.55),.36);
   }
   if(armor&&hair.style==='curls'){
     const rng=random(204);
     for(let i=0;i<160;i++){
       const a=rng()*Math.PI*2,r=62*Math.sqrt(rng()),x=368+1.31*r*Math.cos(a),y=74+.83*r*Math.sin(a);
       oval(c,x,y,12,10,grad(c,x-7,y-9,x+4,y+8,[[0,greyLight],[.38,grey],[1,greyDark]]));
     }
     path(c,'M324 66 L329 41 L342 52 L356 25 L368 49 L386 35 L394 58 Q362 51 324 66Z',metal(c),accent,.9);
     for(let i=0;i<11;i++)oval(c,330+i*5.8,60-6*Math.sin(i*.22),1.8,2,'#fff0ab');
     return;
   }
   if(hair.style==='bun'){
     oval(c,298,64,42,35,grad(c,262,38,332,93,[[0,greyLight],[.44,grey],[1,greyDark]]));
     for(let i=0;i<37*hair.detail;i++){let a=i/37*Math.PI*2,x=298+34*Math.cos(a),y=63+26*Math.sin(a);line(c,`M${x} ${y} q-9 -8 -12 0 q8 8 12 0`,alpha(i%3?greyDark:greyLight,.65),1.1);}
   }else if(hair.style==='curls'){
     for(let i=0;i<30;i++){
      let a=Math.PI+i/29*Math.PI,x=363+77*Math.cos(a),y=113+71*Math.sin(a),r=9+3*Math.sin(i*1.9);
      oval(c,x,y,r,r*.93,grad(c,x-r,y-r,x+r,y+r,[[0,greyLight],[.5,grey],[1,greyDark]]));
      line(c,`M${x-r*.5} ${y} q-2 -${r*.7} ${r*.65} -${r*.55} q5 4 -1 7`,alpha(greyDark,.8),1);
     }
   }else{
    // Hand-tied Caribbean cotton headwrap, dimensional overlapping pleats.
    const wrapShape='M281 125 Q271 104 278 80 Q289 52 323 45 Q337 29 366 30 Q392 25 413 44 Q439 55 449 78 Q459 100 444 129 Q429 106 407 101 Q378 91 356 105 Q318 100 291 133Z';
    path(c,wrapShape,grad(c,280,34,446,132,[[0,wrapLight],[.28,wrap],[.51,mix(wrap,wrapLight,.17)],[.78,wrapDark],[1,mix(wrapDark,'#221e2a',.3)]]));
    clip(c,wrapShape,()=>{
      path(c,'M276 83 Q306 49 354 49 Q411 45 451 83 Q441 67 411 49 Q355 22 313 45Z',grad(c,282,57,446,71,[[0,wrapLight],[.43,wrap],[1,wrapDark]]));
      path(c,'M279 103 Q319 62 350 61 Q388 49 436 79 Q421 69 392 71 Q350 80 326 105 Q299 124 286 130Z',grad(c,280,95,409,71,[[0,wrapDark],[.38,wrapLight],[.75,wrap],[1,wrapDark]]));
      path(c,'M287 126 Q344 88 367 77 Q413 57 449 99 L443 128 Q423 100 390 101 Q357 101 334 110 Q311 117 291 133Z',grad(c,288,105,449,110,[[0,wrapLight],[.28,wrap],[.6,wrapDark],[.81,wrapLight],[1,wrapDark]]));
      path(c,'M338 36 Q355 24 373 30 L388 40 Q376 63 365 77 Q355 65 345 52 Z',grad(c,338,32,390,72,[[0,wrapLight],[.33,wrap],[1,wrapDark]]));
      if(hair.wrapPattern!=='solid'){
        for(let i=0;i<11;i++){let y=45+i*8;line(c,`M280 ${y+25} Q355 ${y-11} 446 ${y+6}`,alpha(mix(accent,'#e2ba7b',.3),.27*hair.detail),i%3===0?1.8:.7);}
        if(hair.wrapPattern==='madras')for(let i=0;i<12;i++){
          const x=270+i*17;line(c,`M${x} 25 Q${x+16} 66 ${x+52} 133`,alpha(i%3===0?wrapDark:accent,.20*hair.detail),i%3===0?7.5:2.2);
          line(c,`M${x+4} 25 Q${x+20} 66 ${x+56} 133`,alpha(wrapLight,.24*hair.detail),.8);
        }
      }
      const r=random(44);for(let i=0;i<2300*hair.detail;i++){let x=280+170*r(),y=32+97*r();c.fillStyle=alpha(i%2?wrapDark:wrapLight,.13+r()*.13);c.fillRect(x,y,.24+r()*.8,.25+r()*.36);}
      for(let i=0;i<38*hair.detail;i++){const y=38+i*2.5;line(c,`M278 ${y+16} Q356 ${y-10} 448 ${y+10}`,alpha(wrapLight,.08),.4);}
      for(const d of ['M281 103 Q324 68 355 63 Q391 50 439 79','M289 124 Q320 109 351 88 Q412 68 445 102','M342 34 Q351 58 367 74','M373 31 Q389 42 381 53'])line(c,d,alpha(wrapDark,.7),1.45);
      glow(c,342,48,32,14,wrapLight,.26);glow(c,388,98,49,13,wrapDark,.28);
      line(c,'M280 82 Q301 56 328 49',rimLine,1.1);glow(c,292,74,18,29,wrapLight,.24);
    });
   }
 },true);
 for(const [side,x,w] of [['l',328,23],['r',400,21]]){
   add('brow_'+side,'head',[x,137],15.2,.9,c=>{
     if(cinematic){paintCinematicBrow(c,face,skin,hair,light,side,x,w);return;}
     const part=partProfile(face,'brow_'+side),brow=mix(greyDark,'#34242b',.35),rng=random(91+(side==='r'?1:0));
     const lift=part.arch,thick=part.thick;
     const d=`M${x-w} 141 Q${x} ${141-lift*2} ${x+w} 140 Q${x} ${142-lift*2+thick*5} ${x-w} 143 Z`;
     path(c,d,grad(c,x-w,136,x+w,143,[[0,alpha(brow,.22)],[.42,alpha(brow,.87)],[1,alpha(brow,.2)]]));
     for(let i=0;i<86;i++){const t=i/85,xx=x-w+t*w*2,yy=140-lift*Math.sin(t*Math.PI)+rng()*thick*2;
       line(c,`M${xx} ${yy+thick*2} q1 -${2+thick} 3 -${3+thick}`,alpha(i%5===0?greyLight:brow,.32+rng()*.46),.18+rng()*.36);}
   },true);
 }
 // Independent eye surfaces: restrained human-sized eyes, soft iris material,
 // moist lower lid and eyelash line; not the oversize Kai pupils.
 for(const [side,x,baseW,baseTilt] of [['l',328,21,-1],['r',400,19,2]]){
   const ep=partProfile(face,'eye_'+side),eyeW=baseW*ep.width,tilt=baseTilt+ep.tilt;
   const paintEye=(c,gaze='normal',aperture=1)=>{
     if(cinematic){paintCinematicEye(c,face,skin,light,side,x,baseW,gaze,aperture);return;}
     c.save();c.translate(x,156);c.scale(1,face.eyes*(1-.12*age));c.translate(-x,-156);
     const upper=156-(8.7-age*2.5)*ep.top*aperture,lower=156+(5.8-age*.9)*ep.bottom*aperture;
     const shift=gaze==='left'?-5:gaze==='right'?6:2.1,iy=gaze==='down'?158.5:155.4,ix=x+shift;
     const eye=`M${x-eyeW} ${156+tilt} Q${x-11} ${upper-1} ${x} ${upper} Q${x+12} ${upper} ${x+eyeW} 156 Q${x+8} ${lower-.3} ${x} ${lower} Q${x-12} ${lower+1} ${x-eyeW} ${156+tilt}Z`;
     glow(c,x,151,eyeW+3,9,shadow,.23);glow(c,x,163,eyeW,7,highlight,.15);
     path(c,eye,grad(c,x,148,x,164,[[0,'#665652'],[.30,'#cbbab1'],[.55,'#e0d0bf'],[1,'#9c7e74']]));
     clip(c,eye,()=>{
       oval(c,ix,iy,7.4,8.1,grad(c,ix-6,iy-7,ix+6,iy+7,[[0,mix(face.iris,'#18151c',.28)],[.5,mix(face.iris,light.key,.28)],[1,mix(face.iris,'#1c171c',.62)]]),'#302322',.7);
       const rr=random(91+(side==='r'?1:0));
       for(let i=0;i<44;i++){
        const a=rr()*Math.PI*2,r=4+rr()*1.3,rr2=7.5+rr()*.3;
        line(c,`M${ix+Math.cos(a)*r} ${iy+Math.sin(a)*r} L${ix+Math.cos(a)*rr2} ${iy+Math.sin(a)*rr2}`,alpha(i%3?mix(face.iris,light.key,.44):shadow,.57),.26);
       }
       glow(c,ix,iy-2,7.5,5,shadow,.26);
       oval(c,ix+.3,iy,3.5,4.4,'#171217');oval(c,ix-2,iy-2.8,1.15,.85,alpha('#fff4e4',.88));oval(c,ix+2.6,iy+3.5,.52,.61,alpha('#e4c69a',.65));
     });
     line(c,`M${x-eyeW} ${156+tilt} Q${x-11} ${upper-1} ${x} ${upper} Q${x+12} ${upper} ${x+eyeW} 156`,mix(shadow,'#18171e',.45),1.05);
     line(c,`M${x-eyeW+2} ${156+tilt+1} Q${x} 166 ${x+eyeW-1} 157`,alpha(mix(shadow,tone,.35),.72),.72);
     line(c,`M${x-eyeW+3} ${156+tilt+1.5} Q${x} 164.8 ${x+eyeW-2} 157.5`,alpha(mix(highlight,'#c18b83',.35),.68),.58);
     for(let k=0;k<9;k++){const t=k/8,xx=x-eyeW+t*eyeW*1.5,yy=156-5.7*Math.sin(t*Math.PI);line(c,`M${xx} ${yy} q-1 -1.8 -1.4 -2.8`,alpha(shadow,.35),.35);}
     line(c,`M${x-eyeW+3} 151 Q${x} ${143+age*2} ${x+eyeW-3} 151`,alpha(shadow,.36),.65);
     line(c,`M${x-eyeW+4} 164 Q${x} 167 ${x+eyeW-4} 161`,alpha(highlight,.56),.74);
     c.restore();
   };
   add('eye_'+side,'head',[x,156],14,.88,c=>paintEye(c),true);
   // An eyelid closes with its own painted skin/crease/lash shape, not a
   // shrunken white eye. Half-closed aperture uses a separate textured lid.
   const eyePart=layers[layers.length-1];
   eyePart.variants={
     half:c=>paintEye(c,'normal',.48),left:c=>paintEye(c,'left'),right:c=>paintEye(c,'right'),down:c=>paintEye(c,'down'),
     closed:c=>{
       if(cinematic){paintCinematicEye(c,face,skin,light,side,x,baseW,'normal',0);return;}
       const lid=`M${x-eyeW} ${156+tilt} Q${x} 148 ${x+eyeW} 156 Q${x} 162 ${x-eyeW} ${156+tilt}Z`;
       path(c,lid,grad(c,x,151,x,160,[[0,alpha(mid,.48)],[.45,alpha(tone,.8)],[1,alpha(shadow,.3)]]));
       line(c,`M${x-eyeW} ${156+tilt} Q${x} 161 ${x+eyeW} 156`,mix(shadow,'#18171e',.45),.88);
       line(c,`M${x-eyeW+4} 151 Q${x} 148 ${x+eyeW-3} 151`,alpha(shadow,.4),.65);
     }
   };
 }
 const lp=partProfile(face,'mouth');
 const mouthPaint=(c,shape='neutral')=>{
   if(cinematic){paintCinematicMouth(c,face,skin,light,shape);return;}
   const hw=25*lp.width,cy=211,curve=shape==='smile'?-3.8:shape==='frown'?3.1:0,round=shape==='rounded',
    tall=shape==='open'?9:round?7:shape==='teeth'?3.7:shape==='pressed'?0:.65;
   const w=hw*(round?.53:shape==='smile'?1.13:1),th=face.lips*lp.thick,up=4.8*th,lo=5.9*th,left=374-w,right=374+w;
   const d=`M${left} ${cy+curve} Q${374-w*.46} ${cy-up-lp.bow*2} 374 ${cy-up+lp.bow} Q${374+w*.44} ${cy-up-lp.bow*2} ${right} ${cy+curve} Q${374+w*.65} ${cy+tall+lo} 374 ${cy+tall+lo} Q${374-w*.65} ${cy+tall+lo} ${left} ${cy+curve} Z`;
   path(c,d,grad(c,374,cy-up,378,cy+tall+lo,[[0,mix(tone,'#632e39',.65)],[.37,mix(tone,shadow,.34)],[.72,mix(highlight,'#a65c62',.44)],[1,mix(tone,shadow,.35)]]));
   const seam=`M${left+1} ${cy+curve} Q374 ${cy-1.6} ${right-1} ${cy+curve} Q374 ${cy+tall*1.9} ${left+1} ${cy+curve}Z`;
   if(shape!=='pressed')path(c,seam,mix(shadow,'#201218',.63));else line(c,`M${left+1} ${cy+curve} Q374 ${cy+1} ${right-1} ${cy+curve}`,shadow,.8);
   if(['smile','open','teeth'].includes(shape))clip(c,seam,()=>{
     path(c,`M${left+3} ${cy-2} Q374 ${cy-4} ${right-3} ${cy-2} L${right-5} ${cy+2.8} Q374 ${cy+4} ${left+5} ${cy+2.8}Z`,grad(c,374,cy-1,374,cy+4,[[0,'#ccbcab'],[1,'#f4e6d3']]));
     if(shape==='open')glow(c,374,cy+tall,9,3,'#ad6262',.66);
   });
   glow(c,374,cy+tall+lo*.55,w*.55,2.2,mix(highlight,'#ae6c62',.35),.4);
   for(let i=0;i<14*wrinkles;i++){let x=374-w*.7+i*w*.105;line(c,`M${x} ${cy+tall+lo*.22} q.5 .7 .1 1.7`,alpha(shadow,.17),.35);}
   glow(c,left,cy+curve,2.2,2.1,shadow,.26);glow(c,right,cy+curve,2.2,2.1,shadow,.24);
 };
 add('mouth','head',[374,213],16,.94,c=>mouthPaint(c),true);
 layers[layers.length-1].variants=Object.fromEntries(mouthShapes.slice(1).map(name=>[name,c=>mouthPaint(c,name)]));
 if(wardrobe.jewellery==='gold')add('earring','head',[279,184],16,.91,c=>{
   oval(c,278,184,3.4,3.9,grad(c,275,180,282,187,[[0,'#ffe5a6'],[.54,gold],[1,'#6c4c31']]));
   const g=grad(c,272,189,288,209,[[0,'#f5d799'],[.4,gold],[.62,'#7c562c'],[1,'#f5c975']]);
   oval(c,277,199,7,12,null,g,2.8);line(c,'M272 193 Q268 205 275 209',alpha('#fff1b7',.7),.85);
 },true);
 // Underlying head layers use the same x+shear transform as part pivots.
 function layerMatrix(c,layer,scale){
   c.scale(scale,scale);c.translate(360+shear*1126,1126*(1-sy));
   c.transform(layer.head?hx:frameWidth,0,-shear,layer.head?hy:sy,0,layer.head?headAnchor-242*hy-1126*(1-sy):0);c.translate(-360,0);
   // transform x=(x-360)*build + 360+shear*(1126-y)
 }
 const factor=motion.energy, pace=motion.pace;
 const track=(d,loop,tracks)=>({duration:d/pace,loop,tracks:Object.fromEntries(Object.entries(tracks).map(([b,tr])=>[b,Object.fromEntries(Object.entries(tr).map(([k,keys])=>[k,keys.map(([t,...val])=>[t/pace,...val.map(v=>k==='scale'?1+(v-1)*(b.startsWith('eye_')?1:factor):v*factor)])]))]))});
 const blink=.21;
 const animations={
   idle:track(4.8,true,{body:{scale:[[0,1,1],[2.4,1,1.008],[4.8,1,1]]},head:{rotate:[[0,0],[1.6,.65],[3.6,-.5],[4.8,0]]},arm_l:{rotate:[[0,0],[2.4,1.3],[4.8,0]]},skirt:{rotate:[[0,0],[2.4,.35],[4.8,0]]}}),
   blink:track(blink,false,{eye_l:{scale:[[0,1,1],[.085,1,.04],[blink,1,1]]},eye_r:{scale:[[0,1,1],[.085,1,.04],[blink,1,1]]}}),
   nod:track(1.3,false,{head:{rotate:[[0,0],[.45,5],[.85,-1.8],[1.3,0]],translate:[[0,0,0],[.45,0,5],[1.3,0,0]]}}),
   listen:track(2.8,false,{head:{rotate:[[0,0],[.45,-4.5],[2,-4.5],[2.8,0]],translate:[[0,0,0],[.45,2,-1],[2,2,-1],[2.8,0,0]]}}),
   gesture:track(2.4,false,{arm_l:{rotate:[[0,0],[.7,-28],[1.5,-25],[2.4,0]]},forearm_l:{rotate:[[0,0],[.7,-52],[1.5,-42],[2.4,0]]},hand_l:{rotate:[[0,0],[1,13],[2.4,0]]},head:{rotate:[[0,0],[.9,2.4],[2.4,0]]}}),
   concern:track(2.3,false,{head:{rotate:[[0,0],[.7,4],[1.5,4],[2.3,0]],translate:[[0,0,0],[.7,0,3],[2.3,0,0]]},arm_r:{rotate:[[0,0],[.75,8.5],[2.3,0]]}}),
   walk:track(1.9,true,{thigh_l:{rotate:[[0,-11],[.95,11],[1.9,-11]]},thigh_r:{rotate:[[0,11],[.95,-11],[1.9,11]]},shin_l:{rotate:[[0,0],[.45,-14],[.95,0],[1.9,0]]},shin_r:{rotate:[[0,0],[.95,0],[1.4,-14],[1.9,0]]},arm_l:{rotate:[[0,7],[.95,-7],[1.9,7]]},arm_r:{rotate:[[0,-7],[.95,7],[1.9,-7]]},skirt:{rotate:[[0,-1.8],[.95,1.8],[1.9,-1.8]]},body:{translate:[[0,0,0],[.48,0,-4],[.95,0,0],[1.43,0,-4],[1.9,0,0]]}})
 };
 Object.assign(animations,JSON.parse(JSON.stringify(humanMotionLibrary)));
 for(const l of layers){
   const group=humanSurfaceLayers[l.name]?.[0],strokes=p[group]?.surface?.[l.name];
   if(!strokes?.length)continue;
   l.paint=surfacePainter(l.paint,strokes,l.head);
   if(l.variants)l.variants=Object.fromEntries(Object.entries(l.variants).map(([key,paint])=>[key,surfacePainter(paint,strokes,l.head)]));
 }
 return {p,cinematic,layers:layers.filter(l=>l.name!=='hair'||hair.style!=='bald'),transform,layerMatrix,animations};
}

function paintedGrain(ctx,width,height,offsetX=0,offsetY=0){
 const image=ctx.getImageData(0,0,width,height),d=image.data;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const i=(y*width+x)*4;if(d[i+3]<80)continue;
   let h=Math.imul(x+offsetX+1,374761393)^Math.imul(y+offsetY+1,668265263);
   h=Math.imul(h^(h>>>13),1274126177);const a=((h>>>25)&15)-7.5;
   const delta=a*.58;
   d[i]=clamp(d[i]+delta,0,255);d[i+1]=clamp(d[i+1]+delta*.84,0,255);d[i+2]=clamp(d[i+2]+delta*.72,0,255);
 }
 ctx.putImageData(image,0,0);
}
function previewProjection(target,closeup,model){
 const scale=closeup?Math.min(target.width/260,target.height/345):Math.min(target.width/W,target.height/H);
 const [hx,hy]=model.transform(360,185,true);
 return {scale,ox:closeup?target.width/2-hx*scale:(target.width-W*scale)/2,oy:closeup?target.height/2-hy*scale:(target.height-H*scale)/2};
}
export function humanSurfacePoint(graph,target,closeup,layer,x,y){
 const m=paintHumanModel(graph),l=m.layers.find(l=>l.name===layer);
 if(!l)throw Error('Choose a visible surface layer.');
 const frame=previewProjection(target,closeup,m),{scale,ox,oy}=frame;
 const regions=projectAnatomy(m.p,m.transform,scale,ox,oy);
 let a=x,b=y;
 for(let i=0;i<9;i++){const [u,v]=deformAnatomyPoint(regions,a,b);a+=x-u;b+=y-v;}
 // Inverse affine layer matrix, built with the exact same authoring transform.
 const q=m.transform(0,0,l.head),r=m.transform(1,0,l.head),s=m.transform(0,1,l.head);
 const v=(b-oy)/scale-q[1],t=(a-ox)/scale-q[0];
 const yy=v/(s[1]-q[1]),xx=(t-(s[0]-q[0])*yy)/(r[0]-q[0]);
 return [clamp(xx,0,W),clamp(yy,0,H)];
}
export const humanPreviewFrame=(graph,target,closeup)=>previewProjection(target,closeup,paintHumanModel(graph));
export function humanPreviewAnatomy(graph,target,{closeup=false}={}){
 const m=paintHumanModel(graph),{scale,ox,oy}=previewProjection(target,closeup,m);
 return projectAnatomy(m.p,m.transform,scale,ox,oy);
}
let previewRestKey='',previewRest=null;
export function previewHuman(graph,target,{closeup=false}={}){
 const m=paintHumanModel(graph),{scale,ox,oy}=previewProjection(target,closeup,m);
 const c=target.getContext('2d',{willReadFrequently:true});c.clearRect(0,0,target.width,target.height);
 // Geometry drags reuse the unwarped rest artwork; only the affected pixels
 // need new texture coordinates. Material/node edits invalidate the cache.
 const restParams=JSON.parse(JSON.stringify(m.p));delete restParams.face.geometry;delete restParams.body.geometry;
 const restKey=JSON.stringify([target.width,target.height,closeup,m.cinematic,restParams]);
 if(restKey!==previewRestKey||!previewRest){
  previewRest=canvas(target.width,target.height);
  const r=previewRest.getContext('2d');r.translate(ox,oy);
  for(const l of [...m.layers].sort((a,b)=>a.z-b.z)){r.save();m.layerMatrix(r,l,scale);l.paint(r);r.restore();}
  previewRestKey=restKey;
 }
 c.drawImage(previewRest,0,0);
 applyAnatomyWarp(c,makeAnatomyWarp(projectAnatomy(m.p,m.transform,scale,ox,oy),target.width,target.height));
 if(!m.cinematic)paintedGrain(c,target.width,target.height);return m.p;
}

export function compileHuman(graph){
 const m=paintHumanModel(graph),scale=1.35,width=Math.round(W*scale),height=Math.round(H*scale),base=canvas(width,height),bc=base.getContext('2d');
 const regions=projectAnatomy(m.p,m.transform,scale),warp=makeAnatomyWarp(regions,width,height);
 const bones=[{name:'root',parent:null,pivot:[360*scale,1126*scale]}],parts=[];
 // Crop each alpha layer for memory-efficient 2.5D; use the same geometry and
 // coordinates as the node preview. Embedded PNGs work with the existing renderer.
 function bake(l,paint){
   const cn=canvas(width,height),ctx=cn.getContext('2d',{willReadFrequently:true});
   m.layerMatrix(ctx,l,scale);paint(ctx);
   ctx.setTransform(1,0,0,1,0,0);applyAnatomyWarp(ctx,warp);
   const data=ctx.getImageData(0,0,width,height).data;
   let left=width,top=height,right=0,bottom=0;
   for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>0){if(x<left)left=x;if(y<top)top=y;if(x>right)right=x;if(y>bottom)bottom=y;}
   if(left>right||top>bottom)throw Error('Character layer is empty: '+l.name);
   // Cinematic facial plates retain twice the pixel density while preserving
   // the same logical rig units, scene pose keys and IK coordinates.
   if(m.cinematic&&l.head){
     left=Math.max(0,left-2);top=Math.max(0,top-2);right=Math.min(width-1,right+2);bottom=Math.min(height-1,bottom+2);
     const w=right-left+1,h=bottom-top+1,D=2,crop=canvas(w*D,h*D),cc=crop.getContext('2d',{willReadFrequently:true});
     cc.translate(-left*D,-top*D);m.layerMatrix(cc,l,scale*D);paint(cc);cc.setTransform(1,0,0,1,0,0);
     const detailWarp=makeAnatomyWarp(projectAnatomy(m.p,m.transform,scale*D,-left*D,-top*D),crop.width,crop.height);
     applyAnatomyWarp(cc,detailWarp);
     return {crop,x:left,y:top,w,h,art:crop.toDataURL('image/png')};
   }
   const crop=canvas(right-left+1,bottom-top+1),cropCtx=crop.getContext('2d',{willReadFrequently:true});cropCtx.drawImage(cn,left,top,crop.width,crop.height,0,0,crop.width,crop.height);
   if(!m.cinematic)paintedGrain(cropCtx,crop.width,crop.height,left,top);
   return {crop,x:left,y:top,w:crop.width,h:crop.height,art:crop.toDataURL('image/png')};
 }
 for(const l of [...m.layers].sort((a,b)=>a.z-b.z)){
   const {crop,...layer}=bake(l,l.paint);bc.drawImage(crop,layer.x,layer.y,layer.w,layer.h);
   bones.push({name:l.name,parent:l.parent,pivot:deformAnatomyPoint(regions,...m.transform(...l.pivot,l.head).map(n=>n*scale))});
   const part={name:l.name,bone:l.name,z:l.z,depth:l.depth,...layer};
   if(l.variants)part.variants=Object.fromEntries(Object.entries(l.variants).map(([key,paint])=>{const {crop,...v}=bake(l,paint);return [key,v];}));
   parts.push(part);
 }
 const rig=validateChibiRig({format:'chibirig',version:1,mode:'authored',canvas:{w:width,h:height},bones,parts,
   animations:m.animations,clips:[{name:'idle',start:0,duration:60},{name:'blink',start:2.1,duration:m.animations.blink.duration},{name:'blink',start:5.9,duration:m.animations.blink.duration}],
   meta:{tool:'LMMI painted human graph',characterComposition:validateHumanGraph(JSON.parse(JSON.stringify(graph)),true)}});
 return {rig,art:base.toDataURL('image/png'),height:m.p.body.height};
}
