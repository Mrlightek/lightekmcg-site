import assert from 'node:assert/strict';
import {requestStudio} from '../web/local-api.mjs';
const caps={token:'fixture',liiTimeoutSeconds:3600};
const run=(body,status,type)=>requestStudio('lii/generate','{}',caps,async(_url,options)=>{
 assert(options.signal instanceof AbortSignal);
 return new Response(body,{status,headers:{'Content-Type':type}});
});
await assert.rejects(run('<html>gateway error</html>',504,'text/html'),e=>e.message.includes('timed out')&&e.detail.includes('HTTP 504'));
await assert.rejects(run('<html>wrong route</html>',200,'text/html'),e=>e.message.includes('non-JSON')&&e.detail.includes('HTTP 200'));
await assert.rejects(run('{',200,'application/json'),e=>e.message.includes('invalid JSON'));
await assert.rejects(run('{"error":"Generation gated","code":"UNVERIFIED_ON_MAC"}',409,'application/json'),e=>e.message==='Generation gated'&&e.detail.includes('UNVERIFIED_ON_MAC'));
const res=await run('{"receipt":{"fixture":true}}',200,'application/json');assert.deepEqual(await res.json(),{receipt:{fixture:true}});
await assert.rejects(requestStudio('lii/generate','{}',caps,async()=>{throw new TypeError('Load failed')}),e=>e.message.includes('connection was interrupted')&&e.detail.includes('/api/lii/generate'));
const binary=await requestStudio('voice','{}',caps,async()=>new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'audio/wav'}}));assert.equal((await binary.arrayBuffer()).byteLength,3);
console.log('PASS 7 API response cases: HTML 504, HTML 200, invalid JSON, gated JSON, valid JSON, transport failure, binary compatibility');
