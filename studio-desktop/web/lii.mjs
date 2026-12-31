import {portraitFile} from './characters.mjs';
import {prepareWishPhoto,refineWishTile,removeWishMatte,assessWishFraming} from './wish-photo.mjs';
// Derive a colour curve from opaque paint only. No geometry from the
// style character is copied into the subject's conditioning image.
async function shellyColour(ctx,w,h){
 const style=new Image();style.src='/assets/production/shelly.webp';await style.decode();
 const swatch=document.createElement('canvas');swatch.width=144;swatch.height=192;
 const g=swatch.getContext('2d');g.drawImage(style,0,0,144,192);
 const paint=g.getImageData(0,0,144,192).data;
 const frame=ctx.getImageData(0,0,w,h),pixels=frame.data;
 function histogram(data,k){
   const counts=new Float64Array(256);let n=0;
   for(let i=0;i<data.length;i+=4)if(data[i+3]>200){counts[data[i+k]]++;n++;}
   if(!n)throw Error('No opaque paint in the style reference.');
   let sum=0;
   for(let j=0;j<256;j++)counts[j]=(sum+=counts[j])/n;
   return counts;
 }
 for(let k=0;k<3;k++){
   const src=histogram(pixels,k),target=histogram(paint,k),lut=new Uint8ClampedArray(256);
   for(let i=0,j=0;i<256;i++){
     while(j<255&&target[j]<src[i])j++;
     lut[i]=0.78*i+0.22*j;
   }
   for(let i=k;i<pixels.length;i+=4)pixels[i]=lut[pixels[i]];
 }
 ctx.putImageData(frame,0,0);
}

// Native status is a presentation hint only; the server still verifies the
// local evidence, current resource admission, permission and human approval.
// Standalone browser clients retain their existing server-side gate.
export function liiStartupAvailability(state, native, size, steps){
 if(!native&&!state)return {allowed:true,message:'Local verification is checked by the server.'};
 if(state?.status!=='ready'||state.code!=='ARTIFACT_VERIFIED'||!(/^[0-9a-f]{64}$/).test(state.probeDigest||'')||!Number.isFinite(state.peakRSSBytes)||state.peakRSSBytes<=0||state.peakRSSBytes>5120*1048576)
   return {allowed:false,message:state?.message||'Waiting for Nevaeh to verify local character generation.'};
 if(size!==state.size||!Number.isInteger(steps)||steps<4||steps>state.maxSteps)
   return {allowed:false,message:'This canvas and step count need local verification before Generate.'};
 return {allowed:true,message:'Local probe verified · '+Math.round(state.peakRSSBytes/1048576)+' MiB peak RSS. Gatekeeper confirms each preview.'};
}

// Keep source pixels in memory. Never invoke the paid editor from this panel.
export function mountLocalImages(host,{studio,photo,direction,run,build,status,defaultProvider="sd15",preview=()=>{}}){
 host.innerHTML=`<summary>Generate locally · LII</summary>
 <small>Local CPU previews · Gatekeeper confirms each generation on this Mac.</small><small class="lc-matte-warning">Smart cutout is bypassed pending bounded CPU and Mac verification. Manual cutout remains available after generation.</small>
 <div class="lc-bar"><button type="button" data-private>Choose private photo</button>
 <input type="file" hidden data-file accept="image/jpeg,image/png,image/webp">
 <button type="button" hidden data-clear>Clear private photo</button></div>
 <small data-privacy>Private photos stay out of project history and the paid editor. Only save a result after reviewing it.</small>
 <label>Image model<select data-provider><option value="sd15">Standard · SD 1.5</option><option value="dreamshaper8-fp16" disabled>Cinematic · DreamShaper 8 (Mac binding pending)</option></select></label>
 <div data-pack-row hidden><small data-pack-state role="status">Check local pack</small><div class="lc-bar"><a href="https://huggingface.co/Lykon/dreamshaper-8" target="_blank" rel="noreferrer">Model terms</a><button type="button" data-pack-install>Review terms &amp; install cinematic pack</button><button type="button" data-pack-refresh>Check installation</button></div><small>2.13 GB of pinned weights; no image leaves LS. Start with a small preview. Full-body CPU rendering can take many minutes; higher step counts may exceed the time limit. Setup must pass CPU probes.</small></div>
 <label>Image direction<textarea rows="3" maxlength="1200" data-prompt placeholder="Describe an image or use the character description"></textarea></label>
 <div class="lc-grid">
 <label>Finish<select data-finish><option value="plain">As described</option><option value="wdd-full">WDD · cinematic full-body character</option><option value="shelly">Shelly · illustrated portrait</option></select></label>
 <label>Canvas<select data-size><option>256x320</option><option>384x512</option><option>512x512</option><option>512x768</option></select></label>
 <label>Seed<input data-seed inputmode="numeric" maxlength="10" value="42"></label>
 <label>Steps<input data-steps inputmode="numeric" maxlength="2" value="4"></label>
 <label><input data-source type="checkbox"> Use selected reference locally</label></div>
 <label data-redraw-row hidden>Redraw <output>46%</output><input type="range" data-redraw min="25" max="75" value="46"><small>Lower values stay closer to the photo. Higher values allow more changes.</small></label>
 <small data-note hidden>Nevaeh uses the selected photo for composition and Shelly for colour and art direction. Likeness needs review.</small>
 <label data-framing-row hidden>Source framing<select data-framing><option value="full">Full-body source photo</option><option value="cropped">Cropped photo · infer unseen lower body</option></select></label>
 <div data-face-reference hidden>
 <div class="lc-bar"><button type="button" data-layout-choose>Mark cropped wardrobe photo</button><button type="button" data-face-choose>Add close-up face reference</button>
 <input type="file" data-face-file hidden accept="image/jpeg,image/png,image/webp">
 <button type="button" data-face-clear hidden>Clear face reference</button></div>
 <div data-face-controls hidden>
 <small>Mark image-left pupil, image-right pupil, then the center of the lips. The close-up is optional. Only use photographs you have permission to use.</small>
 <div class="lc-grid">
 <div><label>Wardrobe photo</label><canvas data-wardrobe-points style="width:100%;height:auto;cursor:crosshair;touch-action:none"></canvas><button type="button" data-wardrobe-reset>Reset points</button></div>
 <div data-close-up hidden><label>Close-up photo</label><canvas data-face-points style="width:100%;height:auto;cursor:crosshair;touch-action:none"></canvas><button type="button" data-face-reset>Reset points</button></div></div>
 <label data-face-weight-row hidden>Face reference contribution<input data-face-weight type="range" min="25" max="100" value="82"></label>
 <button type="button" data-face-preview>Preview generation input</button>
 <img data-face-composite hidden alt="Full conditioning preview" style="max-width:100%;max-height:360px">
 <label><input type="checkbox" data-face-reviewed> I reviewed the face and composition</label>
 <small data-face-status>Private local conditioning only; visual identity is not automatically verified.</small>
 </div></div>
 <label data-auto-row hidden><input type="checkbox" disabled data-matte-disabled data-auto> Nevaeh contour correction · bounded worker unverified</label>
 <small data-local-readiness role="status" aria-live="polite"></small>
 <button type="button" data-generate>Generate preview</button>
 <div hidden data-result><div style="display:flex;align-items:center;gap:6px"><img hidden alt="Original reference" style="width:48%"><canvas style="max-width:100%;max-height:420px;background:#263343"></canvas></div>
 <p data-info></p>
 <div data-detail hidden><label>1024 × 1536 detail pass<select data-detail-region><option value="face">Face and hair</option><option value="torso">Bodice and jewelry</option><option value="wardrobe">Wardrobe</option><option value="shoes">Legs and shoes</option></select></label>
 <button type="button" data-refine>Refine selected region locally</button><button type="button" data-revert>Revert to draft</button><small>One CPU pass at a time. This is an inferred detail edit, not proof of improved identity.</small></div>
 <div class="lc-bar" hidden><button type="button" data-smart-matte data-matte-disabled disabled>Smart cutout · disabled</button><button type="button" data-matte-setup data-matte-disabled disabled>Install smart cutout</button><a href="https://huggingface.co/onnx-community/BiRefNet_lite-ONNX" target="_blank" rel="noreferrer">MIT model terms</a></div><small data-matte-status role="status">BiRefNet Lite bypassed: bounded CPU and Mac verification pending. Use the manual background slider and review the outline.</small>
 <label>Background removal<input data-tolerance type="range" min="0" max="140" value="0"></label>
 <small>Removes connected background colors; review the outline before separating layers.</small>
 <label><input type="checkbox" data-reviewed> I reviewed the transparent outline</label>
 <div class="lc-bar"><a download="Lightek-preview.png">Save PNG</a>
 <button type="button" data-separate>Use as illustrated actor</button></div></div>`;
 const q=s=>host.querySelector(s),view=q('[data-result] canvas'),ctx=view.getContext('2d');
 const startupState=()=>window.lightekAppState?.liiStartup;
 const isNative=()=>Boolean(window.webkit?.messageHandlers?.saveFile);
 const availability=(size,steps)=>liiStartupAvailability(startupState(),isNative(),size,steps);
 let initialProof,selectionChanged=false,selectionTimer;
 const selectedSettings=()=>({size:q('[data-size]').value,steps:Number(q('[data-steps]').value)});
 function requestSelection(){
   selectionChanged=true;
   clearTimeout(selectionTimer);
   refreshReadiness();
   const {size,steps}=selectedSettings();
   if(!['256x320','384x512','512x512','512x768'].includes(size)||!Number.isInteger(steps)||steps<4||steps>40)return;
   const bridge=window.webkit?.messageHandlers?.liiProbeSettings;
   if(!bridge)return;
   if(!availability(size,steps).allowed)q('[data-local-readiness]').textContent='Waiting to verify '+size+' · '+steps+' steps on the local CPU…';
   selectionTimer=setTimeout(()=>{
     if(!host.isConnected)return;
     bridge.postMessage({size,steps:String(steps)});
   },800);
 }
 function refreshReadiness(){
   const proof=startupState();
   if(proof?.status==='ready'&&proof.probeDigest!==initialProof){
     initialProof=proof.probeDigest;
     if(!selectionChanged&&q('[data-finish]').value==='plain'){q('[data-size]').value=proof.size;q('[data-steps]').value='4';}
   }
   const gate=availability(q('[data-size]').value,Number(q('[data-steps]').value));
   q('[data-local-readiness]').textContent=gate.message;
   q('[data-generate]').disabled=!gate.allowed;
   q('[data-refine]').disabled=!availability('512x512',16).allowed;
   q('[data-size]').disabled=q('[data-finish]').value==='wdd-full';
   for(const control of host.querySelectorAll('[data-matte-disabled]'))control.disabled=true;
 }
 window.addEventListener('lightek-app-state',refreshReadiness);
 q('[data-size]').addEventListener('change',requestSelection);
 q('[data-steps]').addEventListener('input',requestSelection);
 const approvedPreview=async req=>{
   const gate=availability(req.size,req.steps);
   if(!gate.allowed)throw Error(gate.message);
   const result=await studio.localImage({...req,mode:'manual',confirmed:true,consent:'local-review-once'});
   if(result?.verification?.status!=='artifact_verified'||!result.art||!result.receipt?.sha256)throw Error('No verified local artifact receipt was returned.');
   return result;
 };
 let original,privatePhoto,draft,polished,facePhoto,wardrobeArt,reviewedInput;
 let packReady=false,packPoll;
 async function refreshPack(){const r=await studio.cinematicPack({action:'status'});packReady=r.ready===true;const state=r.state??{};q('[data-pack-state]').textContent=packReady?'Local cinematic pack verified. Review generated art.':(state.message||'Not installed');q('[data-pack-install]').disabled=['starting','prerequisite','downloading','probing'].includes(state.phase);return r;}
 q('[data-provider]').onchange=()=>run(async()=>{const cinematic=q('[data-provider]').value==='dreamshaper8-fp16';q('[data-pack-row]').hidden=!cinematic;if(cinematic){if(q('[data-finish]').value==='wdd-full'&&q('[data-steps]').value==='24')q('[data-steps]').value='8';await refreshPack();}});
 q('[data-pack-refresh]').onclick=()=>run(refreshPack);
 if(defaultProvider==='dreamshaper8-fp16'){q('[data-provider]').value=defaultProvider;q('[data-pack-row]').hidden=false;run(refreshPack);}
 q('[data-pack-install]').onclick=()=>run(async()=>{if(!window.confirm('Have you reviewed and accepted the DreamShaper 8 CreativeML OpenRAIL-M model terms? This downloads 2.13 GB of weights and runs local CPU probes.'))return;await studio.cinematicPack({action:'install',acceptLicense:true});await refreshPack();clearInterval(packPoll);packPoll=setInterval(async()=>{if(!host.isConnected){clearInterval(packPoll);return;}try{const r=await refreshPack();if(r.ready||r.state?.phase==='failed')clearInterval(packPoll);}catch(e){clearInterval(packPoll);status(e.message);}},3000);});
 const wardrobePoints=[],facePoints=[], faceCanvases={wardrobe:q('[data-wardrobe-points]'),face:q('[data-face-points]')};
 function dirtyFace(){
   reviewedInput=null;
   q('[data-face-reviewed]').checked=false;q('[data-face-composite]').hidden=true;q('[data-face-composite]').removeAttribute('src');
   q('[data-face-status]').textContent='Review the registered face before generation.';
 }
 async function drawPoints(kind){
   const c=faceCanvases[kind],url=kind==='wardrobe'?wardrobeArt:facePhoto,points=kind==='wardrobe'?wardrobePoints:facePoints;
   if(!url){c.width=1;c.height=1;return;}
   const im=new Image();im.src=url;await im.decode();const scale=Math.min(1,600/im.naturalWidth,750/im.naturalHeight);
   c.width=Math.round(im.naturalWidth*scale);c.height=Math.round(im.naturalHeight*scale);
   const g=c.getContext('2d');g.drawImage(im,0,0,c.width,c.height);
   points.forEach(([x,y],i)=>{g.fillStyle='#0be7ff';g.strokeStyle='#101820';g.lineWidth=2;g.beginPath();g.arc(x*c.width,y*c.height,7,0,Math.PI*2);g.fill();g.stroke();g.font='bold 16px sans-serif';g.fillText(String(i+1),x*c.width+9,y*c.height-7);});
 }
 function referenceOptions(){return {art:facePhoto,wardrobePoints:wardrobePoints.map(p=>p.slice()),facePoints:facePoints.map(p=>p.slice()),weight:+q('[data-face-weight]').value/100};}
 async function syncWardrobe(){
   const next=privatePhoto||photo();if(!next)throw Error('Choose the wardrobe photograph first.');
   if(wardrobeArt!==next){wardrobeArt=next;wardrobePoints.length=0;dirtyFace();}
   await drawPoints('wardrobe');
 }
 for(const kind of ['wardrobe','face']){
   const c=faceCanvases[kind],points=kind==='wardrobe'?wardrobePoints:facePoints;
   c.addEventListener('click',e=>{
     if(points.length===3)return;
     const r=c.getBoundingClientRect();if(!r.width||!r.height)return;
     points.push([Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]);
     dirtyFace();drawPoints(kind).catch(e=>status(e.message));
   });
   q('[data-'+kind+'-reset]').onclick=()=>{points.length=0;dirtyFace();drawPoints(kind).catch(e=>status(e.message));};
 }
 q('[data-layout-choose]').onclick=()=>run(async()=>{await syncWardrobe();q('[data-face-controls]').hidden=false;});
 q('[data-face-choose]').onclick=()=>q('[data-face-file]').click();
 q('[data-face-file]').onchange=()=>run(async()=>{
   const file=q('[data-face-file]').files[0];q('[data-face-file]').value='';if(!file)return;
   await syncWardrobe();facePhoto=await portraitFile(file);facePoints.length=0;dirtyFace();
   q('[data-face-controls]').hidden=false;q('[data-face-clear]').hidden=false;q('[data-close-up]').hidden=false;q('[data-face-weight-row]').hidden=false;await drawPoints('face');
 });
 q('[data-face-clear]').onclick=()=>{
   facePhoto=null;facePoints.length=0;dirtyFace();
   q('[data-face-clear]').hidden=true;q('[data-close-up]').hidden=true;q('[data-face-weight-row]').hidden=true;
   faceCanvases.face.width=faceCanvases.face.height=1;
 };
 q('[data-face-weight]').oninput=dirtyFace;
 q('[data-face-preview]').onclick=()=>run(async()=>{
   await syncWardrobe();if((q('[data-framing]').value==='cropped'||facePhoto)&&wardrobePoints.length!==3)throw Error('Mark all three wardrobe landmarks first.');
   const result=await prepareWishPhoto(wardrobeArt,q('[data-framing]').value,referenceOptions());
   reviewedInput=result;
   q('[data-face-composite]').src=result.reference;q('[data-face-composite]').hidden=false;
   q('[data-face-reviewed]').checked=false;
   q('[data-face-status]').textContent=(result.registration?'Aligned '+result.registration.blendedPixels.toLocaleString()+' face-region pixels. ':'')+(result.pose?'The full-body pose guide includes inferred unseen anatomy and clothing. It is NOT generated artwork. ':'')+'Check framing and likeness, then confirm.';
 });
 function resetPreview(){
   original=null;view.width=1;
   draft=null;polished=null;q('[data-detail]').hidden=true;
   q('[data-result]').hidden=true;
   q('[data-result] img').removeAttribute('src');
   q('a[download]').removeAttribute('href');
   q('[data-info]').textContent='';
   q('[data-reviewed]').checked=false;
 }
 q('[data-private]').onclick=()=>q('[data-file]').click();
 q('[data-file]').onchange=()=>run(async()=>{
   const input=q('[data-file]'),file=input.files[0];input.value='';
   if(!file)return;
   privatePhoto=await portraitFile(file);
   if(facePhoto)await syncWardrobe();
   resetPreview();q('[data-source]').checked=true;
   q('[data-clear]').hidden=false;
   q('[data-privacy]').textContent='Private photo selected for this local preview only. Clear it when finished.';
 });
 q('[data-clear]').onclick=()=>{
   privatePhoto=null;q('[data-face-clear]').click();wardrobeArt=null;wardrobePoints.length=0;faceCanvases.wardrobe.width=faceCanvases.wardrobe.height=1;q('[data-face-controls]').hidden=true;resetPreview();q('[data-source]').checked=false;
   q('[data-clear]').hidden=true;
   q('[data-privacy]').textContent='Private photo cleared from this panel.';
 };
 q('[data-finish]').onchange=()=>{
   const portrait=q('[data-finish]').value==='shelly';
   const full=q('[data-finish]').value==='wdd-full';
   q('[data-face-reference]').hidden=!full;q('[data-note]').hidden=!portrait&&!full;q('[data-note]').textContent=full?'Full-body character · use the wardrobe photo alone or register a second close-up. Review all inferred details.':'Nevaeh uses the selected photo for composition and Shelly for colour and art direction. Likeness needs review.';q('[data-auto-row]').hidden=!portrait;
   q('[data-redraw-row]').hidden=!portrait&&!full;q('[data-framing-row]').hidden=!full;
   if(portrait){q('[data-source]').checked=true;q('[data-size]').value='512x512';q('[data-steps]').value='12';}
   if(full){q('[data-source]').checked=true;q('[data-size]').value='512x768';q('[data-steps]').value=q('[data-provider]').value==='dreamshaper8-fp16'?'8':'24';q('[data-redraw]').value='64';q('output').textContent='64%';}
   q('[data-size]').disabled=full;
   requestSelection();
 };
 q('[data-framing]').onchange=()=>{dirtyFace();if(q('[data-framing]').value==='cropped'){q('[data-redraw]').value='58';q('output').textContent='58%';}};
 q('[data-redraw]').oninput=()=>{q('output').textContent=q('[data-redraw]').value+'%';};
 function matte(){
   const w=view.width,h=view.height,threshold=+q('[data-tolerance]').value;
   ctx.putImageData(original,0,0);
   if(threshold){
     const frame=ctx.getImageData(0,0,w,h),d=frame.data;
     if(q('[data-finish]').value==='wdd-full'){
       ctx.putImageData(removeWishMatte(frame,threshold),0,0);q('a[download]').href=view.toDataURL();preview(view);return;
     }
     // Remove only connected background. Matching interior colours survive.
     const seen=new Uint8Array(w*h),queue=new Uint32Array(w*h);
     let count=0;
     function visit(i){
       if(seen[i])return;
       seen[i]=1;
       const k=i*4;
       if(Math.hypot(d[k]-d[0],d[k+1]-d[1],d[k+2]-d[2])<=threshold){
         d[k+3]=0;queue[count++]=i;
       }
     }
     visit(0);
     for(let j=0;j<count;j++){
       const i=queue[j];
       if(i%w)visit(i-1);
       if(i%w<w-1)visit(i+1);
       if(i>=w)visit(i-w);
       if(i<w*(h-1))visit(i+w);
     }
     ctx.putImageData(frame,0,0);
   }
   q('a[download]').href=view.toDataURL();preview(view);
 }
 q('[data-tolerance]').oninput=()=>{q('[data-reviewed]').checked=false;matte();};
 q('[data-separate]').onclick=()=>run(()=>{
   if(!q('[data-reviewed]').checked)throw Error('Review the matte before separating the actor.');
   if(q('[data-finish]').value==='wdd-full'){const report=assessWishFraming(ctx.getImageData(0,0,view.width,view.height));if(report.result==='reject')throw Error(report.reasons.join(' '));}
   return build(q('a[download]').href);
 });
 async function display(url){
   const img=new Image();img.src=url;await img.decode();view.width=img.width;view.height=img.height;ctx.drawImage(img,0,0);
   original=ctx.getImageData(0,0,img.width,img.height);q('[data-reviewed]').checked=false;matte();
 }
 q('[data-matte-setup]').onclick=()=>run(async()=>{if(!window.confirm('Install the local MIT BiRefNet lite foreground model (224 MB) and, if necessary, the pinned CPU ONNX runtime?'))return;const r=await studio.cinematicMatte({action:'install',acceptLicense:true});q('[data-matte-status]').textContent=r.state.message||'Preparing local foreground model. Check by choosing Smart cutout.';});
 q('[data-smart-matte]').onclick=()=>run(async()=>{const r=await studio.cinematicMatte({action:'status'});if(!r.ready){q('[data-matte-status]').textContent=r.state.message||'Install smart cutout first.';return;}if(!original)throw Error('Generate a preview first.');const c=document.createElement('canvas');c.width=original.width;c.height=original.height;c.getContext('2d').putImageData(original,0,0);status('Separating foreground on local CPU…');const cut=await studio.cinematicMatte({action:'apply',art:c.toDataURL('image/png')});q('[data-tolerance]').value=0;await display(cut.art);q('[data-matte-status]').textContent='Actual model matte applied; review the hair, clothing and shoes before separating layers.';});
 q('[data-refine]').onclick=()=>run(async()=>{
   if(!draft)throw Error('Generate a full-body draft first.');
   status('Refining one 512px region on the local CPU…');
   const result=await refineWishTile({...studio,localImage:req=>approvedPreview({...req,provider:q('[data-provider]').value})},polished||draft,q('[data-detail-region]').value,q('[data-prompt]').value.trim()||direction(),Number(q('[data-seed]').value));
   polished=result.art;await display(polished);status('Detail pass complete · inspect anatomy, identity and matte again.');
 });
 q('[data-revert]').onclick=()=>run(async()=>{if(draft){polished=null;await display(draft);status('Original draft restored.');}});
 q('[data-generate]').onclick=()=>run(async()=>{
   const req={prompt:q('[data-prompt]').value.trim()||direction(),size:q('[data-size]').value,
     steps:Number(q('[data-steps]').value),seed:Number(q('[data-seed]').value)};
   if(!req.prompt.trim())throw Error('Describe the image first.');
   req.provider=q('[data-provider]').value;if(req.provider==='dreamshaper8-fp16'){await refreshPack();if(!packReady)throw Error('Install and verify the cinematic pack first.');}
   const portrait=q('[data-finish]').value==='shelly';
   const full=q('[data-finish]').value==='wdd-full';
   const url=q('[data-source]').checked?(privatePhoto||photo()):null;
   const auto=portrait&&q('[data-auto]').checked;
   let reference;
   if(portrait&&!url)throw Error('Select a reference for the Shelly portrait.');
   if(full&&!url)throw Error('Select a source photograph for the full-body character.');
   if(q('[data-source]').checked){
     if(!url)throw Error('Add a reference above first.');
     if(full){
       const staged=q('[data-framing]').value==='cropped';
       if(staged||facePhoto){await syncWardrobe();if(!reviewedInput||!q('[data-face-reviewed]').checked||wardrobePoints.length!==3)throw Error('Mark the wardrobe photo, preview and confirm the full generation input first.');}
       const input=staged||facePhoto?reviewedInput:await prepareWishPhoto(url,q('[data-framing]').value);
       req.size='512x768';req.reference=input.reference;req.finish='wdd-full';req.redraw=Number(q('[data-redraw]').value);
       if(input.inferred.length)req.prompt=(req.prompt.slice(0,1000)+'; thoughtfully design the unseen lower body and shoes, which are not present in the original photo');
     }else{
     const img=new Image();img.src=url;await img.decode();
     const c=document.createElement('canvas'),[w,h]=req.size.split('x').map(Number);
     c.width=w;c.height=h;
     const g=c.getContext('2d'),scale=Math.min(w/img.width,h/img.height);
     g.fillStyle='#eee';g.fillRect(0,0,w,h);
     g.drawImage(img,(w-img.width*scale)/2,(h-img.height*scale)/2,img.width*scale,img.height*scale);
     if(portrait){
       if(auto)reference=c.toDataURL();
       await shellyColour(g,w,h);
       req.finish='shelly';req.redraw=Number(q('[data-redraw]').value);
     }
     req.reference=c.toDataURL();
     }
   }
   status('Waiting for Gatekeeper approval / local CPU preview…');
   const start=performance.now();
   const elapsed=()=>Math.floor((performance.now()-start)/1000);
   const timer=setInterval(()=>{
     const s=elapsed();
     status('Gatekeeper / local CPU preview · '+Math.floor(s/60)+'m '+s%60+'s');
   },1000);
   let result;
   try{result=await approvedPreview(req);}finally{clearInterval(timer);}
   const {receipt}=result;
   let art=result.art,review='';
   if(auto){
     status('Checking contours and fine lines locally…');
     try {
       const correction=await studio.correctPortrait({reference,candidate:art,consent:'local-review-once'});
       art=correction.art;review=' · '+correction.evaluation.iterations+' detail checks · Review likeness';
     } catch(error) {review=' · Optional correction failed; uncorrected preview only';}

   }
   resetPreview();
   const img=new Image();img.src=art;await img.decode();
   view.width=img.width;view.height=img.height;ctx.drawImage(img,0,0);
   const before=q('[data-result] img');
   before.hidden=!url;
   if(url)before.src=url;else before.removeAttribute('src');
   view.style.maxWidth=url?'48%':'100%';
   original=ctx.getImageData(0,0,img.width,img.height);
   q('[data-tolerance]').value=0;matte();
   q('[data-info]').textContent=[receipt.mode,receipt.size,'Seed '+receipt.seed,receipt.steps+' steps',elapsed()+'s',(receipt.provider||'SD 1.5')+' · Model '+receipt.model.slice(0,10),Math.round(result.verification.peakRSSBytes/1048576)+' MiB peak RSS','Verified PNG receipt'].join(' · ')+review;
   if(full){draft=art;q('[data-detail]').hidden=false;q('[data-info]').textContent+=' · Awaiting visual likeness and framing review';}
   q('[data-result]').hidden=false;
   status('Local preview ready. Save it or review the cutout.');
 });
 refreshReadiness();
 return {refreshControls:refreshReadiness,fullBody:()=>{if(q('[data-finish]').value!=='wdd-full'){q('[data-finish]').value='wdd-full';q('[data-finish]').onchange();}q('[data-source]').checked=true;},reset:()=>{q('[data-clear]').click();q('[data-prompt]').value='';q('[data-privacy]').textContent='Private photos stay out of project history and the paid editor.';}};

}

