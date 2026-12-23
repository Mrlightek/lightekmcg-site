"""Kaiso (Lightek language) v0.3 + LOM procedural evaluation.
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
import lom_lpi as lpi
import lom_lci as lci
import lci_service
import lom_multimedia as multimedia
import lom_members as members
import lom_realism as realism
import lom_styles as styles

VERSION=1
# selector -> (node type, receiver port, additional named ports)
MESSAGES={
 "link":("Scene.Link","project",()),
 "unlink":("Scene.Unlink","project",()),
 "stageEdit":("Scene.EditObject","project",()),
 "lookAndCast":("Production.LookAndCast","project",()),
 "productionBrief":("Production.Brief","project",()),
 "veranda":("Nevaeh.Veranda","project",()),
 "style":("Character.Style","project",()),
 "project":("Project.Source",None,()),"object":("Object.Source",None,()),
 "inherit":("Object.Inherit","base",()),"prepare":("Scene.Prepare","story",("granny","boy")),
 "environment":("Environment.Set",None,()),"direct":("Performance.Direct","scene",("environment",)),
 "cover":("Camera.Coverage","scene",()),"output":("Production.Output","scene",()),"human":("Film.Human","project",()),"artistry":("Character.Artistry","project",()),"film":("Film.Bind","project",()),"perform":("Film.Perform","scene",()),"retarget":("Film.Retarget","scene",()),"contact":("Film.Contact","scene",()),"atmosphere":("Film.Atmosphere","scene",()),"location":("Film.Set","scene",())}
for node,selector in styles.SELECTORS.items():
    MESSAGES[selector]=(node,"project",())
# Generate Kaiso selectors from the same registry used by SQLite.
for name,selector in realism.SELECTORS.items():
    MESSAGES[selector]=("Realism."+name,"project",())
for node,obj in multimedia.TYPES.items():
    require(obj["selector"] not in MESSAGES,"Duplicate multimedia selector")
    MESSAGES[obj["selector"]]=(node,"project",())
MESSAGES["lciReview"]=("Security.Review","project",())
for node,selector in lci.CONCRETE.items():
    require(selector not in MESSAGES,"Duplicate security selector")
    MESSAGES[selector]=(node,"project",())
for node,contract in lpi.NODES.items():
    require(contract['name'] not in MESSAGES, 'Duplicate production selector')
    MESSAGES[contract['name']]=(node,'productionSource',())
TYPES={t:(s,p,ps) for s,(t,p,ps) in MESSAGES.items()}
PORTS={
 "Scene.Link":({"project":"project"},"scene"),
 "Scene.Unlink":({"project":"project"},"scene"),
 "Scene.EditObject":({"project":"project"},"scene"),
 "Production.LookAndCast":({"project":"project"},"scene"),
 "Production.Brief":({"project":"project"},"scene"),
 "Nevaeh.Veranda":({"project":"project"},"scene"),
 "Character.Style":({"project":"project"},"scene"),
 "Project.Source":({}, "project"),"Object.Source":({}, None),
 "Object.Inherit":({"base":"object"},None),
 "Scene.Prepare":({"story":"project","granny":"Character.Instance","boy":"Character.Instance"},"scene"),
 "Environment.Set":({},"environment"),
 "Performance.Direct":({"scene":"scene","environment":"environment"},"scene"),
 "Camera.Coverage":({"scene":"scene"},"scene"),
 "Character.Artistry":({"project":"project"},"scene"),"Film.Human":({"project":"project"},"project"),"Film.Bind":({"project":"project"},"scene"),"Film.Perform":({"scene":"scene"},"scene"),"Film.Retarget":({"scene":"scene"},"scene"),"Film.Contact":({"scene":"scene"},"scene"),"Film.Atmosphere":({"scene":"scene"},"scene"),"Film.Set":({"scene":"scene"},"scene"),
 "Production.Output":({"scene":"scene"},"document")}
PARAMS={
 "Scene.Link":({"source","target"},{"scale","offset"}),
 "Scene.Unlink":({"target"},set()),
 "Scene.EditObject":({"bind","category"},set().union(*members.RANGES.values())|{"slot","material"}),
 "Production.LookAndCast":(set(),{"bind","role","light","exposure","contrast","saturation","line","pace","f0Hz","accent","emotion"}),
 "Production.Brief":(set(),{"mode","vision","genre","audience","language","setting","format","frame","medium","style","resolution","quality","preview","seasons","episodes","seconds"}),
 "Nevaeh.Veranda":({"melody","arrangement"},{"edition"}),
 "Character.Style":({"bind"},{"characterType","style","groups","overrides"}),
 "Project.Source":({"project","commit"},set()),"Object.Source":({"project","commit","object","version","kind"},set()),
 "Object.Inherit":({"overrides"},{"id"}),"Scene.Prepare":({"segment"},set()),
 "Environment.Set":({"recipe","seed"},set()),"Performance.Direct":({"profile"},set()),
 "Camera.Coverage":({"profile","lensScale"},set()),"Production.Output":({"title"},set()),"Character.Artistry":({"object","name"},{"preset","source","edits","characterType"}),"Film.Human":({"object","name","age"},{"design","characterType"}),"Film.Bind":(set(),{"shot"}),"Film.Perform":({"object"},{"blend","expressions","cloth"}),"Film.Retarget":({"object","motion"},{"mapping"}),"Film.Contact":({"object","contact"},set()),"Film.Atmosphere":({"center","size","color","density"},{"anisotropy","field"}),"Film.Set":({"template"},{"replace","shot","object"})}
for node,contract in lpi.NODES.items():
    PORTS[node]=({'productionSource':'project'},'scene')
    PARAMS[node]=tuple({p['name'] for p in contract['inputPorts'] if p['required']==required} for required in (True,False))
PORTS["Security.Review"]=({"project":"project"},"scene")
PARAMS["Security.Review"]=({"capability"},{"settings"})
for node in lci.CONCRETE:
    PORTS[node]=({"project":"project"},"scene")
    PARAMS[node]=({"id"},set(lci.FIELDS[node])-{"id","type","schema_version"})
for node,obj in multimedia.TYPES.items():
    PORTS[node]=({"project":"project"},"scene")
    required={"bind"} if obj["adapter"]=="rig" else set()
    optional=set(obj["props"])
    if not obj["adapter"]:optional.add("id")
    if obj["adapter"]=="lens":optional.add("bind")
    PARAMS[node]=(required,optional)
for node in styles.SELECTORS:
    PORTS[node]=({"project":"project"},"scene")
    PARAMS[node]=(set(),styles.OPTIONS) if node=="Production.Style" else ({"style"},{"bind","overrides"})
for name in (*realism.OBJECTS,"Preset"):
    node="Realism."+name
    PORTS[node]=({"project":"project"},"scene")
    PARAMS[node]=({"name"},set()) if name=="Preset" else (set(),set(realism.OBJECTS[name]["props"])|{"id","bind"})
IDENT=re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}")
READ={"planProductionStyle","planCharacterStyle","planProduction","previewProgram","previewGraph","readGraph","previewRebase"}
WRITE={"applyProgram","applyGraph","applyRebase"}

def option_paths(method):
    """Known values by argument path. Arrays share their element's path."""
    node=MESSAGES[method][0]
    options={}
    def component(kind,prefix):
        for field,spec in realism.OBJECTS[kind]["props"].items():
            if "enum" in spec:options[prefix+field]=spec["enum"]
            elif spec["type"]=="bool":options[prefix+field]=(True,False)

    def character(prefix):
        options[prefix+"style"]=realism.STYLES["styles"]
        options[prefix+"groups"]=realism.STYLES["groups"]
        options[prefix+"characterType"]=realism.STYLES["types"]
        for kind in realism.GROUP:
            component(kind,prefix+"overrides."+kind+".")

    def controls(domain,prefix):
        for field,spec in styles.FIELDS[domain].items():
            if isinstance(spec,set):options[prefix+field]=sorted(spec)
            elif spec is bool:options[prefix+field]=(True,False)

    if node=="Security.Review":
        options["capability"]=lci_service.REVIEWS
        options["settings.profile"]=[p["profile_key"] for p in lci.SPEC["profiles"]]
    elif node in lci.CONCRETE:
        for key,f in lci.FIELDS[node].items():
            item=f.get("items",f)
            if "enum" in item:options[key]=item["enum"]
    elif node in multimedia.TYPES:
        options.update({k:v["enum"] for k,v in multimedia.TYPES[node]["props"].items() if "enum" in v})
    elif node=="Realism.Preset":options["name"]=realism.PRESETS
    elif node.startswith("Realism."):component(node.split(".")[1],"")
    elif node=="Character.Style":character("")
    elif node=="Production.Style":
        options["style"]=["auto",*styles.LOOKS]
        options["groups"]=styles.DOMAINS
        for domain,recipes in styles.DOMAINS.items():
            options["recipes."+domain]=recipes
            controls(domain,"overrides."+domain+".")
        character("characters.")
    elif node in styles.SELECTORS:
        domain=node.split(".")[0].lower()
        options["style"]=styles.DOMAINS[domain]
        controls(domain,"overrides.")
    elif method=="unlink":options["property"]=sorted(set().union(*members.RANGES.values()))
    elif method=="stageEdit":options["category"]=members.RANGES
    elif method=="veranda":
        options.update(arrangement=styles.DOMAINS["music"],edition=(1,2))
    elif method in ("human","artistry"):
        options["characterType"]=realism.STYLES["types"]
        if method=="human":
            from film.character_contract import DESIGN_OPTIONS
            options.update({"design."+k:v for k,v in DESIGN_OPTIONS.items()})
        else:
            options["preset"]=("blank","granny","loft")
            options["edits.field"]=("d","fill","stroke","width","opacity","feather","lift","softness",
                                     "name","offset","scale","rotation","pivot","depth","z","finish")
            for field in ("fill","stroke"):
                options["source.surfaces.shapes."+field+".kind"]=("linear","radial")
            options["edits.value.kind"]=("linear","radial")
    elif method=="object":
        from lom import TYPES as object_types, FORMATS
        # Minimal headless builds can omit the film and asset-library adapters.
        from importlib.util import find_spec
        kinds=set(lci.TYPES)|set(multimedia.TYPES)|set(object_types.values())|set(FORMATS.values())
        if find_spec("film_scene"):
            from film_scene import TYPES as film_types
            kinds.update(film_types.values())
        if find_spec("studio_asset_library") and find_spec("chibi_cpu"):
            from studio_asset_library import KINDS
            kinds.update("Library."+kind.title() for kind in KINDS|{"still"})
        options["kind"]=sorted(k for k in kinds|
            {"Realism."+kind for kind in realism.OBJECTS}|{"Production.Style","Production.StyleLayer","Motion.Library","Music.Track","Music.Clip",
             "Library.Recipe","Structure.Object","Artistry.FaceLoft","Artistry.Surface","Artistry.PaintPath",
             "Motion.Key","Library.SourceSelection","Library.SourceRevision","Production.MusicVideoDirection",
             "Composition.ImagePlane","VFX.PlaneDeformation","Camera.OpticalRig","Camera.FocusKey",
             "Camera.CinemaKey","Camera.WhipCue","VFX.LightCue","Music.TransientCue","Music.VocalHookCue",
             "Motion.PlaneKey","Music.PhraseMarker","Character.Surface","Character.SurfaceStroke",
             "Rig.Skeleton3D","Rig.Joint3D","Rig.Mesh3D","Rig.Skin3D","Rig.Morph3D","Motion.Channel3D"}
            if re.fullmatch(r"[A-Za-z]+(?:\.[A-Za-z][A-Za-z0-9]*)+",k))
    elif method=="environment":options["recipe"]=("castara",)
    elif method=="prepare":options["segment"]=(0,)
    elif method in ("direct","cover"):options["profile"]=("granny-opening",)
    elif method=="location":options["replace"]=(True,False)
    elif method=="perform":options["cloth.solver"]=("bullet","pbd")
    elif method=="retarget":
        options["motion.channels.path"]=("translation","rotation","scale")
        options["motion.channels.mode"]=("LINEAR","STEP","CUBICSPLINE")
        options["motion.format"]=("lightek.desktop.rig-motion",)
        options["motion.version"]=(1,)
    return options


def case_name(key,raw):
    if type(raw) is bool:return "true" if raw else "false"
    if type(raw) is int:
        return {"bit_depth":"bits"}.get(key,key.rsplit(".",1)[-1])+str(raw)
    if raw=="ACEScg":return "acesCg"
    if raw[0].isdigit():return "type"+raw
    parts=re.split(r"[^a-zA-Z0-9]+",raw)
    first=parts[0]
    head=re.sub(r"^[A-Z]+(?=[A-Z][a-z]|[^a-z]|$)",lambda m:m[0].lower(),first)
    head=head[:1].lower()+head[1:]
    return head+"".join(p[:1].upper()+(p[1:].lower() if p.isupper() else p[1:]) for p in parts[1:])


def cases_for(key,values):
    cases={}
    for raw in values:
        case=case_name(key,raw)
        require(IDENT.fullmatch(case) and case not in cases,"Ambiguous or invalid Kaiso case "+case)
        cases[case]=raw
    return cases


def case_table(method,key):
    return cases_for(key,option_paths(method).get(key,()))


def literal(method,key,value,options=None):
    if options is None:options=option_paths(method)
    if isinstance(value,list):
        if not any(path==key or path.startswith(key+".") for path in options):return canonical(value)
        return "["+",".join(literal(method,key,v,options) for v in value)+"]"
    if isinstance(value,dict):
        if not any(path.startswith(key+".") for path in options):return canonical(value)
        return "{"+",".join(canonical(k)+":"+literal(method,key+"."+k,v,options)
                             for k,v in sorted(value.items()))+"}"
    if type(value) is not bool:
        for case,raw in cases_for(key,options.get(key,())).items():
            if type(value) is type(raw) and value==raw:return "."+case
    return canonical(value)

class Parser:
    def __init__(self,source,objects=None,starters=None):
        self.starters=starters or {}
        self.objects=objects or {}
        self.locals=set()
        self.constants={}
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
    def accept(self,word):
        self.ws()
        if not self.s.startswith(word,self.i):return False
        self.i+=len(word)
        return True

    def value(self):
        self.ws()
        try:v,end=json.JSONDecoder().raw_decode(self.s,self.i)
        except (ValueError,RecursionError):raise ValueError("Expected a literal at offset "+str(self.i)) from None
        self.i=end
        return v

    def argument_value(self,selector,path,depth=0):
        require(depth<64,"Kaiso literal nesting limit exceeded.")
        if self.accept("."):
            cases=cases_for(path,self.starters) if (selector,path)==("productionStyle","template") else case_table(selector,path)
            case=self.ident()
            require(case in cases,"Invalid case ."+case+" for "+selector+"."+path+
                    (". Choose "+", ".join("."+c for c in cases) if cases else ". Expected a literal."))
            return cases[case]
        if self.accept("["):
            result=[]
            if self.accept("]"):return result
            while True:
                result.append(self.argument_value(selector,path,depth+1))
                if self.accept("]"):return result
                self.token(",")
        if self.accept("{"):
            result={}
            if self.accept("}"):return result
            while True:
                key=self.value()
                require(type(key) is str and key not in result,"Expected a unique quoted field.")
                self.token(":")
                result[key]=self.argument_value(selector,path+"."+key,depth+1)
                if self.accept("}"):return result
                self.token(",")
        self.ws()
        match=IDENT.match(self.s,self.i)
        if match and match[0] in self.constants:return self.constants[self.ident()]
        if match and match[0] in self.objects and match[0] not in self.locals:
            alias=self.ident()
            fields=[]
            while self.accept("."):fields.append(self.ident())
            if not fields and path=="bind" and "id" in self.objects[alias]:return self.objects[alias]["id"]
            if selector in ("link","unlink") and path not in ("scale","offset"):
                return members.endpoint(self.objects[alias],fields)
            return members.read(self.objects,alias,fields)
        return self.value()

    def arguments(self,selector,extras,inputs,seen,frame=False):
        params={}
        closure=self.accept("{")
        if closure:
            alias=self.ident()
            self.keyword("in")
        else:self.token("(")
        end="}" if closure else ")"
        while not self.accept(end):
            if closure:
                self.keyword(alias)
                self.token(".")
            key=self.ident()
            require(key not in params and key not in inputs,"Duplicate argument "+key)
            self.token("=" if closure else ":")
            if key in extras:
                source=self.ident()
                require(source in seen,"Unknown input "+source)
                inputs[key]=source
            elif frame and selector=="unlink" and key=="property" and self.accept("."):
                params[key]=self.ident()
            else:params[key]=self.argument_value(selector,key)
            if closure:self.accept(";")
            elif not self.accept(","):
                self.token(")")
                break
        return params

    def parse(self):
        header=self.ident()
        require(header in ("func","workflow"),"Expected func")
        name=self.ident()
        if header=="func":self.token("(");self.token(")")
        self.token("{");nodes=[];seen=self.locals
        while True:
            kw=self.ident()
            if kw=="return":
                output=self.ident();self.accept(";");self.token("}");self.ws()
                require(self.i==len(self.s),"Unexpected source after function.")
                return validate({"version":VERSION,"name":name,"nodes":nodes,"output":output})[0]
            require(kw=="let","Use let declarations and a return value.")
            ident=self.ident();require(ident!="LOM" and ident not in seen,"Duplicate or reserved binding.")
            self.token("=")
            legacy=self.accept("[")
            receiver=self.ident()
            if not legacy:self.token(".")
            selector=self.ident()
            bound=self.objects.get(receiver) if receiver not in seen and not legacy else None
            target=bound
            if bound:
                fields=[]
                while selector not in target.get("methods",{}):
                    require(selector in target.get("members",{}),"Unknown member "+receiver+"."+selector)
                    fields.append(selector)
                    target=target["members"][selector]
                    if not self.accept("."):break
                    selector=self.ident()
                if fields and selector not in target.get("methods",{}):
                    self.constants[ident]=members.read(self.objects,receiver,fields)
                    self.accept(";");seen.add(ident)
                    continue
                require(selector in target["methods"],"Unknown operation on "+receiver+"."+selector)
                selector=target["methods"][selector]
                receiver=next((n["id"] for n in reversed(nodes) if PORTS[n["type"]][1] in ("scene","project")),None)
                require(receiver,"Load a project before an object edit.")
            require(selector in MESSAGES,"Unknown native LOM method: "+selector)
            kind,port,extras=MESSAGES[selector]
            require(receiver=="LOM" if port is None else receiver in seen,"Receiver is not available.")
            inputs={port:receiver} if port else {}
            if legacy:
                self.token(":");params=self.value()
                for label in extras:
                    self.keyword(label);self.token(":");source=self.ident()
                    require(source in seen,"Message input is not available.");inputs[label]=source
                self.token("]")
            else:params=self.arguments(selector,extras,inputs,seen,bool(bound and fields==["frames"]))
            if selector=="productionStyle" and "template" in params:
                starter_name=params.pop("template")
                require(type(starter_name) is str and starter_name in self.starters,"Unknown production starter.")
                params={**deepcopy(self.starters[starter_name]),**params}
            if bound and selector in ("link","unlink"):
                if selector=="link":
                    keys=set(params)-{"scale","offset"}
                    require(len(keys)==1,"Link one property at a time.")
                    field=keys.pop()
                    params={"source":params.pop(field),**params}
                else:
                    require(set(params)=={"property"} and type(params["property"]) is str,"Choose a property to unlink.")
                    field=params.pop("property")
                params["target"]=members.endpoint(bound,fields+[field])
            elif bound:
                require("bind" not in params and "category" not in params,"The receiver supplies its binding.")
                if kind.startswith("Realism."):
                    component=kind.split(".")[1]
                    group=realism.GROUP[component]
                    kind="Character.Style"
                    params=dict(style="custom",groups=[group],overrides={component:params})
                if kind=="Scene.EditObject":
                    require("slot" not in params and "material" not in params,"Select a material through its rig.")
                    params["category"]=bound["kind"]
                    if "slot" in target:params.update(slot=target["slot"],material=target["label"])
                binding="object" if kind in ("Film.Perform","Film.Retarget","Film.Contact") else "bind"
                if bound["kind"] in multimedia.TYPES or bound["kind"] in lci.CONCRETE:binding="id"
                require(binding not in params,"The receiver supplies its object ID.")
                params[binding]=bound["id"]
            self.accept(";");seen.add(ident)
            nodes.append({"id":ident,"type":kind,"params":params,"inputs":inputs})
            require(len(nodes)<=64,"Workflow is limited to 64 nodes.")

def port_accepts(kind,want,actual):
    if actual==want:return True
    if kind in ("Film.Perform","Film.Retarget","Film.Contact") and actual=="project":return True
    accepts_scene=(kind in lpi.NODES or kind in ("Character.Artistry","Character.Style","Scene.EditObject","Scene.Link","Scene.Unlink")
                   or kind=="Security.Review" or kind in lci.CONCRETE or kind in multimedia.TYPES or kind in styles.SELECTORS or kind.startswith("Realism."))
    if accepts_scene and want=="project" and actual=="scene":return True
    return want=="object" and actual not in {"project","scene","environment","document"}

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
        if n["type"] in ("Character.Artistry","Film.Human") and "characterType" in p:
            require(p["characterType"] in realism.STYLES["types"],"Unknown character type")
        if n["type"] in multimedia.TYPES:multimedia.params(n["type"],p,partial=True)
        if n["type"] in styles.SELECTORS:styles.normalize(n["type"],p)
        if n["type"]=="Character.Style":realism.style_params(p)
        if n["type"]=="Realism.Preset":
            require(isinstance(p["name"],str) and p["name"] in realism.PRESETS,"Unknown realism preset")
        elif n["type"].startswith("Realism."):
            realism.component(n["type"].split(".")[1],p,[])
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
            require(port_accepts(kind,want,actual),"Incompatible port "+k+"."+port+": "+str(actual))
        if kind=="Object.Source":
            out=n["params"]["kind"];require(type(out) is str and re.fullmatch(r"[A-Za-z]+(?:\.[A-Za-z][A-Za-z0-9]*)+",out),"Specify a typed LOM object.")
        if kind=="Object.Inherit":out=outputs[n["inputs"]["base"]]
        visiting.remove(k);outputs[k]=out;ordered.append(n);return out
    require(visit(graph["output"])=="document","Production output must be a document.")
    require(len(ordered)==len(nodes),"Every node must contribute to the production output.")
    return {"version":VERSION,"name":graph["name"],"nodes":ordered,"output":graph["output"]},outputs

def source_code(graph):
    graph,_=validate(graph)
    rows=["func "+graph["name"]+"() {"]
    for n in graph["nodes"]:
        method,port,extras=TYPES[n["type"]]
        receiver=n["inputs"][port] if port else "LOM"
        options=option_paths(method)
        args=[key+": "+literal(method,key,value,options) for key,value in sorted(n["params"].items())]
        args.extend(key+": "+n["inputs"][key] for key in extras)
        prefix="    let "+n["id"]+" = "+receiver+"."+method
        if method=="productionStyle":
            rows.append(prefix+" { look in")
            rows.extend("        look."+key+" = "+literal(method,key,value,options) for key,value in sorted(n["params"].items()))
            rows.append("    }")
        else:rows.append(prefix+"("+", ".join(args)+")")
    return "\n".join(rows+["    return "+graph["output"],"}"])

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

def prepare_graph(engine, db, graph):
    """Walk the required output backwards and resolve every immutable input.

    The result is a plan of exact node ports and saved sources. Derived node
    results become available during evaluation; their content is not guessed.
    """
    graph, kinds = validate(graph)
    sources, blockers, steps = {}, [], []
    for node in reversed(graph["nodes"]):
        key, kind = node["id"], node["type"]
        required, optional = PARAMS[kind]
        step = dict(id=key, type=kind, output=kinds[key],
                    inputs={port: dict(node=source, type=kinds[source])
                            for port, source in node["inputs"].items()},
                    required=sorted(required), supplied=sorted(node["params"]))
        if kind in ("Project.Source", "Object.Source"):
            step["source"] = deepcopy(node["params"])
            try:
                sources[key] = pinned(engine, db, node["params"], kind=="Object.Source")
            except (ValueError, KeyError, TypeError) as error:
                blockers.append(dict(node=key, reason=str(error)))
        steps.append(step)
    return graph, kinds, sources, dict(output=graph["output"], steps=steps, blockers=blockers)


def evaluate(engine,db,graph):
    graph,kinds,sources,source_plan=prepare_graph(engine,db,graph)
    require(not source_plan["blockers"], " · ".join(x["reason"] for x in source_plan["blockers"]))
    values={};pins={};layers={};fingerprints={};trace=[]
    for n in graph["nodes"]:
        k=n["id"];kind=n["type"];p=n["params"];inputs=n["inputs"]
        fingerprint=digest([VERSION,kind,p,{slot:fingerprints[src] for slot,src in inputs.items()}]);fingerprints[k]=fingerprint
        creating=kind in ("Film.Human","Character.Artistry") and "characterType" in p
        if kind in styles.SELECTORS:
            fingerprint=digest([fingerprint,styles.SHA,realism.STYLE_SHA,realism.SHA])
            fingerprints[k]=fingerprint
        if kind=="Character.Style" or creating:
            fingerprint=digest([fingerprint,realism.SHA,realism.STYLE_SHA])
            fingerprints[k]=fingerprint
        if kind.startswith("Realism."):
            fingerprint=digest([fingerprint,realism.SHA])
            fingerprints[k]=fingerprint
        # Always revalidate source membership, including on a cache hit.
        changes=None
        if kind in lpi.NODES:
            fingerprints[k]=fingerprint=digest([fingerprint,lpi.SHA])
            value,changes=lpi.compose(values[inputs['productionSource']],kind,p,k)
            hit=False
        elif kind=="Security.Review":
            plan=lci_service.validate_plan(dict(capability=p["capability"],settings=p.get("settings",{})))
            value=dict(values[inputs["project"]],lciReview=plan)
            fingerprints[k]=fingerprint=digest([fingerprint,lci.SHA])
            hit=False
        elif kind in lci.CONCRETE:
            fingerprints[k]=fingerprint=digest([fingerprint,lci.SHA])
            value=lci.apply(values[inputs["project"]],kind,p)
            hit=False
        elif kind in multimedia.TYPES:
            fingerprint=digest([fingerprint,multimedia.SHA,k])
            fingerprints[k]=fingerprint
            value=multimedia.apply(values[inputs["project"]],kind,p,k)
            hit=False
        elif kind in styles.SELECTORS:
            value,changes=styles.apply_document(values[inputs["project"]],kind,p)
            hit=False
        elif kind in ("Scene.Link","Scene.Unlink"):
            value=members.relationship(values[inputs["project"]],p,kind=="Scene.Unlink")
            hit=False
        elif kind=="Scene.EditObject":
            value=members.edit(values[inputs["project"]],p)
            hit=False
        elif kind=="Production.LookAndCast":
            value=deepcopy(values[inputs["project"]])
            visual=value.setdefault("visualProfile",dict(schema="visual-style/1",light="Studio",exposure=100,contrast=100,saturation=100))
            grade={"light","exposure","contrast","saturation"}
            visual.update({k:p[k] for k in grade & p.keys()})
            if p.keys()-grade:
                actor=next((a for a in value["actors"] if a["id"]==p.get("bind")),None)
                require(actor is not None,"Bind a cast member in this project.")
                if "role" in p:
                    actor.setdefault("castIdentity",dict(schema="cast-identity/1",locks=[]))["role"]=p["role"]
                voice={"pace","f0Hz","accent","emotion"}
                if (voice|{"line"}) & p.keys():
                    profile=actor.setdefault("castPerformance",dict(schema="cast-performance/1",line="",
                        voice=dict(accent="trinidadEnglish",emotion="warm",pace=156,f0Hz=164)))
                    profile.pop("take",None)
                    if "line" in p:profile["line"]=p["line"]
                    profile["voice"].update({k:p[k] for k in voice & p.keys()})
            check_document(value)
            hit=False
        elif kind=="Production.Brief":
            from lom import configure_production
            value=configure_production(values[inputs["project"]],p)
            hit=False
        elif kind=="Nevaeh.Veranda":
            from nevaeh_director import veranda
            value=veranda(values[inputs["project"]],p)
            hit=False
        elif kind=="Character.Style":
            value,changes=realism.apply_style(values[inputs["project"]],p)
            hit=False
        elif kind in ("Project.Source","Object.Source"):
            value=sources[k]
            hit=False
        else:
            cachekey=(str(engine.path.resolve()),fingerprint)
            value=cache_get(cachekey);hit=value is not None
            if not hit:
                i={slot:values[src] for slot,src in inputs.items()}
                if kind.startswith("Realism."):
                    value=realism.apply(i["project"],kind.split(".")[1],p)
                elif kind=="Object.Inherit":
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
        if creating:
            value,changes=realism.apply_style(value,{"bind":p["object"],"characterType":p["characterType"]})
        if kind=="Object.Source":pins[k]=deepcopy(p)
        if kind=="Object.Inherit":
            pins[k]=pins[inputs["base"]];layers[k]=[*layers.get(inputs["base"],[]),p["overrides"]]
        if kinds[k] in ("scene","project") and "propertyLinks" in value:members.resolve(value)
        values[k]=value;trace.append({"id":k,"type":kind,"output":kinds[k],"fingerprint":fingerprint,"cacheHit":hit})
        if changes is not None:trace[-1]["effects"]=changes
    doc=json.loads(canonical(values[graph["output"]]))
    check_document(doc)
    for row in doc.get("realism",{}).get("components",[]):
        for field,spec in realism.OBJECTS[row["component"]]["props"].items():
            if spec["type"]=="asset" and field in row:
                require(db.execute("SELECT 1 FROM assets WHERE digest=?",(row[field],)).fetchone(),
                        "Missing realism asset "+row[field])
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
        require(row["kind"]=="Studio.Project" or (row["kind"]=="Editorial.Sequence" and op in
                ("planProductionStyle","readGraph","applyGraph","previewGraph","previewProgram","applyProgram")),
                "Open a Studio production project.")
        current=engine.materialize(db,row)
        if op=="readGraph":
            require(current.get("lomComposition"),"This scene does not have a procedural composition yet.")
            saved=current["lomComposition"]
            return {"project":engine.info(row),**saved,"program":source_code(saved["graph"])}
        engine.expected(row,request.get("revision"))
        mode=request.get("mode","update")
        if op in ("planProductionStyle","planCharacterStyle"):
            production=op=="planProductionStyle"
            graph={"name":"ProductionStyle" if production else "CharacterStyle","version":VERSION,"output":"result","nodes":[
                {"id":"source","type":"Project.Source","inputs":{},"params":{"project":row["id"],"commit":row["head"]}},
                {"id":"look","type":"Production.Style" if production else "Character.Style","inputs":{"project":"source"},"params":request.get("params")},
                {"id":"result","type":"Production.Output","inputs":{"scene":"look"},
                 "params":{"title":row["title"][:90]+" · style"}}]}
            mode="new"
        elif op=="planProduction":
            castrow=engine.project(db,request.get("castProject",row["id"]))
            graph=plan(engine,db,row,castrow);mode="new"
        elif op.endswith("Rebase"):
            require(current.get("lomComposition"),"Open a procedural production.")
            graph=rebase(engine,db,current["lomComposition"]["graph"],request.get("node"),request.get("sourceCommit"))
            mode="update"
        else:
            graph=Parser(request.get("program"),members.index(current) if row["kind"]=="Studio.Project" else {},styles.starters(db)).parse() if op.endswith("Program") else request.get("graph")
        require(mode in ("new","update"),"Choose a new production or an existing procedural revision.")
        if row["kind"]=="Editorial.Sequence":
            graph,_=validate(graph)
            require(all(n["type"] in styles.SELECTORS or n["type"] in ("Project.Source","Production.Output")
                        for n in graph["nodes"]),"Choose sequence-compatible style nodes.")
        if request.get("inspectInputs") is True:
            require(not write, "Inspect inputs with a preview operation.")
            _, _, _, source_plan = prepare_graph(engine, db, graph)
            return dict(project=engine.info(row), sourcePlan=source_plan)
        doc,graph,trace=evaluate(engine,db,graph)
        require(doc["format"]==current["format"],"Workflow must preserve the production format.")
        if mode=="update":
            require(current.get("lomComposition"),"Create a procedural production first.")
            old,_,_=evaluate(engine,db,current["lomComposition"]["graph"])
            edited={k:v for k,v in current.items() if k!="lomComposition"}
            # Derived changes aren't competing manual edits. Merge the drivers
            # and link settings, then resolve the resulting document once more.
            for link in old.get("propertyLinks",[]):
                target=link["target"]
                if all(any(item["target"]==target for item in scene.get("propertyLinks",[]))
                       for scene in (edited,doc)):
                    before,_=members.locate(old,target)
                    now,_=members.locate(doc,target)
                    now[target["field"]]=before[target["field"]]
            doc=merge(old,edited,doc)
        stable_trace=[{k:v for k,v in item.items() if k!="cacheHit"} for item in trace]
        doc["lomComposition"]={"version":VERSION,"graph":graph,"program":source_code(graph),"trace":stable_trace}
        check_document(doc)
        warnings=realism.check_cast(doc)
        if "realism" in doc:warnings.extend(realism.validate(doc["realism"],bindings=realism.tags(doc)))
        receipt=digest([row["id"],row["head"],mode,doc])
        result={"warnings":warnings,"project":engine.info(row),"document":doc,"graph":graph,"program":doc["lomComposition"]["program"],"trace":trace,"receipt":receipt,"mode":mode}
        if write:
            require(request.get("receipt")==receipt,"Preview the exact evaluated production before applying.")
            target=engine.create(db,doc,"Nevaeh: evaluate Lightek workflow",row) if mode=="new" else engine.save(db,row,doc,"Evaluate Lightek composition")
            result["project"]=engine.info(target)
        return result


def language_help(starters=None):
    """Local editor metadata from the same signatures used by validate()."""
    descriptions = {
        "perform":"Apply expression curves, animation blending or cloth settings to the rig.",
        "retarget":"Transfer a named Studio motion to this skeleton using an optional joint map.",
        "link":"Use Granny.frames.link(yawHead: Granny.frames.faceCheekLift, scale: 8) for per-frame rig motion. Follow a live numeric property. Granny.link(width: Granny.height, scale: 0.8, offset: 0.1). Use one driver per target.",
        "unlink":"Keep the current value and stop following the driver. Granny.unlink(property: .width)",
        "stageEdit":"Change placement, size or material fields on the selected object. The receiver supplies its ID and category.",
        "project":"Read a project at a pinned LOM commit. The source is preserved.",
        "object":"Read a versioned LOM object from a pinned project.",
        "productionStyle":"Apply compatible recipes across a scene or cut. Omit groups to include all five domains.",
        "veranda":"Stage a solo performance on a veranda. Supply 16 MIDI pitches (24–96) and an arrangement. Replaces the study camera and score.",
        "output":"Name the evaluated production. Return this binding from the function.",
        "style":"Apply a character recipe to selected cast members.",
        "camera":"Set camera parameters. Use bind to select a specific shot.",
        "inherit":"Derive an editable object from a pinned source and override selected fields."
    }
    methods={}
    for name,(kind,port,extras) in MESSAGES.items():
        required,optional=PARAMS[kind]
        component=realism.OBJECTS.get(kind.split(".")[-1],{}) if kind.startswith("Realism.") else {}
        if kind in multimedia.TYPES:
            component=multimedia.TYPES[kind]
            descriptions[name]=component["description"]+(" · Applies supplied Studio controls" if component["adapter"] else " · "+component["processor"])
        implied={key for key,spec in component.get('props',{}).items() if 'default' not in spec and spec['type'] not in ('ref','asset')}
        required,optional=required|implied,optional-implied
        domain=kind.split(".")[0].lower()
        if kind in styles.SELECTORS and domain in styles.DOMAINS:
            descriptions[name]="Apply a "+domain+" recipe. Override controls with the overrides argument."
        enums={key:cases_for(key,values) for key,values in option_paths(name).items()}
        choices={key:list(cases.values()) for key,cases in enums.items()}
        lists=[key for key in enums if key in ("groups","characters.groups")]
        accepts={slot:sorted(t for t in {want,"project","scene"} if port_accepts(kind,want,t))
                 for slot,want in PORTS[kind][0].items()}
        methods[name]=dict(sequence=kind in styles.SELECTORS or kind in ("Project.Source","Production.Output"),receiver=port,accepts=accepts,inputs=PORTS[kind][0],output=PORTS[kind][1],enums=enums,lists=lists,kind=kind,root=port is None,required=sorted(required)+list(extras),
            optional=sorted(optional),choices=choices,fields=component.get("props",{}),
            description=descriptions.get(name,"Configure "+kind.replace("."," ")+" in the local composition."))
        if kind in lpi.NODES:
            f=lpi.NODES[kind]
            c=lpi.CAP[f['capability']]
            methods[name].update(domain='LPI · '+c['domain'],description=c['summary']+' · Stage for review',
                fields={p['name']:dict(type='ref',note=p['portType']) for p in f['inputPorts']},
                productionContract=f)
        if kind=="Security.Review":
            methods[name].update(domain="LCI",description="Stage a local record review. Apply and authorize separately.",
                fields={"capability":{"type":"enum","enumDocs":{k:lci_service.CAPS[k]["summary"] for k in lci_service.REVIEWS}},
                    "settings":{"type":"map","note":"Optional profile and owner-supplied policy parameters"}})
        if kind in lci.CONCRETE:
            spec=lci.describe(kind)
            for key in ("type","schema_version"):spec["fields"].pop(key,None)
            methods[name].update(spec,domain="LCI · "+lci.TYPES[kind]["domain"],binding="security",
                description=spec["ide"]["summary"]+" Local record only.",
                lists=[key for key in enums if spec["fields"][key]["type"]=="list"])
        if kind in multimedia.TYPES:
            methods[name]["domain"]=component["domain"]
            methods[name]["binding"]=component["adapter"] or "processor"
    if starters:
        method=methods["productionStyle"]
        method["optional"].append("template")
        method["enums"]["template"]=cases_for("template",starters)
        method["choices"]["template"]=list(starters)
        method["description"]+=" Choose a saved template to expand its editable recipe at preview."
    return {"methods":methods,"starters":starters or {},"graphVersion":VERSION}
