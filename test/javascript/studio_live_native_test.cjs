const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../../public/lightek/live');
const poll=require(path.join(dir,'desk.js'))();
poll.toggle('Voice','Rendering');
const chat=(id,text,user='viewer')=>poll.read({source:'lightek',user,id,text});
chat(1,'!vote 1');chat(2,'!vote 2');chat(1,'!vote 1');chat(3,'!vote 2','second');
chat(4,'!request Preview on a second display');chat(4,'!request Preview on a second display');
poll.toggle();chat(5,'!vote 1');
assert.deepEqual(poll.snapshot().choices.map(x=>x.count),[0,2]);
assert.equal(poll.snapshot().requests.length,1);
poll.reset();poll.toggle('A','B');chat(1,'!vote 1');assert.equal(poll.snapshot().choices[0].count,0);
let socket,body;
const events=[],sent=[],window={};
const root={dataset:{createUrl:'/dashboard/live/sessions'},querySelector:()=>({value:'everyone'}),dispatchEvent:e=>events.push(e)};
class WebSocket {
 constructor(url){assert.equal(url,'wss://local.test/cable');socket=this;this.readyState=1;}
 send(packet){sent.push(JSON.parse(packet));}
 close(){this.readyState=3;}
 receive(p){this.onmessage({data:JSON.stringify(p)});}
}
vm.runInNewContext(fs.readFileSync(path.join(dir,'native.js'),'utf8'),{
 document:{querySelector:()=>root},window,location:{host:'local.test'},setTimeout,clearTimeout,WebSocket,
 CustomEvent:class{constructor(type,opts){this.type=type;this.detail=opts?.detail;}},
 fetch:async(url,options)=>{body=JSON.parse(options.body);return {ok:true,json:async()=>({id:11,post_id:22,ticket:'test',cable_path:'/cable'})};}
});
(async()=>{
 const r=window.studioRelay;
 assert.equal(r.ticketVersion,1);
 const start=r.start('lightek','demo',true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(body.supporters_only,true);
 assert.ok(!('stream_key' in body));
 socket.receive({type:'welcome'});socket.receive({type:'confirm_subscription'});
 assert.equal(JSON.parse(sent[1].data).capture_container,'mp4');
 socket.receive({message:{event:'ready'}});assert.equal(await start,true);
 assert.equal(events[0].detail.post,22);
 const first=r.chunk('YQ==');assert.equal(r.chunk('Yg=='),false);
 socket.receive({message:{event:'ack',sequence:0}});assert.equal(await first,true);
 const second=r.chunk('Yg==');socket.receive({message:{event:'ack',sequence:4}});
 assert.equal(await second,false);assert.equal(socket.readyState,3);
 const paid=r.start("lightek","Ticketed",false,2499);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(body.ticket_cents,2499);assert.equal(body.supporters_only,false);
 socket.receive({type:"reject_subscription"});assert.equal(await paid,false);
 console.log('Poll, requests, relay handshake, backpressure and acknowledgement mismatch passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
