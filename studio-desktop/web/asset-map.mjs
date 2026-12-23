export function mountAssetMap(send) {
  const open=document.getElementById('asset-map-open');
  open.onclick=()=>{
    const host=document.createElement('section');
    host.style.cssText='position:fixed;inset:0;z-index:200000;background:#050b16e8;display:grid;place-items:center';
    const ui=host.attachShadow({mode:'open'});
    ui.innerHTML=`<style>
      *{box-sizing:border-box}main{font:14px/1.45 system-ui;color:#edf4ff;background:#0c1523;border:1px solid #35506d;border-radius:18px;width:94vw;height:92vh;display:flex;flex-direction:column;overflow:auto}
      header,.bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}header{padding:18px 24px;background:linear-gradient(115deg,#182e49,#0d1726);border-bottom:1px solid #29425f}h1{font-size:23px;letter-spacing:-.8px;margin:0 auto 0 0}h2{font-size:19px;margin:0 0 12px}
      section{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(325px,1fr);flex:1;min-height:0}
      article,aside{overflow:auto;padding:20px}aside{border-left:1px solid #243853;background:#101e30}
      button,select,input,textarea,a{font:inherit;background:#182a40;color:inherit;border:1px solid #35516e;border-radius:9px;padding:8px 12px;max-width:100%}a{text-decoration:none}button,a{cursor:pointer}button:hover,a:hover{border-color:#8adbff}button:disabled{opacity:.45;cursor:default}
      .primary{color:#062235;background:#93e2ff;font-weight:700}#tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:12px;margin-top:16px}#tiles button{padding:0 0 10px;overflow:hidden;text-align:left;border-radius:12px}#tiles b,#tiles small{display:block;padding:0 10px;overflow-wrap:anywhere}
      .art{display:block;aspect-ratio:1.12;margin-bottom:9px;background-position:center;background-size:cover;background-color:#223249;background-repeat:no-repeat}
      p,small,summary{color:#a4bfd6}small{font-size:12px}textarea{width:100%;resize:vertical;background:#091421}summary{cursor:pointer;margin:14px 0}#plan div{border-left:2px solid #71d7ff;padding:9px 12px;margin:12px 0;background:#132841}#plan div.ask{border-color:#efbb72}#plan button{margin:5px 4px 0 0;font-size:12px}
      video,img{display:block;max-width:100%;max-height:39vh;border-radius:10px;margin:12px auto}#status{display:block;margin:12px 0;color:#a9e6ff}#tiles button.active{border-color:#8ee1ff;box-shadow:0 0 0 2px #4386ac}
      #edit label{display:block;color:#b9d4ec;margin:8px 0;font-size:12px}#edit input{display:block;width:100%;font-size:14px}fieldset{min-width:0;border:1px solid #365376;border-radius:10px;margin:10px 0}.axes{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}.axes input{padding:6px 2px}#edit button{margin:4px 3px 4px 0}#status{position:sticky;top:0;background:#101e30;z-index:2}#motion{margin:15px 0}
      @media(max-width:790px){section{display:block}article{height:42vh}aside{overflow:visible}}
    </style>
    <main role="dialog" aria-label="Production assets"><header><h1>Production assets</h1><small id="worker"></small><select id="project" aria-label="Project"><option value="">Select a project</option></select><button id="close">Close</button></header>
    <section><article><div class="bar"><input id="search" type="search" placeholder="Search names or keywords" aria-label="Search assets"><select id="kind" aria-label="Category"></select><small id="count"></small></div><button id="create" disabled>New composition</button><details><summary>Project keyword map</summary><div id="dictionary"></div></details><div id="tiles"></div></article>
    <aside><h2>Direct a shot with Nevaeh</h2>
    <textarea id="prompt" rows="3" placeholder="Nia and Carter push in for 2 seconds, then warm red armchair"></textarea>
    <p>Use “then” to cut. Try warm, cool, monochrome, push in or pull back. Each shot lasts 1–6 seconds.</p>
    <div class="bar"><button class="primary" id="resolve">Review shots</button><button id="still" disabled>Still</button><button id="video" disabled>MP4</button></div>
    <output id="status" aria-live="polite"></output><div id="preview"></div><div id="plan"></div>
    <div id="detail" hidden><h2 id="label"></h2><p id="tags"></p><div class="bar"><button id="add">Add to prompt</button><input id="alias" placeholder="Project keyword" aria-label="Project keyword"><button id="save">Map keyword</button></div><div id="aliases"></div><button id="variant">Create variant</button></div>
    <div id="edit" hidden>
      <div id="family"></div>
      <label>Name<input id="title" maxlength="96"></label>
      <label>Category<input id="category" list="categories" maxlength="48"></label><datalist id="categories"></datalist>
      <label>Shot keywords · comma separated<input id="keywords" placeholder="First keyword identifies this variant"></label>
      <label>Notes<textarea id="notes" rows="2" maxlength="2000"></textarea></label>
      <details><summary>Relationships</summary><div id="links"></div>
      <div class="bar"><select id="relation"><option>related</option><option>matches</option><option>uses</option><option>requires</option></select><select id="target"></select><button id="link">Link</button></div></details>
      <div id="motion"><h2>Motion layers</h2>
      <p>Back to front. Each layer moves over the shot duration. X and Y use the available travel from left to right and top to bottom (%). Reduce size to leave room to move.</p>
      <div id="layers"></div><div class="bar"><select id="source"></select><button id="insert">Add layer</button></div></div>
      <button id="commit" class="primary">Save asset</button>
    </div>

    <details><summary>Recent renders</summary><div id="recent"></div></details>
    </aside></section></main>`;
    document.body.append(host);
    const $=id=>ui.getElementById(id);
    let data=[],selected,plan,epoch=0;
    function close(){epoch++;host.remove();open.focus()}
    $('close').onclick=close;host.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')close()};
    const status=t=>$('status').textContent=t;
    const guard=fn=>async()=>{try{await fn()}catch(e){status(e.message)}};
    const call=(action,args={})=>send({action,project:$('project').value,...args});
    function btn(parent,label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=guard(fn);parent.append(b);return b}
    function reset(){epoch++;plan=null;$('plan').replaceChildren();$('preview').replaceChildren();$('still').disabled=$('video').disabled=true;status('')}
    let draft;
    const byId=id=>data.find(x=>x.id===id);
    const clone=value=>JSON.parse(JSON.stringify(value));
    const family=x=>x.family||x.id;
    function options(el,items){
      el.replaceChildren(...items.map(x=>new Option(x.name,x.id)));
    }
    function edit(item,variant=false){
      const creating=!item||variant;
      draft={
        asset:creating?null:item.id,revision:creating?0:item.revision||0,
        parent:variant?item.id:null,links:clone(item?.links||[]),
        layers:clone(item?.layers||(variant?[newLayer(item.id)]:[]))
      };
      $('edit').hidden=false;
      $('detail').hidden=creating;
      $('title').value=variant?item.name+' variant':item?.name||'';
      $('category').value=item?.category||'Motion';
      $('keywords').value=creating?'':(item.keywords||[]).join(', ');
      $('notes').value=item?.notes||'';
      $('motion').hidden=!(creating||item.layers);
      options($('source'),data.filter(x=>!x.layers));
      options($('target'),data.filter(x=>x.id!==draft.asset));
      $('family').replaceChildren();
      if(item)for(const other of data){
        if(other.id===item.id)continue;
        const labels=[];
        if(family(other)===family(item))labels.push('Variant');
        if(other.layers?.some(layer=>layer.source===item.id))labels.push('Layer in');
        for(const link of other.links||[])if(link.target===item.id)labels.push('Incoming '+link.type);
        if(labels.length)btn($('family'),labels.join(' · ')+' · '+other.name,()=>select(other));
      }
      drawLinks();drawLayers();
      if(creating)$('title').focus();
    }
    function newLayer(source){return {source,x:50,y:50,endX:50,endY:50,size:60}}
    function drawLinks(){
      $('links').replaceChildren();
      draft.links.forEach(({type,target},i)=>{
        const row=document.createElement('div');
        row.textContent=type+' · ';
        if(byId(target))btn(row,byId(target).name,()=>select(byId(target)));
        else row.append('Unavailable');
        btn(row,'Remove',()=>{draft.links.splice(i,1);drawLinks()});
        $('links').append(row);
      });
    }
    $('link').onclick=()=>{
      const target=$('target').value,type=$('relation').value;
      if(target&&!draft.links.some(x=>x.type===type&&x.target===target))draft.links.push({type,target});
      drawLinks();
    };
    function drawLayers(){
      $('layers').replaceChildren();
      draft.layers.forEach((layer,i)=>{
        const row=document.createElement('fieldset'),legend=document.createElement('legend');
        legend.textContent='Layer '+(i+1);row.append(legend);
        const source=document.createElement('select');
        options(source,data.filter(x=>!x.layers));
        if(!byId(layer.source))source.add(new Option('Unavailable · replace',layer.source));
        source.value=layer.source;source.onchange=()=>layer.source=source.value;
        row.append(source);
        const axes=document.createElement('div');axes.className='axes';
        for(const [key,name] of Object.entries({x:'Start X',y:'Start Y',endX:'End X',endY:'End Y',size:'Size'})){
          const label=document.createElement('label'),input=document.createElement('input');
          label.textContent=name;input.type='number';input.min=key==='size'?5:0;input.max=100;
          input.value=layer[key];input.oninput=()=>layer[key]=input.valueAsNumber;
          label.append(input);axes.append(label);
        }
        row.append(axes);
        for(const delta of [-1,1])btn(row,delta<0?'Back':'Forward',()=>{
          draft.layers.splice(i,1);draft.layers.splice(i+delta,0,layer);drawLayers()
        }).disabled=!draft.layers[i+delta];
        btn(row,'Remove',()=>{draft.layers.splice(i,1);drawLayers()});
        $('layers').append(row);
      });
      $('insert').disabled=draft.layers.length>=12;
    }
    $('insert').onclick=()=>{draft.layers.push(newLayer($('source').value));drawLayers()};
    $('create').onclick=()=>edit(null);
    $('variant').onclick=()=>edit(selected,true);
    $('commit').onclick=guard(async()=>{
      const id=epoch;
      const result=await call('saveAsset',{...draft,name:$('title').value,category:$('category').value,
        notes:$('notes').value,keywords:$('keywords').value.split(',').map(x=>x.trim()).filter(Boolean)});
      if(id!==epoch)return;
      reset();$('kind').value=$('search').value='';await load();
      if(byId(result.id)){select(byId(result.id));status('Saved · Add to prompt to review the shot.')}
    });
    function select(item){
      edit(item);
      selected=item;$('detail').hidden=false;$('label').textContent=item.name;
      $('tags').textContent=item.tags.join(' · ');$('aliases').replaceChildren();
      for(const label of item.aliases)btn($('aliases'),'Remove “'+label+'”',()=>map(label,item,'remove'));
      for(const b of $('tiles').children)b.classList.toggle('active',b.dataset.key===item.id);
    }
    function draw(){
      const term=$('search').value.trim().toLowerCase(),kind=$('kind').value;
      const rows=data.filter(x=>(!kind||x.category===kind)&&[x.name,x.group,x.category,x.notes,...x.tags,...x.aliases].join(' ').toLowerCase().includes(term));
      $('count').textContent=rows.length+' assets';$('tiles').replaceChildren();
      for(const x of rows){
        const b=btn($('tiles'),'',()=>select(x));b.classList.toggle('active',selected?.id===x.id);b.dataset.key=x.id;
        const art=document.createElement('span');art.className='art';
        if(x.image)art.style.backgroundImage='url("'+x.image+'")';
        if(x.crop){art.style.backgroundSize='400% 400%';art.style.backgroundPosition=x.crop.map(i=>i*100/3+'%').join(' ')}
        if(x.color)art.style.backgroundColor=x.color;
        if(x.pin||x.layers){
          art.style.backgroundSize='contain';
          const observer=new IntersectionObserver(entries=>{
            if(!entries[0].isIntersecting)return;
            observer.disconnect();
            call('thumbnail',{asset:x.id}).then(r=>{if(art.isConnected)art.style.backgroundImage='url("'+r.image+'")'}).catch(()=>{art.textContent='Unavailable'});
          });observer.observe(art)
        }
        const name=document.createElement('b'),kind=document.createElement('small');
        name.textContent=x.name;kind.textContent=x.category;b.append(art,name,kind);
      }
    }
    async function load(){
      const id=epoch;if(!$('project').value)return;
      const r=await call('catalog');if(id!==epoch)return;
      data=r.items;$('worker').textContent=r.worker;
      const kind=$('kind').value;
      $('kind').replaceChildren(new Option('All assets',''),...[...new Set(data.map(x=>x.category))].map(x=>new Option(x,x)));
      $('dictionary').replaceChildren();
      for(const item of data)for(const key of item.aliases){
        btn($('dictionary'),key+' → '+item.name,()=>select(item));
      }
      if(!$('dictionary').childElementCount)$('dictionary').textContent='Select an asset to map a phrase.';
      $('create').disabled=false;
      $('categories').replaceChildren(...[...new Set(data.map(x=>x.category))].map(x=>new Option(x,x)));
      $('kind').value=kind;draw();$('recent').replaceChildren();
      for(const entry of r.recent){
        const byKey=k=>data.find(x=>x.id===k)?.name||k;
        const label=entry.shots.map(x=>x.keys.map(byKey).join(' + ')).join(' → ');
        btn($('recent'),label+' · '+entry.frames+' frames',()=>{status(entry.worker+' · '+entry.sha256.slice(0,16));});
      }
    }
    async function map(phrase,item,action='map'){
      if(!confirm((action==='map'?'Map ':'Remove ')+'“'+phrase+'” · '+item.name+' in this project?'))return;
      const id=epoch;await call(action,{phrase,asset:item.id,confirmed:true});if(id!==epoch)return;
      reset();$('alias').value='';await load();const found=data.find(x=>x.id===item.id);if(found)select(found);if($('prompt').value.trim())await resolve()
    }
    async function resolve(){
      reset();const id=epoch,r=await call('plan',{prompt:$('prompt').value});if(id!==epoch)return;
      plan=r;
      for(const [i,x] of r.shots.entries()){
        const line=document.createElement('div');line.textContent=[i+1,x.keys.map(k=>data.find(y=>y.id===k)?.name||k).join(' + '),x.camera,x.grade,x.seconds+'s'].join(' · ');
        if(x.layers){
          const note=document.createElement('p');
          note.textContent=x.layers.map(layer=>byId(layer.source)?.name||'Unavailable').join(' → ')+' · back to front';
          line.append(note);
          btn(line,'Edit layers',()=>select(byId(x.keys[0])));
        }
        $('plan').append(line)
      }
      for(const q of r.questions){
        const line=document.createElement('div');line.className='ask';line.textContent='Shot '+q.shot+' · '+q.phrase+' '+q.reason;$('plan').append(line);
        for(const c of q.choices)btn(line,c.name,()=>map(q.phrase,c));
        if(q.phrase&&!q.choices.length)btn(line,'Choose from library',()=>{$('alias').value=q.phrase;$('search').focus();status('Select an asset, then choose Map keyword.')});
      }
      $('video').disabled=!!r.questions.length;$('still').disabled=!!r.questions.length||r.shots.length!==1;
      status(r.questions.length?'Resolve the highlighted choices before rendering.':'Ready · 1280 × 720 · 24 fps');
    }
    for(const key of ['still','video'])$(key).onclick=guard(async()=>{
      const id=epoch;status('Rendering…');
      const r=await call('render',{prompt:$('prompt').value,digest:plan.digest,still:key==='still'});if(id!==epoch)return;
      const media=document.createElement(key==='still'?'img':'video');media.controls=true;media.src=r.media;
      const a=document.createElement('a');a.download='Lightek-shot.'+(key==='still'?'png':'mp4');a.href=r.media;a.textContent='Save '+(key==='still'?'PNG':'MP4');
      $('preview').replaceChildren(media,a);status(r.receipt.frames+' frames · '+r.receipt.worker);await load()
    });
    $('prompt').oninput=reset;$('resolve').onclick=guard(resolve);
    $('kind').onchange=$('search').oninput=draw;
    $('save').onclick=guard(()=>map($('alias').value,selected));
    $('add').onclick=()=>{reset();$('prompt').value=($('prompt').value+' '+selected.tags[0]).trim()};
    $('project').onchange=guard(async()=>{reset();selected=null;data=[];$('dictionary').replaceChildren();$('edit').hidden=$('create').disabled=true;$('kind').value='';$('detail').hidden=true;$('prompt').value=$('alias').value=$('search').value='';$('recent').replaceChildren();draw();await load()});
    guard(async()=>{for(const x of await call('projects'))$('project').add(new Option(x.title,x.id));$('project').focus()})();
  };
}
