(()=>{
 function pollState(){
  const votes=new Map(), seen=new Set(), requests=[];
  let labels=[],open=false;
  function read(c){
   if(!c.user||!c.id||typeof c.text!=='string')return;
   const key=JSON.stringify([c.source,c.id]);
   if(seen.has(key)||seen.size>=20000)return;
   seen.add(key);
   const vote=c.text.trim().match(/^!vote\s+([12])$/i);
   if(open&&vote)votes.set(JSON.stringify([c.source,c.user]),vote[1]);
   const request=c.text.trim().match(/^!request\s+(.+)/i);
   if(request&&requests.length<300)requests.push({source:c.source,text:request[1].slice(0,300)});
  }
  return {read,reset(){open=false;votes.clear();labels=[];},
   toggle(a,b){if(!open&&!labels.length)labels=[a,b];open=!open;},
   snapshot(){return {open,requests,choices:labels.map((label,i)=>({label,count:[...votes.values()].filter(v=>+v===i+1).length}))};}};
 }
 if(typeof module!=='undefined'){module.exports=pollState;return;}
 function boot(){
  const root=document.querySelector('[data-live-studio]');
  if(!root||root.dataset.businessReady)return;
  root.dataset.businessReady='1';
  const q=k=>root.querySelector('[data-'+k+']');
  let poll=pollState(),timer,session,credit=false;
  function draw(){
   const s=poll.snapshot();
   q('result').textContent=s.choices.map((x,i)=>(i+1)+'. '+x.label+' ('+x.count+')').join(' • ');
   q('poll').textContent=s.open?'Close poll':s.choices.length?'Resume poll':'Open poll';
   q('option-one').disabled=q('option-two').disabled=!!s.choices.length;
   q('requests').replaceChildren(...s.requests.map(r=>{
    const li=document.createElement('li');li.textContent=r.source+' · '+r.text;return li;
   }));
  }
  q('poll').onclick=()=>{
   const a=q('option-one').value.trim(),b=q('option-two').value.trim();
   if(!a||!b||a===b){q('result').textContent='Enter two different choices.';return;}
   poll.toggle(a,b);draw();
  };
  q('reset-poll').onclick=()=>{poll.reset();draw();};
  q('save-requests').onclick=()=>{
   const a=document.createElement('a');a.download='studio-requests.json';
   a.href=URL.createObjectURL(new Blob([JSON.stringify(poll.snapshot())],{type:'application/json'}));
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  q('sponsor-toggle').onclick=()=>{
   credit=!credit&&!!q('sponsor').value.trim();
   root.dataset.credit=credit?q('sponsor').value.trim():'';
   q('sponsor-toggle').textContent=credit?'Hide sponsor credit':'Show credit on program';
  };
  root.addEventListener('studio:comment',e=>{if(session){poll.read(e.detail);draw();}});
  q('copy-support').onclick=async()=>{
   try{await navigator.clipboard.writeText(q('support').href);}
   catch{window.prompt('Copy viewer link',q('support').href);}
  };
  function end(){
   clearInterval(timer);session=null;q('support').hidden=true;q('copy-support').disabled=true;
   q('receipts').textContent='';
  }
  root.addEventListener('studio:ended',end);
  root.addEventListener('lightek:broadcast-session',e=>{
   end();session=e.detail.id;
   if(poll.snapshot().requests.length||poll.snapshot().choices.some(x=>x.count)){poll=pollState();draw();}
   const post=e.detail.post,id=q('live-business').dataset.creator;
   if(!post||!id)return;
   const link=q('support');link.href='/lightek/index.html#/support/'+id+'/'+post;
   link.hidden=false;q('copy-support').disabled=false;
   async function receipts(){
    const token=session;
    try{
     const res=await fetch('/api/lightek/pwa/creators/'+id+'?post_id='+post,{headers:{Accept:'application/json'}});
     if(!res.ok)throw Error();
     const data=await res.json();
     if(token===session)q('receipts').textContent=(data.gifts||[]).map(g=>(g.supporter||'Viewer')+' • $'+(g.principal_cents/100).toFixed(2)).join(' · ')||'No confirmed gifts yet';
    }catch{if(token===session)q('receipts').textContent='Gift receipts unavailable for this post.';}
   }
   receipts();timer=setInterval(receipts,15000);
  });
  window.addEventListener('pagehide',end,{once:true});
  document.addEventListener('turbo:before-cache',()=>{end();delete root.dataset.businessReady;},{once:true});
 }
 document.addEventListener('turbo:load',boot);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
