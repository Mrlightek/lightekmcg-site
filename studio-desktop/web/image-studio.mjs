export function mountImages(send) {
  const open = document.getElementById('lii-open');
  open.onclick = async () => {
    const panel = document.createElement('section');
    panel.id='lii-desk';
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label','Image Studio');
    panel.innerHTML=`<style>
    #lii-desk{position:fixed;inset:4vh 4vw;z-index:100000;background:#0f1a2a;color:#e5efff;box-shadow:0 0 0 100vw #030911cf;overflow:auto;padding:22px;border:1px solid #34516f;border-radius:18px;font:14px/1.5 system-ui}
    #lii-desk header,#lii-desk .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
    #lii-desk header{position:static;height:auto;background:none;padding:0}
    #lii-desk h2{margin:0 auto 0 0;font-size:24px}
    #lii-desk .grid{display:grid;grid-template-columns:minmax(265px,330px) 1fr;gap:24px}
    #lii-desk :is(input,textarea,button,select){background:#182b41;color:inherit;border:1px solid #375675;border-radius:7px;padding:8px;max-width:100%;height:auto;width:auto;font:inherit}
    #lii-desk textarea{width:100%;resize:vertical;box-sizing:border-box}
    #lii-desk input[type=number]{width:64px}
    #lii-desk button:hover{border-color:#90dfff}
    #lii-desk .primary{background:#8ee0ff;color:#071927;font-weight:700}
    #lii-desk .stage{min-width:0}
    #lii-desk .frame{display:grid;place-items:center;background:radial-gradient(#1f344d,#08101a);border-radius:14px;min-height:38vh;margin-bottom:14px}
    #lii-desk img{max-width:100%;max-height:53vh}
    #lii-desk summary,#lii-desk output{display:block;color:#9adbff;cursor:pointer;margin:12px 0}
    #lii-desk pre{white-space:pre-wrap;word-break:break-all;max-height:160px;overflow:auto}
    </style>
    <header><h2>Image Studio</h2><select aria-label="Project" id="project"></select><button id="close">Close</button></header>
    <div class="grid"><div>
    <strong>Scene or illustration</strong>
    <textarea id="prompt" rows="4" maxlength="1200" placeholder="Describe your subject, setting, lens and light…"></textarea>
    <div class="row"><label>Seed <input id="seed" type="number" value="42"></label><label>Steps <input id="steps" type="number" value="12"></label></div>
    <div class="row"><select id="width" aria-label="Dimensions"><option value="512">512 × 512</option><option value="384">384 × 512</option></select><button class="primary" id="render">Generate</button></div>
    <label><input id="use" type="checkbox"> Use selected image · 45% redraw</label>
    <details><summary>Private reference</summary>
    <input type="file" id="file" accept="image/png"><p>Stored locally in this project’s vault. Revocation removes the source and hides linked results. Derived files can remain on disk.</p>
    <button id="add">Allow local storage & add PNG</button> <button id="erase">Revoke selected reference</button></details>
    <details><summary>Local models</summary><button id="register">Connect verified SD 1.5</button> <button id="install">Install depth model</button></details>
    <details><summary>Operation inspector</summary><select id="ops" aria-label="Operation"></select><pre id="hint"></pre>
    <textarea aria-label="JSON arguments" id="args" rows="4">{}</textarea>
    <label>Revision <input id="rev" type="number" value="0"></label>
    <button id="check">Dry run</button><button id="execute">Run</button></details>
    <output role="status" id="lii-status"></output><pre id="result"></pre></div>
    <div class="stage"><div class="row"><select aria-label="Gallery" id="gallery"></select><button id="refresh">Refresh</button></div>
    <div class="frame"><span id="empty">Generate a scene or add a private PNG</span><img alt="Project preview" hidden></div>
    <div class="row"><button id="light">Light from left</button><button id="restore">Sharpen</button><button id="denoise">Denoise</button><button id="matte">Cut out</button><button id="depth">Relative depth</button><button id="review">Check PNG</button></div>
    <details><summary>Selected record</summary><pre id="receipt"></pre></details><div id="queue"></div></div></div>`;
    document.body.append(panel);
    const el=id=>panel.querySelector('#'+id), img=panel.querySelector('img');
    let records=[], timer, epoch=0;
    function close(){clearTimeout(timer);panel.remove();open.focus()}
    el('close').onclick=close;
    panel.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')close()};
    el('close').focus();
    function show(err){el('lii-status').textContent=err.message}
    async function call(operation,fields={}){
      const res=await send({operation,project:el('project').value,mode:'manual',...fields});
      if(res.error)throw Error(res.error.message);
      return res;
    }
    const selected=()=>records[el('gallery').selectedIndex];
    function pin(){if(!selected())throw Error('Choose an image first.');return selected().pin}
    async function preview(){
      const ticket=++epoch;el('receipt').textContent=selected()?JSON.stringify(selected(),null,2):'';
      img.hidden=true;img.removeAttribute('src');el('empty').hidden=!!selected();
      if(!selected())return;
      const res=await call('preview',{pin:pin()});
      if(ticket===epoch){img.src=res.image;img.hidden=false}
    }
    async function refresh(){
      clearTimeout(timer);
      const project=el('project').value;
      if(!project){show(Error('Select a saved project above.'));return}
      const r=await call('gallery');
      if(!panel.isConnected||project!==el('project').value)return;
      const prior=selected()?.pin.digest;
      records=r.records.filter(x=>['reference','artwork'].includes(x.type));
      el('gallery').replaceChildren(...records.map(x=>new Option(x.type+' · '+x.pin.id.slice(-12)+' · v'+x.pin.revision,x.pin.id)));
      el('queue').replaceChildren();
      for(const j of r.jobs){
        const row=document.createElement('div');row.className='row';
        row.textContent=[j.operation,j.id.slice(-8),j.state,j.error].filter(Boolean).join(' · ');
        const button=(label,action)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>run('generate.'+action,{args:{job:j.id}});row.append(b)};
        if(['running','queued'].includes(j.state))button('Cancel','cancel');
        if(j.operation==='generate'&&j.state==='interrupted')button('Resume','resume');
        if(j.operation==='generate'&&j.state==='succeeded')button('Replay','replay');
        el('queue').append(row);
      }
      if(r.jobs.some(x=>['running','queued','cancel_requested'].includes(x.state)))timer=setTimeout(()=>refresh().catch(show),3000);
      if(!r.model&&!el('lii-status').textContent)el('lii-status').textContent='Connect SD 1.5 under Local models to generate.';
      if(prior!==selected()?.pin.digest||img.hidden||!selected())await preview();
    }
    async function run(name,fields={}){
      try{
        const project=el('project').value;
        el('lii-status').textContent='Working locally…';
        const result=await call(name,fields);
        if(project!==el('project').value)return;
        el('lii-status').textContent=result.status||'Done';
        el('result').textContent=JSON.stringify(result.result||result,null,2);
        await refresh();
      }catch(e){show(e)}
    }
    function bind(id,action){el(id).onclick=()=>Promise.resolve().then(action).catch(show)}
    el('project').onchange=()=>{records=[];el('gallery').replaceChildren();el('queue').replaceChildren();el('lii-status').textContent='';el('result').textContent='';el('prompt').value='';el('file').value='';el('use').checked=false;preview();refresh().catch(show)};
    el('gallery').onchange=()=>preview().catch(show);
    bind('refresh',refresh);
    bind('register',()=>run('register',{confirmed:true}));
    bind('install',()=>{if(confirm('Download Depth Anything V2 Small and ONNX Runtime? This requires network access.'))return run('installDepth',{confirmed:true})});
    bind('render',()=>run('generate.create',{prompt:el('prompt').value,seed:+el('seed').value,steps:+el('steps').value,width:+el('width').value,reference:el('use').checked?pin():null}));
    bind('add',async()=>{
      const file=el('file').files[0];
      if(!file||file.size>4194304)throw Error('Choose a PNG under 4 MB.');
      const project=el('project').value;
      const image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Cannot read image'));r.readAsDataURL(file)});
      if(project===el('project').value)await run('reference.ingest',{image,consent:'local-storage',args:{purpose:'subject'}});
    });
    bind('erase',()=>{const consent=selected()?.consent;if(!consent)throw Error('Select the reference entry in the gallery.');if(confirm('Erase this reference and hide linked results?'))return run('reference.delete',{args:{consent}})});
    for(const kind of ['matte','restore','denoise'])bind(kind,()=>run('edit.'+kind,{args:{source:pin()}}));
    bind('light',()=>run('edit.relight',{args:{source:pin(),lighting:'left'}}));
    bind('depth',()=>run('depth',{pin:pin()}));
    bind('review',()=>run('evaluation.run',{args:{target:pin(),technical:'not_run',measurements:[]}}));
    try{
      const c=await call('catalog');
      el('project').add(new Option('Choose a saved project',''));
      for(const p of c.projects)el('project').add(new Option(p.title,p.id));
      for(const k of Object.keys(c.operations))el('ops').add(new Option(k,k));
      el('ops').onchange=()=>{const o=c.operations[el('ops').value];el('hint').textContent=o.ui+' · '+o.permission+'\n'+o.args.join(', ')};
      el('ops').onchange();
      for(const id of ['check','execute'])bind(id,()=>{
        const name=el('ops').value;
        if(id==='execute'&&!confirm('Run '+name+' on the selected project?'))return;
        return run(name,{args:JSON.parse(el('args').value),expectedRevision:+el('rev').value,dryRun:id==='check',confirmed:id==='execute'});
      });
      await refresh();
    }catch(e){show(e)}
  };
}
