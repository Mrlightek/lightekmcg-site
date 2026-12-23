import {portraitFile} from './characters.mjs';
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

// Keep source pixels in memory. Never invoke the paid editor from this panel.
export function mountLocalImages(host,{studio,photo,direction,run,build,status}){
 host.innerHTML=`<summary>Generate locally · LII</summary>
 <small>CPU preview · requires the local model. For cutouts, ask for one full-length figure on a plain contrasting background.</small>
 <div class="lc-bar"><button type="button" data-private>Choose private photo</button>
 <input type="file" hidden data-file accept="image/jpeg,image/png,image/webp">
 <button type="button" hidden data-clear>Clear private photo</button></div>
 <small data-privacy>Private photos stay out of project history and the paid editor. Only save a result after reviewing it.</small>
 <label>Image direction<textarea rows="3" maxlength="1200" data-prompt placeholder="Describe an image or use the character description"></textarea></label>
 <div class="lc-grid">
 <label>Finish<select data-finish><option value="plain">As described</option><option value="shelly">Shelly · illustrated portrait</option></select></label>
 <label>Canvas<select data-size><option>384x512</option><option>256x320</option><option>512x512</option><option>512x768</option></select></label>
 <label>Seed<input data-seed inputmode="numeric" maxlength="10" value="42"></label>
 <label>Steps<input data-steps inputmode="numeric" maxlength="2" value="8"></label>
 <label><input data-source type="checkbox"> Use selected reference locally</label></div>
 <label data-redraw-row hidden>Redraw <output>46%</output><input type="range" data-redraw min="25" max="75" value="46"><small>Lower values stay closer to the photo. Higher values allow more changes.</small></label>
 <small data-note hidden>Nevaeh uses the selected photo for composition and Shelly for colour and art direction. Likeness needs review.</small>
 <label data-auto-row hidden><input type="checkbox" checked data-auto> Nevaeh · restore facial contours and age detail locally</label>
 <button type="button" data-generate>Generate preview</button>
 <div hidden data-result><div style="display:flex;align-items:center;gap:6px"><img hidden alt="Original reference" style="width:48%"><canvas style="max-width:100%;max-height:420px;background:#263343"></canvas></div>
 <p data-info></p>
 <label>Background removal<input data-tolerance type="range" min="0" max="140" value="0"></label>
 <small>Samples the top left corner. Review the outline before separating layers.</small>
 <label><input type="checkbox" data-reviewed> I reviewed the transparent outline</label>
 <div class="lc-bar"><a download="Lightek-preview.png">Save PNG</a>
 <button type="button" data-separate>Use as illustrated actor</button></div></div>`;
 const q=s=>host.querySelector(s),view=q('canvas'),ctx=view.getContext('2d');
 let original,privatePhoto;
 function resetPreview(){
   original=null;view.width=1;
   q('[data-result]').hidden=true;
   q('[data-result] img').removeAttribute('src');
   q('a').removeAttribute('href');
   q('[data-info]').textContent='';
   q('[data-reviewed]').checked=false;
 }
 q('[data-private]').onclick=()=>q('[data-file]').click();
 q('[data-file]').onchange=()=>run(async()=>{
   const input=q('[data-file]'),file=input.files[0];input.value='';
   if(!file)return;
   privatePhoto=await portraitFile(file);
   resetPreview();q('[data-source]').checked=true;
   q('[data-clear]').hidden=false;
   q('[data-privacy]').textContent='Private photo selected for this local preview only. Clear it when finished.';
 });
 q('[data-clear]').onclick=()=>{
   privatePhoto=null;resetPreview();q('[data-source]').checked=false;
   q('[data-clear]').hidden=true;
   q('[data-privacy]').textContent='Private photo cleared from this panel.';
 };
 q('[data-finish]').onchange=()=>{
   const portrait=q('[data-finish]').value==='shelly';
   q('[data-note]').hidden=!portrait;q('[data-auto-row]').hidden=!portrait;
   q('[data-redraw-row]').hidden=!portrait;
   if(portrait){q('[data-source]').checked=true;q('[data-size]').value='512x512';q('[data-steps]').value='12';}
 };
 q('[data-redraw]').oninput=()=>{q('output').textContent=q('[data-redraw]').value+'%';};
 function matte(){
   const w=view.width,h=view.height,threshold=+q('[data-tolerance]').value;
   ctx.putImageData(original,0,0);
   if(threshold){
     const frame=ctx.getImageData(0,0,w,h),d=frame.data;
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
   q('a').href=view.toDataURL();
 }
 q('[data-tolerance]').oninput=()=>{q('[data-reviewed]').checked=false;matte();};
 q('[data-separate]').onclick=()=>run(()=>{
   if(!q('[data-reviewed]').checked)throw Error('Review the matte before separating the actor.');
   return build(q('a').href);
 });
 q('[data-generate]').onclick=()=>run(async()=>{
   const req={prompt:q('[data-prompt]').value.trim()||direction(),size:q('[data-size]').value,
     steps:Number(q('[data-steps]').value),seed:Number(q('[data-seed]').value)};
   if(!req.prompt.trim())throw Error('Describe the image first.');
   const portrait=q('[data-finish]').value==='shelly';
   const url=q('[data-source]').checked?(privatePhoto||photo()):null;
   const auto=portrait&&q('[data-auto]').checked;
   let reference;
   if(portrait&&!url)throw Error('Select a reference for the Shelly portrait.');
   if(q('[data-source]').checked){
     if(!url)throw Error('Add a reference above first.');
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
   status('Generating locally on CPU…');
   const start=performance.now();
   const elapsed=()=>Math.floor((performance.now()-start)/1000);
   const timer=setInterval(()=>{
     const s=elapsed();
     status('Generating locally on CPU · '+Math.floor(s/60)+'m '+s%60+'s');
   },1000);
   let result;
   try{result=await studio.localImage(req);}finally{clearInterval(timer);}
   const {receipt}=result;
   let art=result.art,review='';
   if(auto){
     status('Checking contours and fine lines locally…');
     const correction=await studio.correctPortrait({reference,candidate:art,consent:'local-review-once'});
     art=correction.art;
     review=' · '+correction.evaluation.iterations+' detail checks · Review likeness';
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
   q('[data-info]').textContent=[receipt.mode,receipt.size,'Seed '+receipt.seed,receipt.steps+' steps',elapsed()+'s','Model '+receipt.model.slice(0,10)].join(' · ')+review;
   q('[data-result]').hidden=false;
   status('Local preview ready. Save it or review the cutout.');
 });
}
