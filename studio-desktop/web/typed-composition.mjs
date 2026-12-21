// Domain-neutral, local-only typed DAG. Adapters supply node schemas and pure evaluators.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const key=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(s);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export const cloneComposition=doc=>JSON.parse(JSON.stringify(doc));
export function validateComposition(doc,types,{complete=false,outputId}={}){
  if(!object(doc)||doc.version!==1||!Array.isArray(doc.nodes)||!doc.nodes.length||doc.nodes.length>64||
    !Array.isArray(doc.edges)||doc.edges.length>128)throw Error('Invalid composition document.');
  const nodes=new Map();
  for(const n of doc.nodes){
    if(!object(n)||!key(n.id)||nodes.has(n.id)||!own(types,n.type)||!object(n.params)||!Array.isArray(n.position)||
       n.position.length!==2||n.position.some(v=>!Number.isFinite(v)||v<0||v>4096))throw Error('Invalid composition node.');
    types[n.type].validate?.(n.params);nodes.set(n.id,n);
  }
  const sources=new Map();
  for(const edge of doc.edges){
    if(!object(edge)||!object(edge.from)||!object(edge.to)||!nodes.has(edge.from.node)||!nodes.has(edge.to.node))
      throw Error('Connection references a missing node.');
    const from=types[nodes.get(edge.from.node).type].outputs??{},to=types[nodes.get(edge.to.node).type].inputs??{};
    if(!own(from,edge.from.port)||!own(to,edge.to.port)||from[edge.from.port]!==to[edge.to.port])
      throw Error('Incompatible connection: connect matching port types.');
    const dest=edge.to.node+':'+edge.to.port;
    if(sources.has(dest))throw Error('An input can only have one source.');
    sources.set(dest,edge);
  }
  const visiting=new Set(),done=new Set();
  function visit(id){
    if(visiting.has(id))throw Error('Composition graph cannot contain a cycle.');
    if(done.has(id))return;
    visiting.add(id);
    for(const edge of doc.edges.filter(e=>e.to.node===id))visit(edge.from.node);
    visiting.delete(id);done.add(id);
  }
  for(const id of nodes.keys())visit(id);
  if(complete){
    if(!nodes.has(outputId))throw Error('The composition output is missing.');
    const check=new Set();
    function requireInputs(id){
      if(check.has(id))return;check.add(id);
      for(const port of Object.keys(types[nodes.get(id).type].inputs??{})){
        const edge=sources.get(id+':'+port);
        if(!edge)throw Error('Connect the '+port+' input on '+id+'.');
        requireInputs(edge.from.node);
      }
    }
    requireInputs(outputId);
  }
  return doc;
}
export function connectComposition(doc,types,from,to){
  const next=cloneComposition(doc);
  next.edges=next.edges.filter(e=>e.to.node!==to.node||e.to.port!==to.port);
  if(from)next.edges.push({from:{...from},to:{...to}});
  return validateComposition(next,types);
}
export function evaluateComposition(doc,types,outputId){
  validateComposition(doc,types,{complete:true,outputId});
  const nodes=new Map(doc.nodes.map(n=>[n.id,n])),cache=new Map();
  function evalNode(id){
    if(cache.has(id))return cache.get(id);
    const n=nodes.get(id),type=types[n.type];
    const inputs=Object.fromEntries(doc.edges.filter(e=>e.to.node===id).map(e=>[e.to.port,evalNode(e.from.node)[e.from.port]]));
    const result=type.evaluate(n.params,inputs);
    cache.set(id,result);return result;
  }
  return evalNode(outputId);
}
