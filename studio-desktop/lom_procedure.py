"""Lightek language v0.1 + LOM procedural evaluation.
Native, deterministic capabilities. No arbitrary Python/JS, network, or shell.
"""
from copy import deepcopy
from collections import OrderedDict
import json
import re
import threading
import uuid
from lom import canonical, digest, require, check_document
import lom_granny

VERSION=1
# selector -> (node type, receiver port, additional named ports)
MESSAGES={
 "project":("Project.Source",None,()),"object":("Object.Source",None,()),
 "inherit":("Object.Inherit","base",()),"prepare":("Scene.Prepare","story",("granny","boy")),
 "environment":("Environment.Set",None,()),"direct":("Performance.Direct","scene",("environment",)),
 "cover":("Camera.Coverage","scene",()),"output":("Production.Output","scene",()),"human":("Film.Human","project",()),"artistry":("Character.Artistry","project",()),"film":("Film.Bind","project",()),"perform":("Film.Perform","scene",()),"retarget":("Film.Retarget","scene",()),"contact":("Film.Contact","scene",()),"atmosphere":("Film.Atmosphere","scene",()),"location":("Film.Set","scene",())}
TYPES={t:(s,p,ps) for s,(t,p,ps) in MESSAGES.items()}
PORTS={
 "Project.Source":({}, "project"),"Object.Source":({}, None),
 "Object.Inherit":({"base":"object"},None),
 "Scene.Prepare":({"story":"project","granny":"Character.Instance","boy":"Character.Instance"},"scene"),
 "Environment.Set":({},"environment"),
 "Performance.Direct":({"scene":"scene","environment":"environment"},"scene"),
 "Camera.Coverage":({"scene":"scene"},"scene"),
 "Character.Artistry":({"project":"project"},"scene"),"Film.Human":({"project":"project"},"project"),"Film.Bind":({"project":"project"},"scene"),"Film.Perform":({"scene":"scene"},"scene"),"Film.Retarget":({"scene":"scene"},"scene"),"Film.Contact":({"scene":"scene"},"scene"),"Film.Atmosphere":({"scene":"scene"},"scene"),"Film.Set":({"scene":"scene"},"scene"),
 "Production.Output":({"scene":"scene"},"document")}
PARAMS={
 "Project.Source":({"project","commit"},set()),"Object.Source":({"project","commit","object","version","kind"},set()),
 "Object.Inherit":({"overrides"},{"id"}),"Scene.Prepare":({"segment"},set()),
 "Environment.Set":({"recipe","seed"},set()),"Performance.Direct":({"profile"},set()),
 "Camera.Coverage":({"profile","lensScale"},set()),"Production.Output":({"title"},set()),"Character.Artistry":({"object","name"},{"preset","source","edits"}),"Film.Human":({"object","name","age"},{"design"}),"Film.Bind":(set(),{"shot"}),"Film.Perform":({"object"},{"blend","expressions","cloth"}),"Film.Retarget":({"object","motion"},{"mapping"}),"Film.Contact":({"object","contact"},set()),"Film.Atmosphere":({"center","size","color","density"},{"anisotropy","field"}),"Film.Set":({"template"},{"replace","shot","object"})}
IDENT=re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}")
READ={"planProduction","previewProgram","previewGraph","readGraph","previewRebase"}
WRITE={"applyProgram","applyGraph","applyRebase"}

class Parser:
    def __init__(self,source):
        require(type(source) is str and len(source)<=64000,"Lightek source must be under 64,000 characters.")
        self.s=source;self.i=0
    def ws(self):
        while True:
            m=re.match(r"\s+|//[^\n]*",self.s[self.i:])
            if not m:return
            self.i+=len(m[0])
    def token(self,word):
        self.ws();require(self.s.startswith(word,self.i),"Expected "+word+" at offset "+str(self.i))
        self.i+=len(word)
    def ident(self):
        self.ws();m=IDENT.match(self.s,self.i);require(m is not None,"Expected Lightek identifier at offset "+str(self.i))
        self.i=m.end();return m[0]
    def keyword(self,word):require(self.ident()==word,"Expected "+word)
    def value(self):
        self.ws()
        try:v,end=json.JSONDecoder().raw_decode(self.s,self.i)
        except (ValueError,RecursionError):raise ValueError("Message parameters must be a JSON object.") from None
        self.i=end;require(type(v) is dict,"Message parameters must be a JSON object.");return v
    def parse(self):
        self.keyword("workflow");name=self.ident();self.token("{");nodes=[];seen=set()
        while True:
            kw=self.ident()
            if kw=="return":
                output=self.ident();self.token(";");self.token("}");self.ws()
                require(self.i==len(self.s),"Unexpected source after workflow.")
                return validate({"version":VERSION,"name":name,"nodes":nodes,"output":output})[0]
            require(kw=="let","Use let declarations and a return value.")
            ident=self.ident();require(ident!="LOM" and ident not in seen,"Duplicate or reserved binding.")
            self.token("=");self.token("[");receiver=self.ident();selector=self.ident();self.token(":")
            require(selector in MESSAGES,"Unknown native LOM message: "+selector)
            kind,port,extras=MESSAGES[selector];params=self.value()
            require(receiver=="LOM" if port is None else receiver in seen,"Message receiver is not available.")
            inputs={port:receiver} if port else {}
            for label in extras:
                self.keyword(label);self.token(":");source=self.ident();require(source in seen,"Message input is not available.");inputs[label]=source
            self.token("]");self.token(";");seen.add(ident)
            nodes.append({"id":ident,"type":kind,"params":params,"inputs":inputs})
            require(len(nodes)<=64,"Workflow is limited to 64 nodes.")

def validate(graph):
    require(type(graph) is dict and set(graph)=={"version","name","nodes","output"} and type(graph.get("version")) is int and graph.get("version")==VERSION and
        type(graph.get("name")) is str and IDENT.fullmatch(graph["name"]) and
        type(graph.get("nodes")) is list and 1<=len(graph["nodes"])<=64,"Invalid Lightek composition.")
    require(len(canonical(graph))<=64000,"Composition exceeds 64,000 characters.")
    nodes={}
    for n in graph["nodes"]:
        require(type(n) is dict and set(n)=={"id","type","params","inputs"} and type(n["id"]) is str and IDENT.fullmatch(n["id"]) and n["id"]!="LOM" and n["id"] not in nodes and n["type"] in PORTS,
                "Invalid, duplicate or unsupported procedural node.")
        required,optional=PARAMS[n["type"]];p=n["params"]
        require(type(p) is dict and required<=p.keys()<=required|optional,"Wrong parameters for "+n["type"])
        require(type(n["inputs"]) is dict and n["inputs"].keys()==PORTS[n["type"]][0].keys() and all(type(x) is str for x in n["inputs"].values()),"Wrong input ports for "+n["type"])
        nodes[n["id"]]=n
    require(type(graph.get("output")) is str and graph["output"] in nodes,"Choose a composition output.")
    ordered=[];visiting=set();outputs={}
    def visit(k):
        require(k in nodes,"Missing dependency: "+k)
        require(k not in visiting,"Procedural cycle at "+k)
        if k in outputs:return outputs[k]
        visiting.add(k);n=nodes[k];kind=n["type"];expected,out=PORTS[kind]
        # Dict key order changes when LOM stores/materializes JSON. Traverse
        # the declared signature, not arbitrary input serialization order.
        for port,want in expected.items():
            src=n["inputs"][port];actual=visit(src)
            require(actual==want or (kind=="Character.Artistry" and want=="project" and actual=="scene") or (want=="object" and actual not in {"project","scene","environment","document"}),"Incompatible port "+k+"."+port+": "+str(actual))
        if kind=="Object.Source":
            out=n["params"]["kind"];require(type(out) is str and re.fullmatch(r"[A-Za-z]+(?:\.[A-Za-z]+)+",out),"Specify a typed LOM object.")
        if kind=="Object.Inherit":out=outputs[n["inputs"]["base"]]
        visiting.remove(k);outputs[k]=out;ordered.append(n);return out
    require(visit(graph["output"])=="document","Production output must be a document.")
    require(len(ordered)==len(nodes),"Every node must contribute to the production output.")
    return {"version":VERSION,"name":graph["name"],"nodes":ordered,"output":graph["output"]},outputs

def source_code(graph):
    graph,_=validate(graph);rows=["workflow "+graph["name"]+" {"]
    for n in graph["nodes"]:
        s,p,extras=TYPES[n["type"]];receiver=n["inputs"][p] if p else "LOM"
        rows.append("  let "+n["id"]+" = ["+receiver+" "+s+": "+canonical(n["params"])+
                    "".join(" "+x+": "+n["inputs"][x] for x in extras)+"];")
    return "\n".join(rows+["  return "+graph["output"]+";","}"])

def pinned(engine,db,p,object=False):
    row=engine.project(db,p["project"])
    require(db.execute("SELECT 1 FROM commits WHERE id=? AND project=?",(p["commit"],row["id"])).fetchone() is not None,"Source commit is not in the selected project.")
    if object:
        rec=db.execute("SELECT o.type,m.version FROM members m JOIN objects o ON o.id=m.object_id WHERE m.commit_id=? AND m.object_id=?",(p["commit"],p["object"])).fetchone()
        require(rec is not None and rec["type"]==p["kind"] and rec["version"]==p["version"],"Source object type or pinned version does not match.")
    return engine.materialize(db,row,p["commit"],p.get("object") if object else None)

def compatible(a,b):
    return type(a) is type(b) or (type(a) in (float,int) and type(b) in (float,int))

def overrides(base,patch,root=True):
    require(type(patch) is dict and type(base) is dict,"Inheritance overrides must be object fields.")
    result=deepcopy(base)
    for k,v in patch.items():
        require(k in base and k not in {"__proto__","constructor","prototype","lomInheritance"} and not(root and k in {"id","uuid","format","version","kind"}),"Cannot override schema or missing field: "+k)
        require(compatible(base[k],v),"Override changes field type: "+k)
        result[k]=overrides(base[k],v,False) if type(v) is dict else deepcopy(v)
    return result

# Versioned object lineage travels with portable documents and survives undo.
def inherit(base,params,pin,layers=()):
    result=overrides(base,params["overrides"])
    if "id" in params:
        require("id" in base and type(params["id"]) is str and 0<len(params["id"])<=100,"Invalid derived identity.")
        result["id"]=params["id"]
    result["lomInheritance"]={"version":1,"source":deepcopy(pin),"overrides":deepcopy(params["overrides"]),"layers":[*deepcopy(list(layers)),deepcopy(params["overrides"])]}
    return result

def conflicts(old,new,patch,path=()):
    out=[]
    for k,value in patch.items():
        p=path+(k,)
        if k not in old or k not in new:out.append(".".join(p));continue
        if isinstance(value,dict) and isinstance(old[k],dict) and isinstance(new[k],dict):out+=conflicts(old[k],new[k],value,p)
        elif old[k]!=new[k] and new[k]!=value:out.append(".".join(p))
    return out

# Bounded immutable memoization: keyed by database identity, evaluator version,
# exact source pins and upstream fingerprints. No mutable objects escape cache.
_CACHE=OrderedDict();_LOCK=threading.Lock();_BYTES=0
def cache_get(k):
    with _LOCK:
        if k in _CACHE:
            _CACHE.move_to_end(k);return deepcopy(_CACHE[k][0])
def cache_put(k,value):
    global _BYTES
    size=len(canonical(value).encode("utf-8"))
    if size>16_000_000:return
    with _LOCK:
        if k in _CACHE:_BYTES-=_CACHE.pop(k)[1]
        _CACHE[k]=(deepcopy(value),size);_BYTES+=size
        while _BYTES>48_000_000 or len(_CACHE)>64:
            _,(_,s)=_CACHE.popitem(last=False);_BYTES-=s

def evaluate(engine,db,graph):
    graph,kinds=validate(graph);values={};pins={};layers={};fingerprints={};trace=[]
    for n in graph["nodes"]:
        k=n["id"];kind=n["type"];p=n["params"];inputs=n["inputs"]
        fingerprint=digest([VERSION,kind,p,{slot:fingerprints[src] for slot,src in inputs.items()}]);fingerprints[k]=fingerprint
        # Always revalidate source membership, including on a cache hit.
        if kind in ("Project.Source","Object.Source"):
            value=pinned(engine,db,p,kind=="Object.Source")
            hit=False
        else:
            cachekey=(str(engine.path.resolve()),fingerprint)
            value=cache_get(cachekey);hit=value is not None
            if not hit:
                i={slot:values[src] for slot,src in inputs.items()}
                if kind=="Object.Inherit":
                    value=inherit(i["base"],p,pins[inputs["base"]],layers.get(inputs["base"],[]))
                elif kind=="Scene.Prepare":
                    require(type(p["segment"]) is int,"Scene index must be an integer.")
                    value=lom_granny.prepare(i["story"],i["granny"],i["boy"],p["segment"])
                elif kind=="Environment.Set":
                    require(p["recipe"]=="castara" and type(p["seed"]) is int and 0<=p["seed"]<=99999,"Choose the supported Castara environment and an integer seed.")
                    value={"showChair":False,"weather":{"kind":"clear","intensity":0,"wind":0},"procedural":{"recipe":p["recipe"],"seed":p["seed"]}}
                elif kind=="Performance.Direct":
                    require(p["profile"]=="granny-opening","Unknown authored direction profile.")
                    value=lom_granny.direct(i["scene"],i["environment"])
                elif kind=="Camera.Coverage":
                    require(p["profile"]=="granny-opening" and type(p["lensScale"]) in (int,float) and .5<=p["lensScale"]<=3,"Invalid coverage profile or lens scale.")
                    value=lom_granny.coverage(i["scene"],p["lensScale"])
                elif kind=="Character.Artistry":
                    from artistry.service import apply as apply_artistry
                    value=apply_artistry(i["project"],p)
                elif kind=="Film.Human":
                    import film_binding
                    value=film_binding.human(i["project"],p)
                elif kind=="Film.Bind":
                    import film_binding
                    value=film_binding.bind_stage(i["project"],p.get("shot"))
                elif kind=="Film.Retarget":
                    import film_binding
                    value=film_binding.retarget(i["scene"],p)
                elif kind=="Film.Perform":
                    import film_binding
                    value=film_binding.performance(i["scene"],p)
                elif kind=="Film.Contact":
                    import film_binding
                    value=film_binding.contact(i["scene"],p)
                elif kind=="Film.Set":
                    from film.set_library import apply
                    value=apply(i["scene"],p)
                elif kind=="Film.Atmosphere":
                    import film_binding
                    value=deepcopy(i["scene"]);value["filmScene"]["filmAtmosphere"]=dict(p,id="atmosphere")
                    film_binding.validate(value)
                elif kind=="Production.Output":
                    require(type(p["title"]) is str and 0<len(p["title"])<=100,"Enter a production title.")
                    value=deepcopy(i["scene"]);value["title"]=p["title"]
                cache_put(cachekey,value)
        if kind=="Object.Source":pins[k]=deepcopy(p)
        if kind=="Object.Inherit":
            pins[k]=pins[inputs["base"]];layers[k]=[*layers.get(inputs["base"],[]),p["overrides"]]
        values[k]=value;trace.append({"id":k,"type":kind,"output":kinds[k],"fingerprint":fingerprint,"cacheHit":hit})
    doc=json.loads(canonical(values[graph["output"]]))
    check_document(doc)
    return doc,graph,trace

def plan(engine,db,row,castrow):
    story=engine.materialize(db,row);require(story.get("productionPack"),"Open a production pack with its screenplay.")
    sources=engine.query(db,castrow,{"type":"Character.Instance","limit":500})["objects"]
    roles={}
    for name in ("Granny","Boy"):
        candidates=[s for s in sources if s["name"].casefold()==name.casefold()]
        require(len(candidates)==1,"Choose a cast project containing exactly one rigged "+name+".")
        s=candidates[0];roles[name.lower()]={"project":castrow["id"],"commit":castrow["head"],"object":s["id"],"version":s["version"],"kind":s["type"]}
    nodes=[]
    def node(id,type,params,**inputs):nodes.append(dict(id=id,type=type,params=params,inputs=inputs))
    node("story","Project.Source",{"project":row["id"],"commit":row["head"]})
    for name,pin in roles.items():
        node(name+"Source","Object.Source",pin)
        ident=str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:"+row["id"]+":"+name))
        node(name,"Object.Inherit",{"id":ident,"overrides":{"name":name.title()}},base=name+"Source")
    node("stage","Scene.Prepare",{"segment":0},story="story",granny="granny",boy="boy")
    node("yard","Environment.Set",{"recipe":"castara","seed":26})
    node("acting","Performance.Direct",{"profile":"granny-opening"},scene="stage",environment="yard")
    node("coverage","Camera.Coverage",{"profile":"granny-opening","lensScale":1},scene="acting")
    node("master","Production.Output",{"title":"Granny’s Story · Nevaeh Scene 01"},scene="coverage")
    return dict(version=VERSION,name="GrannyOpening",nodes=nodes,output="master")

_MISSING=object()
def merge(old,current,new,path=()):
    # Preserve non-overlapping authored edits; never silently overwrite conflicts.
    if current==old:return deepcopy(new) if new is not _MISSING else _MISSING
    if new==old or current==new:return deepcopy(current) if current is not _MISSING else _MISSING
    if all(type(x) is dict for x in (old,current,new)):
        result={}
        for k in sorted(old.keys()|current.keys()|new.keys()):
            v=merge(old.get(k,_MISSING),current.get(k,_MISSING),new.get(k,_MISSING),path+(k,))
            if v is not _MISSING:result[k]=v
        return result
    if all(type(x) is list for x in (old,current,new)) and len(old)==len(current)==len(new):
        def identities(a):return [x.get("id",x.get("name")) if type(x) is dict else None for x in a]
        if identities(old)==identities(current)==identities(new):
            return [merge(a,b,c,path+(str(i),)) for i,(a,b,c) in enumerate(zip(old,current,new))]
    raise ValueError("Procedural edit conflicts with manual edit at "+ ".".join(path)+". Resolve the competing edit first.")

def rebase(engine,db,graph,node_id,source_commit):
    graph=deepcopy(graph);n=next((x for x in graph["nodes"] if x["id"]==node_id),None)
    require(n and n["type"]=="Object.Source","Choose a pinned object source.")
    p=n["params"];old=pinned(engine,db,p,True)
    rec=db.execute("SELECT m.version FROM members m JOIN commits c ON c.id=m.commit_id WHERE c.project=? AND m.commit_id=? AND m.object_id=?",(p["project"],source_commit,p["object"])).fetchone()
    require(rec is not None,"The object does not exist in that source revision.")
    newpin={**p,"commit":source_commit,"version":rec["version"]};new=pinned(engine,db,newpin,True)
    affected={node_id:(old,new)}
    for x in validate(graph)[0]["nodes"]:
        if x["type"]=="Object.Inherit" and x["inputs"]["base"] in affected:
            prior,next_value=affected[x["inputs"]["base"]]
            changes=x["params"]["overrides"]
            clashes=conflicts(prior,next_value,changes)
            require(not clashes,"Inheritance rebase conflict: "+", ".join(clashes))
            affected[x["id"]]=(overrides(prior,changes),overrides(next_value,changes))
    n["params"]=newpin;return graph

def action(engine,request):
    op=request["action"];write=op in WRITE
    with engine.connect(write) as db:
        row=engine.project(db,request.get("project"))
        require(row["kind"]=="Studio.Project","Open a Studio production project.")
        current=engine.materialize(db,row)
        if op=="readGraph":
            require(current.get("lomComposition"),"This scene does not have a procedural composition yet.")
            return {"project":engine.info(row),**current["lomComposition"]}
        engine.expected(row,request.get("revision"))
        mode=request.get("mode","update")
        if op=="planProduction":
            castrow=engine.project(db,request.get("castProject",row["id"]))
            graph=plan(engine,db,row,castrow);mode="new"
        elif op.endswith("Rebase"):
            require(current.get("lomComposition"),"Open a procedural production.")
            graph=rebase(engine,db,current["lomComposition"]["graph"],request.get("node"),request.get("sourceCommit"))
            mode="update"
        else:
            graph=Parser(request.get("program")).parse() if op.endswith("Program") else request.get("graph")
        require(mode in ("new","update"),"Choose a new production or an existing procedural revision.")
        doc,graph,trace=evaluate(engine,db,graph)
        if mode=="update":
            require(current.get("lomComposition"),"Create a procedural production first.")
            old,_,_=evaluate(engine,db,current["lomComposition"]["graph"])
            edited={k:v for k,v in current.items() if k!="lomComposition"}
            doc=merge(old,edited,doc)
        stable_trace=[{k:v for k,v in item.items() if k!="cacheHit"} for item in trace]
        doc["lomComposition"]={"version":VERSION,"graph":graph,"program":source_code(graph),"trace":stable_trace}
        check_document(doc)
        receipt=digest([row["id"],row["head"],mode,doc])
        result={"project":engine.info(row),"document":doc,"graph":graph,"program":doc["lomComposition"]["program"],"trace":trace,"receipt":receipt,"mode":mode}
        if write:
            require(request.get("receipt")==receipt,"Preview the exact evaluated production before applying.")
            target=engine.create(db,doc,"Nevaeh: evaluate Lightek workflow",row) if mode=="new" else engine.save(db,row,doc,"Evaluate Lightek composition")
            result["project"]=engine.info(target)
        return result
