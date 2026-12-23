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
      @media(max-width:790px){section{display:block}article{height:42vh}aside{overflow:visible}}
    </style>
    <main role="dialog" aria-label="Production assets"><header><h1>Production assets</h1><small id="worker"></small><select id="project" aria-label="Project"><option value="">Select a project</option></select><button id="close">Close</button></header>
    <section><article><div class="bar"><input id="search" type="search" placeholder="Search names or keywords" aria-label="Search assets"><select id="kind" aria-label="Category"></select><small id="count"></small></div><div id="tiles"></div></article>
    <aside><h2>Direct a shot with Nevaeh</h2>
    <textarea id="prompt" rows="3" placeholder="Nia and Carter push in for 2 seconds, then warm red armchair"></textarea>
    <p>Use “then” to cut. Try warm, cool, monochrome, push in or pull back. Each shot lasts 1–6 seconds.</p>
    <div class="bar"><button class="primary" id="resolve">Review shots</button><button id="still" disabled>Still</button><button id="video" disabled>MP4</button></div>
    <output id="status" aria-live="polite"></output><div id="preview"></div><div id="plan"></div>
    <div id="detail" hidden><h2 id="label"></h2><p id="tags"></p><div class="bar"><button id="add">Add to prompt</button><input id="alias" placeholder="Project keyword" aria-label="Project keyword"><button id="save">Map keyword</button></div><div id="aliases"></div></div>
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
    function select(item){
      selected=item;$('detail').hidden=false;$('label').textContent=item.name;
      $('tags').textContent=item.tags.join(' · ');$('aliases').replaceChildren();
      for(const label of item.aliases)btn($('aliases'),'Remove “'+label+'”',()=>map(label,item,'remove'));
      for(const b of $('tiles').children)b.classList.toggle('active',b.dataset.key===item.id);
    }
    function draw(){
      const term=$('search').value.trim().toLowerCase(),kind=$('kind').value;
      const rows=data.filter(x=>(!kind||x.kind===kind)&&[x.name,x.group,...x.tags,...x.aliases].join(' ').toLowerCase().includes(term));
      $('count').textContent=rows.length+' assets';$('tiles').replaceChildren();
      for(const x of rows){
        const b=btn($('tiles'),'',()=>select(x));b.dataset.key=x.id;
        const art=document.createElement('span');art.className='art';
        if(x.image)art.style.backgroundImage='url("'+x.image+'")';
        if(x.crop){art.style.backgroundSize='400% 400%';art.style.backgroundPosition=x.crop.map(i=>i*100/3+'%').join(' ')}
        if(x.color)art.style.backgroundColor=x.color;
        if(x.pin){
          art.style.backgroundSize='contain';
          const observer=new IntersectionObserver(entries=>{
            if(!entries[0].isIntersecting)return;
            observer.disconnect();
            call('thumbnail',{asset:x.id}).then(r=>{if(art.isConnected)art.style.backgroundImage='url("'+r.image+'")'}).catch(()=>{art.textContent='Unavailable'});
          });observer.observe(art)
        }
        const name=document.createElement('b'),kind=document.createElement('small');
        name.textContent=x.name;kind.textContent=x.group||x.kind;b.append(art,name,kind);
      }
    }
    async function load(){
      const id=epoch;if(!$('project').value)return;
      const r=await call('catalog');if(id!==epoch)return;
      data=r.items;$('worker').textContent=r.worker;
      const kind=$('kind').value;
      $('kind').replaceChildren(new Option('All assets',''),...[...new Set(data.map(x=>x.kind))].map(x=>new Option(x,x)));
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
        const line=document.createElement('div');line.textContent=[i+1,x.keys.map(k=>data.find(y=>y.id===k)?.name||k).join(' + '),x.camera,x.grade,x.seconds+'s'].join(' · ');$('plan').append(line)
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
    $('project').onchange=guard(async()=>{reset();selected=null;data=[];$('detail').hidden=true;$('prompt').value=$('alias').value=$('search').value='';$('recent').replaceChildren();draw();await load()});
    guard(async()=>{for(const x of await call('projects'))$('project').add(new Option(x.title,x.id));$('project').focus()})();
  };
}
