// The signed-in Rails page owns the Action Cable ticket. The app feeds only
// fragmented MP4. Each call resolves after the server acknowledges that chunk.
(()=>{
 const root=document.querySelector('[data-live-studio]');
 if(!root||!root.querySelector('[data-paid]'))return;
 let epoch=0,socket,identifier,seq=0,pending,opening,active=false;
 const field=name=>root.querySelector('[data-'+name+']');
 function send(action,values={}){
  socket.send(JSON.stringify({command:'message',identifier,data:JSON.stringify({action,...values})}));
 }
 function finish(){
  epoch++;active=false;
  if(socket){socket.onclose=socket.onmessage=null;socket.close();socket=null;}
  if(pending)pending(false);
  if(opening)opening(false);
  root.dispatchEvent(new CustomEvent('studio:ended'));
  root.dispatchEvent(new CustomEvent('studio:native-stop'));
  field('status').textContent='Native capture ended. Check recent sessions.';
 }
 function wait(set,ms){
  return new Promise(resolve=>{
   const timer=setTimeout(()=>finish(),ms);
   set(ok=>{clearTimeout(timer);set(null);resolve(ok);});
  });
 }
 window.studioRelay={
  ticketVersion:1,
  async start(destination,title,paid,ticket=null){
   if(active||socket||!['test','lightek','restream','simulcast','tiktok'].includes(destination))return false;
   const token=++epoch;
   active=true;field('start').disabled=true;
   field('status').textContent='Connecting native Studio…';
   try{
    const result=await fetch(root.dataset.createUrl,{method:'POST',credentials:'same-origin',
     headers:{'Content-Type':'application/json',Accept:'application/json','X-CSRF-Token':document.querySelector('meta[name=csrf-token]').content},
     body:JSON.stringify({destination,title,supporters_only:paid,ticket_cents:ticket,community_slug:field('community').value,audience:field('audience').value})});
    if(!active||token!==epoch)return false;
    const s=await result.json();
    if(!active||token!==epoch)return false;
    if(!result.ok||s.cable_path!=='/cable')throw Error();
    seq=0;identifier=JSON.stringify({channel:'StudioBroadcastChannel',ticket:s.ticket});
    socket=new WebSocket('wss://'+location.host+'/cable',['actioncable-v1-json']);
    socket.onclose=finish;
    socket.onmessage=e=>{
     try{
      const p=JSON.parse(e.data);
      if(p.type==='welcome')socket.send(JSON.stringify({command:'subscribe',identifier}));
      if(p.type==='confirm_subscription')send('start',{capture_container:'mp4'});
      if(['disconnect','reject_subscription'].includes(p.type))return finish();
      const m=p.message||{};
      if(m.event==='ready'){
       root.dispatchEvent(new CustomEvent('lightek:broadcast-session',{detail:{id:s.id,post:s.post_id}}));
       opening(true);
      }
      if(m.event==='sending')field('status').textContent='Server encoding • '+destination;
      if(m.event==='ack'){
       if(!pending||m.sequence!==seq)return finish();
       seq++;pending(true);
      }
      if(m.event==='failed'||m.event==='ended')finish();
     }catch{finish();}
    };
    return wait(f=>opening=f,20000);
   }catch{if(token===epoch)finish();return false;}
  },
  chunk(bytes){
   if(!active||pending||!socket||socket.readyState!==1)return false;
   try{send('chunk',{sequence:seq,live_chunk:bytes});return wait(f=>pending=f,10000);}
   catch{finish();return false;}
  },
  stop(){try{if(socket?.readyState===1)send('stop');}finally{finish();}}
 };
})();
