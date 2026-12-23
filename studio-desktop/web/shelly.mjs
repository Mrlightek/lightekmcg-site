import {createCharacter} from './characters.mjs';
import {artworkRoles,bodyArtworkRoles,lipGuide} from './artwork.mjs';

export const reference=new URL('./assets/production/shelly.webp',import.meta.url).href;
export const criteria=[
 'Silhouette and gesture read at thumbnail size',
 'Eyes, expression and proportions preserve the intended identity',
 'Skin has dimensional shading and intentional highlights',
 'Hair has distinct masses, strands and clean edges',
 'Clothing, hands, jewelry and footwear hold up close',
 'Lighting, material response and layer seams hold up in motion'
];
// Source-space paths are authored against this specific approved drawing.
// Each visible pixel belongs to one piece, including antialiased cut edges.
const hair='M442 35 C503 -1 595 7 615 53 Q670 75 701 134 C722 159 715 183 739 224 Q776 289 749 347 C776 407 758 447 732 476 Q735 507 710 538 L607 488 L597 452 Q542 511 451 428 L520 513 Q539 555 476 593 Q512 658 442 707 Q450 750 402 760 Q348 756 352 697 Q330 751 294 726 Q273 707 294 689 Q291 721 315 704 Q341 687 296 661 Q267 646 254 616 Q236 611 253 586 Q247 607 264 598 L272 571 Q246 545 268 505 Q207 441 274 390 Q222 337 283 289 Q264 156 442 35Z';
const body='M392 380 L650 288 604 480 Q617 511 678 521 Q707 523 738 566 L806 633 Q839 674 811 711 Q773 789 736 784 L713 806 679 809 Q712 914 611 1057 L632 1262 627 1274 Q632 1362 689 1392 L698 1421 Q683 1440 616 1424 L585 1409 573 1347 580 1275 564 1270 547 1218 512 1154 478 1264 486 1268 Q461 1344 505 1391 L511 1413 Q468 1424 405 1401 L400 1332 431 1245 467 1114 486 1060 Q401 972 387 934 L383 969 375 966 370 935 365 962 370 994 Q312 961 321 919 L333 884 328 853 Q289 829 319 782 L349 719 383 606Z';
const cuts={
 head:[543,456,hair,9],
 hand_L:[707,793,'M604 759 L642 734 Q689 751 718 795 L704 833 628 837Z',5],
 forearm_L:[785,661,'M677 739 L733 673 804 638 853 683 737 818 705 792Z',2],
 upper_arm_L:[678,541,'M671 501 L860 626 735 725 697 673 676 568Z',0],
 torso:[565,754,'M338 299 L664 270 699 610 703 676 657 721 643 759 Q552 778 448 752 L452 685 394 569Z',1],
 hips:[555,795,'M452 749 L680 752 705 843 419 829Z',0],
 foot_L:[604,1270,'M569 1271 L652 1264 756 1450 576 1450Z',4],
 shin_L:[548,1069,'M474 1050 L598 1021 672 1260 551 1278 507 1137Z',3],
 thigh_L:[500,818,'M448 779 L535 792 563 894 610 1072 493 1092 388 949 384 886 421 844Z',2],
 foot_R:[456,1257,'M391 1232 L523 1276 537 1448 353 1448Z',-3],
 shin_R:[519,1060,'M381 1045 L565 1045 567 1280 382 1248Z',-4],
 thigh_R:[602,817,'M450 772 L717 792 710 1090 446 1077Z',-5],
 hand_R:[357,885,'M293 879 L386 889 405 1021 269 1005Z',3],
 forearm_R:[363,776,'M278 752 L459 759 408 895 277 878Z',1],
 upper_arm_R:[433,555,'M290 560H458V785H290Z',-1]
};
export async function shelly(id){
 const img=new Image();img.src=reference;await img.decode();
 const w=1086,h=1448,uv=([x,y])=>[x/w,y/h];
 if(img.naturalWidth!==w||img.naturalHeight!==h)throw Error('Shelly reference dimensions changed.');
 function canvas(){
   const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');
 }
 const rest=canvas(),full=new Path2D(body);full.addPath(new Path2D(hair));
 rest.fill(full);
 rest.fill(new Path2D(hair));
 rest.globalCompositeOperation='destination-out';
 rest.fill(new Path2D('M696 655 Q709 680 723 689 L709 711 Q681 720 689 755 L651 741 Q662 704 685 690Z'));
 rest.globalCompositeOperation='source-in';rest.drawImage(img,0,0);
 rest.globalCompositeOperation='source-over';
 const actor=createCharacter(id,'Shelly',rest.canvas.toDataURL('image/webp',.97));
 const layers={},part=canvas(),roles=Object.keys(bodyArtworkRoles);
 const owner=new Uint8Array(w*h);
 // Resolve uncovered slivers by body region, then apply the authored masks.
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const role=j<495?'head':j<766?'torso':j<828?'hips':j<1060?'thigh':j<1260?'shin':'foot';
   owner[j*w+i]=roles.indexOf(j<828?role:role+(i<(j<1060?540:526)?'_R':'_L'));
 }
 for(const [index,role] of roles.entries()){
   part.clearRect(0,0,w,h);part.fill(new Path2D(cuts[role][2]));
   const alpha=part.getImageData(0,0,w,h).data;
   for(let i=0;i<owner.length;i++)if(alpha[i*4+3]>=128)owner[i]=index;
 }
 const pixels=new Uint32Array(rest.getImageData(0,0,w,h).data.buffer);
 const output=part.createImageData(w,h),dest=new Uint32Array(output.data.buffer);
 for(const [index,role] of roles.entries()){
   const [x,y,,depth]=cuts[role];
   for(let i=0;i<owner.length;i++)dest[i]=owner[i]===index?pixels[i]:0;
   part.putImageData(output,0,0);
   layers[role]={art:part.canvas.toDataURL('image/webp',.96),joint:{pivot:uv([x,y]),rotation:0},depth,x:0,y:0,opacity:1};
 }
 return Object.assign(actor,{layers,illustrated:true,layerMode:'depth',
   ...lipGuide([[475,403],[589,382],[530,405],[530,410]].map(uv)),
   modelGuide:{schema:'character-guide/1',sourceSize:[w,h],space:'normalized-top-left',
    landmarks:Object.fromEntries(Object.entries({eyeL:[454,305],eyeR:[575,281],nose:[520,358],chin:[537,475],pendant:[583,561],belt:[582,781]}).map(([k,v])=>[k,uv(v)])),
    surfaces:Object.fromEntries(Object.entries(cuts).map(([k,v])=>[k,v[2]])),
    materials:['skin','hair','eye','gold','turquoise','printed blouse','trousers','leather boots'],
    missingViews:['profile','back','occluded surfaces']}});
}
