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
    #lii-desk .models{padding:12px;background:#101f33;border:1px solid #38516d;border-radius:12px;margin-top:12px}
    #lii-desk .models summary{margin:0;font-weight:bold}
    #lii-desk .models p{color:#aec4de;font-size:13px}
    #lii-desk .models button{margin:3px 0}
    #lii-desk #models-list div{display:flex;justify-content:space-between;border-bottom:1px solid #2e445d;padding:7px 0;gap:10px}
    #lii-desk video{max-width:100%;max-height:42vh}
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
    <details class="models" open><summary>Nevaeh · Model library</summary>
    <p id="hardware">Local CPU</p><div id="models-list"></div>
    <p>Auto picks verified LCM for 4–8 step text drafts unless more approved drafts favor standard SD 1.5. Longer renders and references always use standard SD 1.5.</p>
    <label><input type="checkbox" id="standard"> Force standard SD 1.5</label>
    <p id="votes"></p><button id="prefer">Approve draft</button> <button id="unprefer">Remove vote</button>
    <button id="sync" class="primary">Find &amp; verify models</button>
    <details><summary>Public candidates</summary><p>Metadata only. Models outside the supported catalog require review and a compatible adapter.</p><pre id="candidates"></pre></details>
    <details><summary>Individual setup</summary><button id="register">Connect verified SD 1.5</button> <button id="install">Install depth model</button></details></details>
    <details class="models"><summary>Lightek color training</summary>
    <p>Choose an original generated frame. Only explicitly approved work teaches this project’s color model. Reference-based images are excluded.</p>
    <button id="learn">Approve &amp; learn</button> <button id="forget">Forget frame</button> <button id="grade">Apply learned color</button></details>
    <details><summary>Operation inspector</summary><select id="ops" aria-label="Operation"></select><pre id="hint"></pre><div id="input-links"></div>
    <textarea aria-label="JSON arguments" id="args" rows="4">{}</textarea>
    <label>Revision <input id="rev" type="number" value="0"></label>
    <button id="check">Dry run</button><button id="execute">Run</button></details>
    <output role="status" id="lii-status"></output><pre id="result"></pre></div>
    <div class="stage"><div class="row"><select aria-label="Gallery" id="gallery"></select><button id="refresh">Refresh</button></div>
    <div class="frame"><span id="empty">Generate a scene or add a private PNG</span><img alt="Project preview" hidden></div>
    <div class="row"><button id="light">Light from left</button><button id="restore">Sharpen</button><button id="denoise">Denoise</button><button id="matte">Cut out</button><button id="depth">Relative depth</button><button id="review">Check PNG</button></div>
    <details class="models"><summary>Motion · 24 fps</summary>
    <p>Choose two nearby poses in the same shot. RIFE generates 11 intermediate frames.</p>
    <div class="row"><button id="first">Set first frame</button><button id="last">End on selection &amp; render</button></div>
    <video id="clip" hidden controls loop muted playsinline></video><a id="clip-save" hidden download="Lightek-Motion.mp4">Save MP4</a></details>
    <details><summary>Selected record</summary><pre id="receipt"></pre></details><div id="queue"></div></div></div>`;
    document.body.append(panel);
    const el=id=>panel.querySelector('#'+id), img=panel.querySelector('img');
    let records=[], timer, epoch=0;
    let modelTimer,first; function close(){clearTimeout(modelTimer);clearTimeout(timer);panel.remove();open.focus()}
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
      if(!r.model&&!el('lii-status').textContent)el('lii-status').textContent='Choose Find & verify models to set up generation.';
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
    function clearClip(){
      first=null;el('first').textContent='Set first frame';
      el('clip').pause();
      for(const id of ['clip','clip-save']){el(id).hidden=true;el(id).removeAttribute(id==='clip'?'src':'href')}
    }
    async function library(start=false){
      clearTimeout(modelTimer);
      const project=el('project').value;
      if(!project)return;
      const r=await call(start?'library.sync':'library.status',{confirmed:start});
      if(!panel.isConnected||project!==el('project').value)return;
      el('hardware').textContent=r.cpu+' · '+r.ram+' GiB RAM · '+(r.running?'Checking…':'Local CPU');
      el('sync').disabled=r.running;
      const votes=r.preference?.approved||{};
      el('votes').textContent='Approved drafts · LCM '+(votes.lcm||0)+' / Standard '+(votes.euler_a||0);
      el('models-list').replaceChildren();
      for(const [id,title] of Object.entries({sd15:'SD 1.5 · Image',fast:'LCM · Draft',motion:'RIFE · Motion',depth:'Depth Anything'})){
        const row=document.createElement('div'),state=document.createElement('span');
        row.textContent=title;state.textContent=r.states[id]||'Unchecked';row.append(state);el('models-list').append(row);
      }
      el('candidates').textContent=(r.states.candidates||[]).map(x=>x.repo+' · '+x.task+' · '+x.license).join('\n')||r.states.discovery||'No search yet';
      if(r.running)modelTimer=setTimeout(()=>library().catch(show),2500);
      else if(r.states.sd15==='Verified')el('lii-status').textContent='Image model verified';
    }
    bind('sync',()=>{if(!el('project').value)throw Error('Choose a project first.');
      if(confirm('Search public model metadata and install missing supported weights? Up to 4.5 GB plus runtime dependencies. SD 1.5 uses CreativeML OpenRAIL-M, LCM uses OpenRAIL++, RIFE uses MIT and Depth Anything Small uses Apache 2.0. No project content is sent.'))return library(true)});
    for(const id of ['prefer','unprefer'])bind(id,async()=>{
      if(!confirm(id==='prefer'?'Approve this Lightek-owned text draft to guide model selection in this project?':'Remove this frame’s vote?'))return;
      await call('library.'+id,{pin:pin(),confirmed:true});
      await library();
    });
    for(const id of ['learn','forget'])bind(id,()=>{
      if(confirm(id==='learn'?'Confirm this is Lightek-owned work approved for project color training.':'Remove this training example? Existing renders will remain.'))return run('library.'+id,{confirmed:true,consent:'lightek-owned-color',pin:pin()});
    });
    bind('grade',()=>run('library.grade',{pin:pin()}));
    bind('first',()=>{clearClip();first=pin();el('first').textContent='Start · '+first.id.slice(-10)});
    bind('last',async()=>{
      if(!first)throw Error('Set the first frame.');
      const start=first;
      el('lii-status').textContent='Generating intermediate frames…';
      const r=await call('library.clip',{pin:start,end:pin()});
      if(start!==first)return;
      el('clip').src=el('clip-save').href=r.video;
      el('clip').hidden=el('clip-save').hidden=false;
      el('lii-status').textContent='13 frames · 24 fps';
    });
    el('project').onchange=()=>{clearClip();el('models-list').replaceChildren();el('votes').textContent='';el('candidates').textContent='';library().catch(show);records=[];el('gallery').replaceChildren();el('queue').replaceChildren();el('lii-status').textContent='';el('result').textContent='';el('prompt').value='';el('file').value='';el('use').checked=false;preview();refresh().catch(show)};
    el('gallery').onchange=()=>preview().catch(show);
    bind('refresh',refresh);
    bind('register',()=>run('register',{confirmed:true}));
    bind('install',()=>{if(confirm('Download Depth Anything V2 Small and ONNX Runtime? This requires network access.'))return run('installDepth',{confirmed:true})});
    bind('render',()=>run('generate.create',{autoModel:!el('standard').checked,prompt:el('prompt').value,seed:+el('seed').value,steps:+el('steps').value,width:+el('width').value,reference:el('use').checked?pin():null}));
    bind('add',async()=>{
      const file=el('file').files[0];
      if(!file||file.size>4194304)throw Error('Choose a PNG under 4 MB.');
      const project=el('project').value;
      const image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Cannot read image'));r.readAsDataURL(file)});
      if(project===el('project').value)await run('reference.ingest',{image,consent:'local-storage',args:{purpose:'subject'}});
    });
    bind('erase',()=>{const consent=selected()?.consent;if(!consent)throw Error('Select the reference entry in the gallery.');if(confirm('Erase this reference and hide linked results?')){clearClip();return run('reference.delete',{args:{consent}})}});
    for(const kind of ['matte','restore','denoise'])bind(kind,()=>run('edit.'+kind,{args:{source:pin()}}));
    bind('light',()=>run('edit.relight',{args:{source:pin(),lighting:'left'}}));
    bind('depth',()=>run('depth',{pin:pin()}));
    bind('review',()=>run('evaluation.run',{args:{target:pin(),technical:'not_run',measurements:[]}}));
    try{
      const c=await call('catalog');
      el('project').add(new Option('Choose a saved project',''));
      for(const p of c.projects)el('project').add(new Option(p.title,p.id));
      for(const k of Object.keys(c.operations))el('ops').add(new Option(k,k));
      el('ops').onchange=()=>{
        const op=c.operations[el('ops').value];
        const describe=field=>field.enum?.join(' / ')||field.$ref?.split('/').pop()||field.type;
        el('hint').textContent=[op.ui+' · '+op.permission,
          ...Object.entries(op.inputs).map(([key,field])=>key+' ← '+(op.automatic.includes(key)?'Studio processor':describe(field))),
          ...Object.keys(op.optional).map(key=>key+' (optional)')].join('\n');
        const links=el('input-links');links.replaceChildren();
        for(const [key,field] of Object.entries(op.inputs)){
          if(describe(field)!=='pin'||op.automatic.includes(key))continue;
          const button=document.createElement('button');
          button.textContent='Use selection for '+key;
          button.onclick=()=>{
            try{
              const args=JSON.parse(el('args').value);
              if(key==='source'&&selected()?.type!=='artwork')throw Error('Select an artwork in the gallery.');
              args[key]=pin();
              el('args').value=JSON.stringify(args,null,2);
            }catch(error){show(error)}
          };
          links.append(button);
        }
      };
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
