const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const button=(label,key,value='')=>'<button type="button" data-creative="'+key+'" value="'+escape(value)+'">'+escape(label)+'</button>';

const workflows=[
  ['animation','Film & Television','Movies · series · shorts','M4 8h16v12H4zm0 0V4h16v4M8 4l2 4m4-4 2 4m-6 3v6l5-3z'],
  ['character','Characters','Design · wardrobe · performance','M7 20v-2a5 5 0 0 1 5-5h0a5 5 0 0 1 5 5v2M12 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z'],
  ['environment','Worlds & Environments','Locations · sets · props','M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zm0 0c-4-4-4-14 0-18 4 4 4 14 0 18zM3 12h18'],
  ['musicVideo','Music Videos','Track · concept · visual cut','M8 18V5l12-2v13M8 18c0 3-6 4-6 1s6-4 6-1zm12-2c0 3-6 4-6 1s6-4 6-1z'],
  ['commercial','Commercials','Campaign · product · promo','M4 10h6l10-5v14l-10-5H4zm6 4 3 7h-3l-3-7'],
  ['documentary','Documentaries','Research · narration · chapters','M5 3h14v18H5zm3 4h8m-8 5h8m-8 5h6'],
  ['effects','Visual Effects','Motion · particles · composites','M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'],
  ['audio','Music & Audio','Songs · score · voice · sound','M2 12h3l2-6 3 13 3-17 3 17 2-7h4']
];

export function starterGallery({objective,packs,preview,creating,blank,lastObjective,lastPack}){
  if(creating||blank){
    const series=creating?.episodic===true;
    return '<div class="starter-create">'+button(objective?'Back to production packs':'Back to workflows','starter-back')+
      '<h2>'+escape(creating?.format??'Start from scratch')+'</h2><form data-starter-create>'+
      '<label>Project name<input name="title" maxlength="100" value="'+escape(creating?.title??'')+'" required></label>'+
      (series?'<label>Episode<input type="number" name="episode" min="1" max="999" value="1" required></label>':'')+
      '<button type="submit" class="accent">'+(blank?'Create blank project':'Create editable production')+'</button></form></div>';
  }
  if(!objective)return '<section class="starter-entry" aria-label="Creative workflows"><div class="starter-workflows">'+
    workflows.filter(([key])=>['animation','character','environment','effects','audio'].includes(key)).map(([key,title,description,path])=>'<button type="button" data-creative="starter-browse" value="'+key+
      '"'+(lastObjective===key?' data-last-workflow':'')+' aria-label="'+escape(title)+'"><span class="workflow-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+
      '"/></svg></span><span><strong>'+escape(title)+'</strong><small>'+escape(description)+'</small></span></button>').join('')+
    '</div><div class="creative-actions">'+button('Back to Projects','project-home')+button('Start from scratch','starter-blank')+'</div></section>';
  const vault=objective==='musicVideo'?'<div class="starter-create"><h3>Vault to Horizon</h3><p>Build an eight-section Gatekeeper music-video cut from a local stereo master.</p>'+button('Choose song and create video','vault-create')+'</div>':'';
  const label=workflows.find(([id])=>id===objective)?.[1];
  return '<section class="starter-gallery" aria-label="Production packs"><header><div><h2>'+escape(label)+'</h2><p>Production packs</p></div>'+
    button('Back to workflows','starter-objective')+'</header>'+
    (objective==='animation'?'<div class="film-start">'+button('Start from scratch','starter-blank')+'<span>Choose a format and set up your story, or use an example below.</span></div>':'')+
    (packs.length?'<ul class="starter-packs">'+packs.map((pack,index)=>'<li class="starter-card'+(preview===pack.key||lastPack===pack.key?' active':'')+'">'+
      (objective==='audio'?'<span class="starter-score-art" aria-hidden="true">♫</span>':
      '<canvas width="256" height="144" data-pack-poster="'+pack.key+'" aria-hidden="true"></canvas>')+
      '<div><p class="starter-format">'+escape(pack.format)+(index===0&&objective==='animation'?' · Recommended':'')+'</p><h3>'+
      escape(pack.title)+'</h3><p>'+escape(pack.summary)+'</p><p>'+escape(pack.range)+' · '+pack.duration+' s live preview'+
      (objective==='animation'?(pack.performed?' · Dialogue ready to record':' · Illustrated draft'):'')+'</p><p>'+
      (pack.contents?escape(pack.contents):'Opening · Story · Closing<br>Editable cast, set, cameras and score')+'</p>'+
      '<div class="creative-actions">'+button('Preview '+pack.title,'starter-preview',pack.key)+
      button('Use '+pack.title,'starter-use',pack.key)+'</div></div></li>').join('')+'</ul>':
      (objective==='character'?'<p>Create a character using reusable body, face, hair, clothing and shoe components, then pose it on the stage.</p>'+button('Create a character','starter-blank'):
      '<p>There’s no validated pack for this workflow yet. Choose another workflow or start with a blank project.</p>'))+
    vault+(objective==='animation'||objective==='character'&&!packs.length?'':button('Start from scratch','starter-blank'))+'</section>';
}
