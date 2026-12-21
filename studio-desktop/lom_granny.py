"""Reusable authored direction profile: The Island That Dreamed, opening.
Each cue evaluates into existing Studio rig/IK/clip/shot contracts.
No prerecorded animation or media is embedded here.
"""
from copy import deepcopy
from lom import require

def clean_cast(actor):
    a=deepcopy(actor)
    r=a.get("chibiRig",{})
    require((r.get("meta",{}).get("characterComposition") or r.get("meta",{}).get("artistry")) and
            {"hand_l","hand_r","foot_l","foot_r"} <= {b["name"] for b in r.get("bones",[])}, "Choose a rigged human character.")
    require(any(p["name"]=="eye_l" and p.get("variants",{}).get("left") for p in r["parts"]), "Refresh the facial expression rig.")
    for k in ("poses","heldProps"):a.pop(k,None)
    for k in ("clips","manual","ik"):r.pop(k,None)
    for name in r["meta"].pop("customMotions",[]):r["animations"].pop(name,None)
    return a

def prepare(story,granny,boy,segment):
    require(segment==0,"The authored Granny direction profile supports scene one only.")
    pack=story.get("productionPack",{}).get("segments",[])
    require(bool(pack),"Open the Granny's Story production pack.")
    screenplay=pack[segment]["screenplay"]
    require("CASTARA" in screenplay["heading"] and "GRANNY" in screenplay["heading"] and
            [x["speaker"] for x in screenplay["dialogue"]]==["GRANNY","BOY","BOY"],"This direction profile requires the Castara opening screenplay.")
    doc={k:deepcopy(story[k]) for k in ("format","version","title","show","bpm","chair","planning","showBible","productionPack") if k in story}
    doc.update(scene=screenplay["heading"][:100],duration=42,actors=[clean_cast(boy),clean_cast(granny)],music=False,musicGain=0,
               scoreNotes=[],emptyStage=False,showChair=False)
    doc["planning"]["casting"]={"GRANNY":granny["id"],"BOY":boy["id"]}
    times=[18.1,23,28.1];lengths=[121/24,31/24,1]
    doc["lines"]=[dict(id="script-line-"+str(i+1),actor=(granny if x["speaker"]=="GRANNY" else boy)["id"],
                      start=times[i],text=x["text"],plannedDuration=lengths[i],takes=[],active=None) for i,x in enumerate(screenplay["dialogue"])]
    source_actors={a["id"]:a["name"].upper() for a in story.get("actors",[])}
    for line,script_line in zip(doc["lines"],screenplay["dialogue"]):
        matching=[x for x in story.get("lines",[]) if x.get("text")==line["text"] and source_actors.get(x.get("actor"))==script_line["speaker"]]
        if len(matching)==1:
            # Keep only the matching original takes and their existing alignment data.
            for key in ("takes","active","level"):
                if key in matching[0]:line[key]=deepcopy(matching[0][key])
    doc["creativeCanvas"]={"version":1,"scenes":[{"id":"granny-yard","name":"The silent shell"}]}
    return doc

def direct(doc,environment):
    d=deepcopy(doc);boy,granny=d["actors"]
    d.update(deepcopy(environment))
    def mark(t,x,depth):return dict(time=t,x=x,depth=depth,headAngle=0)
    boy.update(x=.468,depth=.86,poses=[mark(t,.468,.86) for t in (0,22.5,27,41.958)])
    granny.update(x=.587,depth=1,poses=[mark(0,.88,1),mark(23.5,.88,1),mark(27.2,.587,1),mark(41.958,.587,1)])
    def bone(a,n):return next(b["pivot"] for b in a["chibiRig"]["bones"] if b["name"]==n)
    def norm(a,p):return [p[0]/a["chibiRig"]["canvas"]["w"],p[1]/a["chibiRig"]["canvas"]["h"]]
    def rest(a,n):return norm(a,bone(a,n))
    def rel(a,n,dx,dy):
        x,y=bone(a,n);h=a["chibiRig"]["canvas"]["h"];return norm(a,[x+dx*h,y+dy*h])
    def frame(a):
        r=a["chibiRig"];hi=max(p["y"]+p["h"] for p in r["parts"]);lo=min(p["y"] for p in r["parts"])
        s=(465*a["rig"]["height"]/1.72/a["depth"])/max(1,hi-lo)
        return a["x"]*1280-r["canvas"]["w"]*s/2,718-hi*s,s
    def stage_point(a,n):
        x,y,s=frame(a);u,v=bone(a,n);return x+u*s,y+v*s
    b,g=stage_point(boy,"arm_r"),stage_point(granny,"arm_l")
    sx,sy=(b[0]+g[0])/2,(b[1]+g[1])/2+48
    def target(a):
        x,y,s=frame(a);return norm(a,[(sx-x)/s,(sy-y)/s])
    def ik(endpoint,*rows):
        return [[t,*p,w[0] if w else 1,1 if endpoint.endswith("_l") else -1] for t,p,*w in rows]
    def R(*rows):return {"rotate":list(rows)}
    def T(*rows):return {"translate":list(rows)}
    def G(*rows):return {"gaze":list(rows)}
    def M(name,duration,tracks,**ik):return name,dict(duration=duration,loop=False,tracks=tracks,ik=ik)
    def clip(name,start,duration,weight=1,fade=.25,mode="replace"):return dict(name=name,start=start,duration=duration,blend={"mode":mode,"weight":weight,"in":fade,"out":fade})
    def blinks(a,times):return [clip("blink",t,a["chibiRig"]["animations"]["blink"]["duration"],1,0) for t in times]
    def install(a,motions,clips):
        r=a["chibiRig"];r["animations"].update(dict(motions));r["meta"]["customMotions"]=[n for n,_ in motions];r["clips"]=clips
    bR,bL,bFL,bFR=[rest(boy,n) for n in ("hand_r","hand_l","foot_l","foot_r")]
    gL=rest(granny,"hand_l");chest=rel(boy,"body",.024,.07)
    bF=[chest[0]+.069,chest[1]];bK=[chest[0]-.06,chest[1]+.008]
    def off(p,x,y):return [p[0]+x,p[1]+y]
    giveB,giveG=target(boy),target(granny)
    hx,hy=bone(boy,"head");ear=norm(boy,[hx+boy["chibiRig"]["canvas"]["w"]*.105,hy+18])
    hold=rel(granny,"body",-.035,-.05);listen=rel(granny,"head",-.10,-.05)
    crouch=M("boy-crouch-rise",19.2,{"body":T([0,0,76],[14,0,76],[18.3,0,0],[19.2,0,0]),"head":R([0,5],[12,5],[18.3,0],[19.2,0])},
        foot_l=ik("foot_l",(0,bFL),(14,bFL),(18.3,bFL),(19.2,bFL,0)),foot_r=ik("foot_r",(0,bFR),(14,bFR),(18.3,bFR),(19.2,bFR,0)))
    fold=M("fold-home-boat",6,{"head":R([0,5],[1,7],[2,5],[3,6],[4,4],[6,6]),"eye_l":G([0,3],[6,3]),"eye_r":G([0,3],[6,3]),"hand_l":R([0,0],[2,14],[3,-4],[5,12],[6,0]),"hand_r":R([0,0],[1,-16],[2,-4],[4,-18],[6,0])},
        hand_l=ik("hand_l",(0,bK),(1,off(bK,.033,-.018)),(2,bK),(3,off(bK,.028,-.019)),(4,bK),(6,bK)),
        hand_r=ik("hand_r",(0,bF),(1,off(bF,-.02,.02)),(2,bF),(4,off(bF,-.025,-.02)),(6,bF)))
    inspection=M("boy-inspect-shell",8.3,{"head":R([0,3],[1.5,-7],[3.5,-5],[4.6,4],[5.6,-5],[8.3,0]),"brow_l":T([0,0,0],[1.8,0,-3],[4,0,2],[7,0,-3],[8.3,0,0]),"mouth":{"shape":[[0,0],[2.3,6],[4.5,2],[7.4,0]]},**{e:G([0,3],[1.5,1],[4,3],[6,1],[8.3,2]) for e in ("eye_l","eye_r")}},
        hand_r=ik("hand_r",(0,bF),(1.2,ear),(3.9,ear),(4.3,bF),(5.5,ear),(6.7,ear),(8.3,bF)),hand_l=ik("hand_l",(0,bK),(2,bK),(7,bK),(8.3,bL,0)))
    offer=M("boy-offer-shell",8,{"head":R([0,1],[2,-2],[5,-3],[8,0]),"hand_r":R([0,0],[3,-8],[5,-8],[8,0]),**{e:G([0,3],[2,2],[8,2]) for e in ("eye_l","eye_r")}},
        hand_r=ik("hand_r",(0,bF),(2,rel(boy,"body",.06,-.02)),(4.8,giveB),(7.2,giveB),(8,bR,0)))
    take=M("granny-receive-shell",7.3,{"head":R([0,0],[1.2,3],[2.5,-2],[4.7,3],[7.3,2]),"brow_l":T([0,0,0],[2.3,0,-1],[6.4,0,-5],[7.3,0,-3]),**{e:G([0,3],[1.5,1],[4.5,3],[7.3,1]) for e in ("eye_l","eye_r")}},
        hand_l=ik("hand_l",(0,gL,0),(1.4,giveG),(2.1,giveG),(3.8,listen),(5.1,listen),(6.3,hold),(7.3,hold)))
    ret=M("granny-return-shell",6.3,{"head":R([0,2],[1.6,3],[3,0],[6.3,-2]),**{e:G([0,3],[1.2,1],[6.3,1]) for e in ("eye_l","eye_r")}},
        hand_l=ik("hand_l",(0,hold),(1.5,giveG),(4,giveG),(6.3,gL,0)))
    receive=M("boy-receive-shell",5,{"head":R([0,-1],[1.3,-3],[3.8,6],[5,5]),**{e:G([0,2],[2,2],[3.7,3],[5,3]) for e in ("eye_l","eye_r")}},
        hand_r=ik("hand_r",(0,bR,0),(1.2,giveB),(2.4,giveB),(4.1,rel(boy,"body",.03,.03)),(5,rel(boy,"body",.03,.03))))
    install(boy,[crouch,fold,inspection,offer,receive],[clip("idle",0,42,.9,0,"add"),clip(crouch[0],8,19.2,1,0),clip(fold[0],8,6,1,0),clip(inspection[0],14,8.3,1,0),clip("worry",17,2.5,.6,.15),clip("glance_right",21.3,2.2,.7,.12),clip(offer[0],22.3,8,1,.26),clip("smile",23.2,2.4,.58,.28),clip("listen",30.8,2.8,.7,.3),clip("thinking",34.4,3,.75,.25),clip(receive[0],37,5,1,.2),*blinks(boy,[9.8,12.1,15.9,19.6,24.9,29.2,34.1,39.4])])
    install(granny,[take,ret],[clip("idle",0,42,.83,0,"add"),clip("walk",23.5,3.7,.78,.3),clip("tenderness",26.6,3.5,.82,.35),clip(take[0],27.5,7.3,1,.2),clip("unease",32.9,4,1,.25),clip(ret[0],34.8,6.3,1,0),*blinks(granny,[27.3,31.7,35.4,39.7])])
    def prop(id,kind,bone,start,duration,scale,rotate=0,x=0,y=0):return dict(id=id,kind=kind,bone=bone,start=start,duration=duration,scale=scale,rotate=rotate,x=x,y=y)
    boy["heldProps"]=[prop("home","boat","hand_r",8,6,.10,-12,0,.012),prop("shell-first","shell","hand_r",14,15.1,.066,5),prop("shell-return","shell","hand_r",38.8,3.2,.066,5)]
    granny["heldProps"]=[prop("laundry","sheet","hand_r",23.5,18.5,.075,5,0,.019),prop("shell-listen","shell","hand_l",29.1,9.7,.057,8)]
    return d

def coverage(doc,lens):
    d=deepcopy(doc);b,g=[a["id"] for a in d["actors"]];both=[b,g]
    def shot(id,name,start,focal,target,cast,y,move,amount,x=0):return dict(id=id,name=name,start=start,focal=focal*lens,target=target,frameY=y,frameX=x,move=move,moveAmount=amount,canvasLinks={"scene":"granny-yard","cast":cast})
    d["shots"]=[shot("yard-establish","The silent bay",0,40,"both",[],-9,"push",5),shot("home-insert","HOME · folded paper",8,170,b,[b],13,"push",4),shot("shell-inspect","He listens to the shell",14,115,b,[b],-6,"push",5),shot("granny-entry","Granny steps onto the verandah",23.5,54,"both",both,10,"push",4),shot("shell-handoff","The shell changes hands",27.2,117,"both",both,20,"push",3,4),shot("granny-close","Not a sound",30.5,137,g,[g],-17,"push",3),shot("granny-concern","She knows something is wrong",34.2,155,g,[g],-17,"push",3),shot("return-shell","A careful return",37,76,"both",both,7,"pull",5,2)]
    return d
