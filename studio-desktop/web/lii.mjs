// Keep source pixels in memory. Never invoke the paid editor from this panel.
export function mountLocalImages(host,{studio,photo,direction,run,build,status}){
 host.innerHTML=`<summary>Generate locally · LII</summary>
 <small>CPU preview · requires the local model. For cutouts, ask for one full-length figure on a plain contrasting background.</small>
 <label>Image direction<textarea rows="3" maxlength="1200" data-prompt placeholder="Describe an image or use the character description"></textarea></label>
 <div class="lc-grid">
 <label>Canvas<select data-size><option>384x512</option><option>256x320</option><option>512x512</option><option>512x768</option></select></label>
 <label>Seed<input data-seed inputmode="numeric" maxlength="10" value="42"></label>
 <label>Steps<input data-steps inputmode="numeric" maxlength="2" value="8"></label>
 <label><input data-source type="checkbox"> Use selected reference locally</label></div>
 <button type="button" data-generate>Generate preview</button>
 <div hidden data-result><canvas style="max-width:100%;max-height:420px;background:#263343"></canvas>
 <p data-info></p>
 <label>Background removal<input data-tolerance type="range" min="0" max="140" value="0"></label>
 <small>Samples the top left corner. Review the outline before separating layers.</small>
 <div class="lc-bar"><a download="Lightek-preview.png">Save PNG</a>
 <button type="button" data-separate>Use as illustrated actor</button></div></div>`;
 const q=s=>host.querySelector(s),view=q('canvas'),ctx=view.getContext('2d');
 let original;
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
 q('[data-tolerance]').oninput=matte;
 q('[data-separate]').onclick=()=>run(()=>build(q('a').href));
 q('[data-generate]').onclick=()=>run(async()=>{
   const req={prompt:q('[data-prompt]').value.trim()||direction(),size:q('[data-size]').value,
     steps:Number(q('[data-steps]').value),seed:Number(q('[data-seed]').value)};
   if(!req.prompt.trim())throw Error('Describe the image first.');
   if(q('[data-source]').checked){
     const url=photo();
     if(!url)throw Error('Add a reference above first.');
     const img=new Image();img.src=url;await img.decode();
     const c=document.createElement('canvas'),[w,h]=req.size.split('x').map(Number);
     c.width=w;c.height=h;
     const g=c.getContext('2d'),scale=Math.min(w/img.width,h/img.height);
     g.fillStyle='#eee';g.fillRect(0,0,w,h);
     g.drawImage(img,(w-img.width*scale)/2,(h-img.height*scale)/2,img.width*scale,img.height*scale);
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
   const {art,receipt}=result;
   const img=new Image();img.src=art;await img.decode();
   view.width=img.width;view.height=img.height;ctx.drawImage(img,0,0);
   original=ctx.getImageData(0,0,img.width,img.height);
   q('[data-tolerance]').value=0;matte();
   q('[data-info]').textContent=[receipt.mode,receipt.size,'Seed '+receipt.seed,receipt.steps+' steps',elapsed()+'s','Model '+receipt.model.slice(0,10)].join(' · ');
   q('[data-result]').hidden=false;
   status('Local preview ready. Save it or review the cutout.');
 });
}
