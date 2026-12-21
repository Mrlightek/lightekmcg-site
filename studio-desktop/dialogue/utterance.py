"""Compile both speech dialects to the same editable, millisecond performance graph."""

from copy import deepcopy
from dataclasses import asdict, dataclass, field
from fractions import Fraction
import json
import math
import re

from .voice_score import DIRECTIVE, FRACTION


WORD = re.compile(r"[\w]+(?:[’'-][\w]+)*", re.UNICODE)
TAG = re.compile(r"\[\[([^\[\]]+)\]\]|\*([^*]+)\*|" + DIRECTIVE.pattern, re.I)
VOWEL = re.compile(r"[aeiouy]+", re.I)
PAUSES = {"breath": 170., "hesitation": 310., "dramatic": 470., "turn": 240., "rest": 250.}
CONTOURS = {
    "statement": [(0, .35), (.62, .12), (1, -1.05)],
    "question": [(0, -.2), (.63, .20), (1, 1.9)],
    "list": [(0, -.2), (.55, .10), (1, 1.0)],
    "tag-question": [(0, .24), (.67, -.45), (1, 1.5)],
    "sarcasm": [(0, -.50), (.28, 1.65), (.68, -.40), (1, -.2)],
    "level": [(0, 0.), (1, 0.)],
}
TIMBRES = {
    "neutral": (0, (0, 0, 0), "modal", 0),
    "warm narrator": (-.5, (2, .2, -1.5), "modal", 0),
    "close-mic podcast": (0, (1.5, 1., .75), "modal", 0),
    "phone-call": (0, (-13., 2., -12.), "bandlimited", 0),
    "whisper": (0, (-4., 0., 2.), "airy", -4),
    "tired": (-.6, (1., -.5, -2.), "soft", -2),
    "excited": (.3, (-1., 1., 1.), "pressed", 1),
    "operatic": (-.25, (0, 2, 1), "vibrato", 1),
    "intimate asmr": (0, (-1, 0, 1.5), "airy", -5),
    "announcer": (-.75, (2, 1.5, .5), "pressed", 1),
    "creature/alien": (-3, (2.5, -.5, 1), "rough", 0),
}
REGISTERS = {"neutral": (0., 0.), "warm": (.65, -.22), "guarded": (-.35, -.27),
             "angry": (-.75, .85), "sad": (-.60, -.60), "excited": (.80, .88),
             "tired": (-.12, -.80), "whispering": (-.1, -.65),
             "furious": (-.92, .95), "hesitant": (-.35, -.48)}
SCHEMA = "lightek.utterance"
SCHEMA_VERSION = 3
LANES = ("pitch","loudness","rate","articulation","syllables","breath","timbre","expression",
         "start","end","timing","pause","fill","phonemes","text")
OWNERS = ("predicted","inline","sequencer","graph")
CONTROL_LANES = {
    "pitch": ("pitch",), "tone": ("pitch",), "intonation": ("pitch",),
    "slow": ("rate","syllables"), "pace": ("rate","syllables"), "rate": ("rate","syllables"),
    "syllables": ("rate","syllables"), "length": ("end","timing"), "duration": ("end","timing"),
    "beats": ("end","timing"), "note": ("end","timing"), "emphasis": ("syllables",),
    "articulation": ("articulation","syllables"), "dynamics": ("loudness",), "gain": ("loudness",),
    "breath_before": ("breath",), "breath_after": ("breath",), "timbre": ("timbre",),
    **dict.fromkeys(("valence","arousal","emotion","register"), ("pitch","rate","articulation","syllables","expression")),
}
CONTOUR_ALIASES = {"statement-fall":"statement","question-rise":"question","list-rise":"list",
                   "sarcasm/irony":"sarcasm","irony":"sarcasm"}



@dataclass
class Segment:
    text: str
    start: float
    end: float
    kind: str = "speech"
    pause: str = ""
    phonemes: list = field(default_factory=list)
    syllables: list = field(default_factory=list)
    pitch: list = field(default_factory=lambda: [[0, 0], [1, 0]])
    loudness: list = field(default_factory=lambda: [[0, 0], [1, 0]])
    rate: list = field(default_factory=list)
    articulation: float = .5
    breath: dict = field(default_factory=lambda: {"before": 0, "after": 0})
    timbre: dict = field(default_factory=dict)
    timing: str = "predicted"
    prescribed: bool = False
    pitch_authored: bool = False
    expression: dict = field(default_factory=dict)
    id: str = ""
    fill: str = ""
    sources: dict = field(default_factory=dict)


@dataclass
class Graph:
    dialect: str
    segments: list
    turn: dict = field(default_factory=dict)
    schema: str = SCHEMA
    schema_version: int = SCHEMA_VERSION
    source: dict = field(default_factory=dict)
    turn_sources: dict = field(default_factory=dict)
    mastering: dict = field(default_factory=dict)
    take_ref: dict = field(default_factory=dict)
    extensions: dict = field(default_factory=dict)

    def data(self):
        return asdict(self)


def graph_json(graph):
    return json.dumps(graph.data() if isinstance(graph,Graph) else graph,ensure_ascii=False,
                      indent=2,sort_keys=True,allow_nan=False)+"\n"


def lane_source(event, lane):
    chain = event.sources.get(lane,[])
    return chain[-1]["source"] if chain else "predicted"


def mark_source(event, lanes, owner, baseline=None):
    for lane in lanes:
        value = deepcopy(getattr(event,lane))
        previous = deepcopy(getattr(baseline,lane)) if baseline is not None else None
        chain = event.sources.setdefault(lane,[])
        if not chain and baseline is not None:
            chain.append({"source":"predicted","value":previous})
        if chain and chain[-1]["source"]==owner:
            chain[-1]["value"] = value
        else:
            chain.append({"source":owner,"value":value})


def compiled(dialect, segments, turn, raw, baseline):
    for index,event in enumerate(segments,1):
        event.id = f"s{index:04d}"
        for mark in event.syllables:
            mark.setdefault("split","estimated")
        mark_source(event,(lane for lane in LANES if lane not in event.sources),"predicted")
    owner = "inline" if dialect=="conversation" else "sequencer"
    return Graph(dialect,segments,turn,source={"dialect":dialect,"text":raw},
                 turn_sources={key:[{"source":owner,"value":ms(value)}] for key,value in turn.items()},
                 mastering=deepcopy(baseline.get("mastering",{})))


def strict_json(raw):
    def object_pairs(pairs):
        result={}
        for key,value in pairs:
            if key in result:
                raise ValueError(f"Duplicate JSON key {key!r}.")
            result[key]=value
        return result
    def invalid_constant(value):
        raise ValueError(f"Invalid JSON number {value}.")
    return json.loads(raw,object_pairs_hook=object_pairs,parse_constant=invalid_constant)


def finite(value, lo, hi, field_name):
    if isinstance(value, bool):
        raise ValueError(f"{field_name} needs a number.")
    try:
        value = float(value)
    except (ValueError, TypeError) as error:
        raise ValueError(f"{field_name} needs a number.") from error
    if not math.isfinite(value) or not lo <= value <= hi:
        raise ValueError(f"{field_name} must be from {lo:g} to {hi:g}.")
    return value


def ms(value):
    value = str(value).strip().lower()
    if value.endswith("ms"):
        return finite(value[:-2], -600000, 600000, "Milliseconds")
    if value.endswith("s"):
        return 1000 * finite(value[:-1], -600, 600, "Seconds")
    return finite(value, -600000, 600000, "Milliseconds")


def note_beats(note):
    match = FRACTION.fullmatch(str(note).strip())
    if not match or not int(match[2]):
        raise ValueError("Use a note value such as 1/8 or a dotted value such as 1/4 followed by a dot.")
    return finite(float(Fraction(int(match[1]), int(match[2])) * 4) * (1.5 if match[3] else 1),
                  .001, 128, "Note length in beats")


class Clock:
    def __init__(self, bpm, changes=(), swing=.5):
        points = {0.: finite(bpm,20,300,"BPM")}
        for entry in changes:
            beat = finite(entry["beat"],0,100000,"Tempo-map beat")
            points[beat] = finite(entry["bpm"],20,300,"Tempo-map BPM")
        self.points = sorted(points.items())
        self.swing = finite(swing,.5,.80,"Swing")

    def with_swing(self, ratio):
        return Clock(self.points[0][1], ({"beat":beat,"bpm":bpm} for beat,bpm in self.points), ratio)

    def at_tempo(self, beat, bpm):
        return Clock(self.points[0][1], [*({"beat":b,"bpm":p} for b,p in self.points),
                                        {"beat":beat,"bpm":bpm}], self.swing)

    def time(self, beat):
        whole = math.floor(beat)
        f = beat-whole
        moved = whole + (f*2*self.swing if f<.5 else self.swing+(f-.5)*2*(1-self.swing))
        result = 0.
        for i,(start,bpm) in enumerate(self.points):
            end = self.points[i+1][0] if i+1<len(self.points) else moved
            result += max(0,min(end,moved)-start)*60000/bpm
            if end >= moved:
                break
        return result


def spec(name, bands, shift=0, phonation="preset"):
    name = name.casefold()
    if name not in TIMBRES:
        raise ValueError("Unknown timbre preset " + name)
    formant, eq, voice, gain = TIMBRES[name]
    result = {"preset":name, "formant":formant+shift, "eq":[a+b for a,b in zip(bands,eq)],
              "phonation":voice if phonation=="preset" else phonation,"gain":gain,
              "color":"telephone" if name=="phone-call" else ""}
    validate_timbre(result)
    return result


def validate_timbre(t):
    finite(t.get("formant",0),-12,12,"Formant shift")
    if len(t.get("eq",())) != 3:
        raise ValueError("Timbre EQ needs bass, mid and treble.")
    for gain in t["eq"]:
        finite(gain,-36,36,"EQ gain")
    finite(t.get("gain",0),-36,24,"Timbre gain")
    if t.get("phonation") not in {"modal","airy","soft","pressed","vibrato","rough","bandlimited"}:
        raise ValueError("Unknown phonation setting.")


def syllable_labels(word):
    # Orthographic estimates only; forced alignment can add acoustic phones after synthesis.
    groups = list(VOWEL.finditer(word))
    if len(groups)>1 and word.lower().endswith("e") and groups[-1].group().lower()=="e":
        groups.pop()
    if not groups:
        return [word]
    breaks = [0]+[max(first.end(), second.start()-1) for first,second in zip(groups,groups[1:])]+[len(word)]
    return [word[a:b] for a,b in zip(breaks,breaks[1:]) if a<b]


def contour(text):
    lower = text.strip().lower()
    if lower.endswith("?"):
        return "tag-question" if re.search(r",\s*(right|okay|isn't it|don't you|doesn't it|aren't you)\?$",lower) else "question"
    return "list" if lower.endswith((",",":",";")) else "statement"


def speech(text, state, cursor, normal):
    base_rate = state["rate"]
    register = state["arousal"]
    valence = state["valence"]
    tokens = []
    for word_i, word in enumerate(WORD.findall(text)):
        pieces = syllable_labels(word)
        word_rate = base_rate * (1+.16*register) * (.87 if len(pieces)>2 else 1.06)
        emphasis = state["emphasis"] if "emphasis" in state else (.64 if len(pieces)>2 or word_i==0 else .31)
        for i,label in enumerate(pieces):
            tokens.append({"word":word,"label":label,"onset":len(tokens),"split":"estimated","word_index":word_i,"emphasis":emphasis if i==0 else emphasis*.58,
                           "rate":round(word_rate,3),"articulation":state.get("articulation",.55+.15*register),
                           "pitch_offset":0., "gain_db":0.})
    guessed = sum(1000/max(.1,item["rate"]) for item in tokens) or 120
    duration = state.get("duration",0) or guessed
    label = state.get("intonation") or (contour(text) if normal else "level")
    label = CONTOUR_ALIASES.get(label,label)
    contours = {**CONTOURS,**state.get("contours",{})}
    if label not in contours:
        raise ValueError("Unknown intonation contour " + label)
    pitch = [[i,round((state["pitch"]+p*(1+.35*register)+.40*valence),4)] for i,p in contours[label]]
    for index,item in enumerate(tokens):
        item["start"] = round(duration*index/max(1,len(tokens)),3)
        item["end"] = round(duration*(index+1)/max(1,len(tokens)),3)
    return Segment(text=text,start=cursor,end=cursor+duration,syllables=tokens,
                   pitch=pitch,loudness=[[0,state["gain"]-.5],[.42,state["gain"]],[1,state["gain"]-.75]],
                   rate=[[i/max(1,len(tokens)-1),token["rate"]] for i,token in enumerate(tokens)] or [[0,base_rate]],
                   articulation=state.get("articulation",.55+.15*register),
                   breath={"before":state.get("breath_before",0),"after":state.get("breath_after",0)},
                   timbre=state["timbre"].copy(),timing="fixed" if state.get("duration") else "predicted",
                   prescribed=bool(state.get("precise") or state.get("duration")),
                   pitch_authored=bool(state.get("pitch_authored")),
                   expression={"breathiness":round(max(0.,-.16*register+.06*valence),3),
                               "tension":round(.24*register-.07*valence,3)})


def silence(cursor, length, category):
    category = category.strip().lower().replace("turn-taking","turn")
    if category not in PAUSES:
        raise ValueError("Pause types are breath, hesitation, dramatic, turn and rest.")
    if length < 0:
        raise ValueError("A pause duration cannot be negative.")
    return Segment("",cursor,cursor+length,kind="pause",pause=category,timing="fixed",
                   fill="breath-noise" if category=="breath" else "silence")


def commands(value):
    items = {}
    for field in value.split(","):
        key, sep, val = field.partition(":")
        if not sep or not val.strip():
            raise ValueError("Use inline prosody as [[name:value]], with commas between controls.")
        items[key.strip().lower().replace("false_start","false-start")] = val.strip()
    return items


def apply_override(state, key, value, clock, beat):
    label = str(value).strip().lower()
    if key == "pitch" or key == "tone":
        state["pitch"] = finite(label.removesuffix("st"),-12,12,"Pitch")
        state["pitch_authored"] = True
    elif key == "slow":
        state["rate"] *= 1-finite(label.removesuffix("%"),0,90,"Slow percent")/100
    elif key == "pace":
        state["rate"] = finite(label,50,375,"Pace")/39
    elif key in {"rate","syllables"}:
        state["rate"] = finite(label,.4,15,"Syllables/second")
    elif key in {"length","duration"}:
        state["duration"] = finite(ms(value),10,600000,"Duration")
    elif key in {"beats","note"}:
        beats = note_beats(value) if key=="note" else finite(value,.001,128,"Beats")
        state["duration"] = clock.time(beat+beats)-clock.time(beat)
        state["beat_width"] = beats
    elif key in {"emphasis","articulation"}:
        state[key] = finite(label,0,1,key.title())
    elif key in {"gain","dynamics"}:
        state["gain"] = finite(label.removesuffix("db"),-30,18,"Dynamics")
    elif key in {"valence","arousal"}:
        state[key] = finite(label,-1,1,key.title())
    elif key in {"emotion","register"}:
        if label not in REGISTERS:
            raise ValueError("Choose an emotion such as guarded, angry, warm, sad or excited.")
        state["valence"],state["arousal"] = REGISTERS[label]
    elif key == "intonation":
        state[key] = label
        state["pitch_authored"] = True
    elif key in {"breath_before","breath_after"}:
        state[key] = finite(ms(value),0,5000,"Breath timing")
    elif key == "timbre":
        if state.get("locked"):
            raise ValueError("Unlock this character's timbre to add an inline timbre change.")
        current = state["timbre"]
        state["timbre"] = spec(label,(0,0,0))
        state["timbre"]["eq"] = [a+b for a,b in zip(state["timbre"]["eq"],current["eq"])]
        validate_timbre(state["timbre"])
    else:
        raise ValueError(f'Unknown prosody control "{key}".')
    state["precise"] = True
    state["owned"] = set(state.get("owned",())) | set(CONTROL_LANES[key])


def conversation(text, baseline, clock, fills=0., drift=True, false_starts=0., repeats=0.):
    segments = []
    carry = baseline.copy()
    pending = {}
    turn = {}
    position = 0.
    beat = 0.

    def put(words, focus=False):
        nonlocal position, beat
        if not words.strip():
            return
        if not WORD.search(words):
            if segments and segments[-1].kind=="speech":
                segments[-1].text += words.strip()
            return
        state = {**carry,**pending}
        remainder = ""
        if pending and not focus and not pending.get("duration"):
            first = WORD.search(words)
            second = WORD.search(words,first.end()) if first else None
            if second:
                words,remainder = words[:second.start()],words[second.start():]
        state["owned"] = set(carry.get("owned",())) | set(pending.get("owned",()))
        if focus:
            state["owned"].update(("loudness","syllables","rate"))
            state.update(emphasis=.95, precise=True, gain=state["gain"]+1.0, rate=state["rate"]*.9)
        event = speech(words.strip(),state,position,normal=True)
        if state["owned"]:
            mark_source(event,state["owned"],"inline",speech(words.strip(),baseline,position,normal=True))
        segments.append(event)
        position = event.end
        beat += state.get("beat_width",0)
        pending.clear()
        if remainder:
            put(remainder)

    end = 0
    for match in TAG.finditer(text):
        put(text[end:match.start()])
        end = match.end()
        if match[2] is not None:
            put(match[2],True)
            continue
        legacy = match[1] is None
        edits = {match[3].lower():match[4].strip()} if legacy else commands(match[1])
        for key,value in edits.items():
            if key == "tempo":
                clock = clock.at_tempo(beat, value)
            elif key == "swing":
                clock = clock.with_swing(value)
            elif key in {"enter","gap","lead-in","interrupt","backchannel","overlap","interrupt-at"}:
                turn[key] = ms(value)
            elif key in {"pause","rest","breath","hesitation","dramatic","turn"}:
                category = key if key in PAUSES else ("dramatic" if key=="pause" else "rest")
                raw = value.strip().lower().replace("turn-taking","turn")
                if raw in PAUSES:
                    category,length = raw,PAUSES[raw]
                elif key=="rest":
                    amount = note_beats(raw)
                    length = clock.time(beat+amount)-clock.time(beat)
                    beat += amount
                else:
                    length = ms(raw) if raw else PAUSES[category]
                event = silence(position,length,category)
                mark_source(event,("pause","fill","start","end","timing"),"inline")
                segments.append(event)
                position = event.end
            elif key == "filler":
                amount = value.strip().lower()
                if amount not in {"um","uh","erm","mm"}:
                    raise ValueError("Choose the filler um, uh, erm, or mm.")
                put(amount,False)
            elif key == "false-start":
                put(value.rstrip()+" —")
            elif key == "repeat":
                put(value.rstrip()+" — "+value.strip())
            else:
                state = carry if (legacy and key in {"tone","pace"}) or key in {"emotion","register"} else {**carry,**pending}
                apply_override(state,key,value,clock,beat)
                if state is not carry:
                    pending.update(state)
    put(text[end:])
    if not any(event.text for event in segments):
        raise ValueError("Enter spoken dialogue.")
    if len(segments)==1 and not segments[0].sources:
        original = segments[0].text
        words = original.split()
        if len(words)>=5:
            chance = sum((i+1)*ord(c) for i,c in enumerate(original))
            boundary = next((i+1 for i,word in enumerate(words[1:-2],1)
                             if word.endswith((",",":","—"))),2)
            kind = next((kind for i,(kind,amount) in enumerate(
                         (("filler",fills),("false-start",false_starts),("repeat",repeats)))
                         if (chance//(i+1)%101)/101<amount),None)
            if kind:
                segments = []
                position = 0.
                put(" ".join(words[:boundary]))
                if kind=="filler":
                    blank = silence(position,130,"hesitation")
                    segments.append(blank)
                    position = blank.end
                    put(("um","uh")[chance%2])
                elif kind=="false-start":
                    put(words[boundary]+" —")
                else:
                    put(words[boundary]+" "+words[boundary])
                    boundary += 1
                put(" ".join(words[boundary:]))
    if not drift:
        for segment in segments:
            if segment.kind=="speech" and not segment.prescribed:
                segment.rate = [[0, baseline["rate"]],[1,baseline["rate"]]]
                for syllable in segment.syllables:
                    syllable["rate"] = baseline["rate"]
    return compiled("conversation",segments,turn,text,baseline)


def musical(source, baseline, bpm):
    try:
        spec_data = strict_json(source)
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid sequencer JSON at line {error.lineno}: {error.msg}") from error
    if not isinstance(spec_data,dict) or not isinstance(spec_data.get("segments"),list):
        raise ValueError("Sequencer JSON needs a segments list.")
    clock = Clock(spec_data.get("bpm",bpm),spec_data.get("tempo",()),spec_data.get("swing",.5))
    beat = 0.
    segments = []
    for item in spec_data["segments"]:
        if not isinstance(item,dict):
            raise ValueError("Each sequencer segment needs a JSON object.")
        start = finite(item.get("start_beat",beat),0,100000,"Start beat")
        if start < beat-1e-6:
            raise ValueError("Overlapping segments in a single voice are unsupported. Use separate speaker takes.")
        if start>beat:
            rest = silence(clock.time(beat),clock.time(start)-clock.time(beat),"rest")
            mark_source(rest,("pause","fill","start","end","timing"),"sequencer")
            segments.append(rest)
        position = clock.time(start)
        amount = note_beats(item["rest"] if "rest" in item else item["note"]) if (
            "rest" in item or "note" in item) else finite(item.get("beats",1),.001,128,"Beats")
        beat = start+amount
        duration = clock.time(beat)-position
        if "rest" in item:
            rest = silence(position,duration,item.get("pause","rest"))
            mark_source(rest,("pause","fill","start","end","timing"),"sequencer")
            segments.append(rest)
            continue
        text = str(item.get("text","")).strip()
        if not text:
            raise ValueError("A sequencer note needs text.")
        state = baseline.copy()
        for key in ("pitch","dynamics","articulation","emphasis","rate","intonation","timbre","emotion","breath_before","breath_after"):
            if key in item and not isinstance(item[key],list):
                apply_override(state,key,item[key],clock,start)
        state["duration"] = duration
        segment = speech(text,state,position,normal=False)
        for lane in ("pitch","loudness","rate","phonemes","syllables"):
            if isinstance(item.get(lane),list):
                setattr(segment,lane,item[lane])
                if lane=="syllables":
                    for mark in segment.syllables:
                        mark.setdefault("split","sequenced")
        segment.pitch_authored |= isinstance(item.get("pitch"),list)
        owned = set(state.get("owned",())) | {"start","end","timing"} | {
            lane for lane in ("pitch","loudness","rate","phonemes","syllables") if isinstance(item.get(lane),list)}
        mark_source(segment,owned,"sequencer",speech(text,baseline,position,normal=False))
        segments.append(segment)
    turn = spec_data.get("turn",{})
    if not isinstance(turn,dict):
        raise ValueError("Turn timing needs an object.")
    return compiled("musical",segments,{key:ms(value) for key,value in turn.items()},source,baseline)


def decode(value, *, check=True):
    data = strict_json(value) if isinstance(value,str) else deepcopy(value)
    if not isinstance(data,dict) or not isinstance(data.get("segments"),list):
        raise ValueError("Use a Lightek utterance graph document.")
    legacy = data.get("schema")=="lightek.utterance/1" and "schema_version" not in data
    if legacy or (data.get("schema")==SCHEMA and type(data.get("schema_version")) is int and data["schema_version"]==2):
        data.update(schema=SCHEMA,schema_version=SCHEMA_VERSION)
    if data.get("schema")!=SCHEMA or type(data.get("schema_version")) is not int or data["schema_version"]!=SCHEMA_VERSION:
        raise ValueError(f"Unsupported utterance schema or version. Use {SCHEMA} v{SCHEMA_VERSION}.")
    segs=[]
    for i,event in enumerate(data["segments"],1):
        if not isinstance(event,dict):
            raise ValueError("Each segment needs a JSON object.")
        if legacy:
            event.setdefault("id",f"s{i:04d}")
            if event.get("kind")=="pause":
                event.setdefault("fill","breath-noise" if event.get("pause")=="breath" else "silence")
            for mark in event.get("syllables",[]):
                mark.setdefault("split","estimated")
        segs.append(Segment(**event))
    data["segments"]=segs
    graph=Graph(**data)
    return validate(graph) if check else graph


def graph_number(value,lo,hi,label):
    if type(value) not in {int,float}:
        raise ValueError(f"{label} must be a JSON number.")
    return finite(value,lo,hi,label)


def check_fields(value,allowed,description):
    if not isinstance(value,dict):
        raise ValueError(f"{description} must be an object.")
    unknown=set(value)-set(allowed.split())
    if unknown:
        raise ValueError(f"Unknown {description} fields: "+", ".join(sorted(unknown)))


def check_chain(chain,description):
    if not isinstance(chain,list) or not chain:
        raise ValueError(f"Invalid precedence history for {description}.")
    ranks=[]
    for item in chain:
        check_fields(item,"source value","history entry")
        if "value" not in item or item.get("source") not in OWNERS:
            raise ValueError(f"Invalid precedence history for {description}.")
        ranks.append(OWNERS.index(item["source"]))
    if ranks!=sorted(set(ranks)):
        raise ValueError(f"Invalid precedence history for {description}.")


def validate(graph):
    if graph.dialect not in {"conversation","musical"}:
        raise ValueError("Unknown utterance dialect.")
    if not isinstance(graph.source,dict) or (graph.source and
            (set(graph.source)!={"dialect","text"} or graph.source["dialect"]!=graph.dialect
             or not isinstance(graph.source["text"],str))):
        raise ValueError("Source must preserve the input dialect and its original text.")
    if not isinstance(graph.mastering,dict) or (graph.mastering and set(graph.mastering)!={"lufs","true_peak"}):
        raise ValueError("Mastering requires lufs and true_peak.")
    if graph.mastering:
        graph_number(graph.mastering["lufs"],-40,-8,"Integrated loudness target")
        graph_number(graph.mastering["true_peak"],-9,-.1,"True peak ceiling")
    if not isinstance(graph.extensions,dict):
        raise ValueError("Extensions must be a JSON object.")
    if not isinstance(graph.take_ref,dict) or (graph.take_ref and
            (set(graph.take_ref)!={"take_id","revision_id"} or
             any(not isinstance(value,str) or not value for value in graph.take_ref.values()))):
        raise ValueError("Take reference requires take_id and revision_id.")
    ids=set()
    end = 0.
    if not any(segment.text.strip() for segment in graph.segments):
        raise ValueError("The graph needs spoken dialogue.")
    for event in graph.segments:
        if not isinstance(event.id,str) or not event.id or event.id in ids:
            raise ValueError("Every segment needs a unique id.")
        ids.add(event.id)
        if event.timing not in {"fixed","predicted"}:
            raise ValueError("Timing must be fixed or predicted.")
        for lane, chain in event.sources.items():
            if lane not in LANES:
                raise ValueError(f"Unknown source lane {lane}.")
            check_chain(chain,lane)
        event.start = graph_number(event.start,end,2100000,"Segment start")
        event.end = graph_number(event.end,event.start,2100000,"Segment end")
        end = event.end
        if event.kind=="pause":
            if event.pause not in PAUSES or event.text or event.fill not in {"silence","breath-noise"}:
                raise ValueError("A pause needs a valid pause type and empty text.")
            continue
        if event.kind!="speech" or not event.text.strip() or event.end<=event.start:
            raise ValueError("A speech segment needs text and positive duration.")
        check_fields(event.timbre,"preset formant eq phonation gain color","timbre")
        check_fields(event.expression,"breathiness tension","expression")
        check_fields(event.breath,"before after","breath")
        validate_timbre(event.timbre)
        graph_number(event.timbre.get("formant",0),-12,12,"Formant shift")
        graph_number(event.timbre.get("gain",0),-36,24,"Timbre gain")
        for band in event.timbre["eq"]:
            graph_number(band,-36,36,"EQ gain")
        graph_number(event.articulation,0,1,"Articulation")
        graph_number(event.expression.get("breathiness",0),0,1,"Breathiness")
        graph_number(event.expression.get("tension",0),-1,1,"Tension")
        for value in event.breath.values():
            graph_number(value,0,5000,"Breath")
        for lane,lower,upper in ((event.pitch,-18,18),(event.loudness,-40,24),(event.rate,.1,18)):
            if not lane:
                raise ValueError("Pitch, loudness and rate need at least one lane point.")
            last = 0
            for fraction, value in lane:
                last = graph_number(fraction,last,1,"Lane position")
                graph_number(value,lower,upper,"Lane value")
        for mark in event.syllables:
            check_fields(mark,"word label onset word_index start end emphasis articulation rate split pitch_offset gain_db","syllable")
            if mark.get("split","estimated") not in {"estimated","corrected","sequenced"}:
                raise ValueError("Syllable split origin must be estimated, corrected or sequenced.")
            graph_number(mark["emphasis"],0,1,"Syllable emphasis")
            if "articulation" in mark:
                graph_number(mark["articulation"],0,1,"Syllable articulation")
            if "rate" in mark:
                graph_number(mark["rate"],.1,18,"Syllable rate")
            if "start" in mark and "end" in mark:
                a=graph_number(mark["start"],0,event.end-event.start+.001,"Syllable start")
                graph_number(mark["end"],a,event.end-event.start+.001,"Syllable end")
            graph_number(mark.get("pitch_offset",0),-12,12,"Syllable pitch")
            graph_number(mark.get("gain_db",0),-30,18,"Syllable gain")
        for mark in event.phonemes:
            check_fields(mark,"symbol start end source word","phoneme")
            if not isinstance(mark.get("symbol"),str) or not mark["symbol"].strip():
                raise ValueError("Each phoneme needs a symbol.")
            a = graph_number(mark["start"],0,event.end-event.start+.001,"Phone start")
            graph_number(mark["end"],a,event.end-event.start+.001,"Phone end")
    turn_fields={"enter","gap","lead-in","interrupt","backchannel","overlap","interrupt-at"}
    for field_name,chain in graph.turn_sources.items():
        if field_name not in turn_fields:
            raise ValueError(f"Unknown turn history field {field_name}.")
        check_chain(chain,field_name)
    for field_name,value in graph.turn.items():
        if field_name not in turn_fields:
            raise ValueError("Unknown turn timing control " + field_name)
        graph_number(value,-600000,600000,field_name)
    return graph


def word_groups(event):
    groups=[]
    for mark in event.syllables:
        index=mark.get("word_index")
        if not groups or groups[-1][-1].get("word_index")!=index or groups[-1][-1]["word"]!=mark["word"]:
            groups.append([])
        groups[-1].append(mark)
    return groups


def sample_curve(points, x):
    x0,y0=points[0]
    for x1,y1 in points[1:]:
        if x<=x1:
            return y0+(y1-y0)*max(0,(x-x0)/(x1-x0)) if x1>x0 else y1
        x0,y0=x1,y1
    return points[-1][1]


def correct_split(event, word_index, labels):
    labels = [token.strip() for token in labels.split("|")]
    if not 1<=len(labels)<=20 or any(not label for label in labels):
        raise ValueError("Separate the syllables with |, for example re|al|ly.")
    group=word_groups(event)[word_index]
    duration=event.end-event.start
    first,last=group[0]["start"],min(duration,group[-1]["end"])
    span=last-first
    if span<=.001:
        raise ValueError("This word has no syllable timing to reflow.")
    weights=[max(1,len(label)) for label in labels]
    count=sum(weights)
    old_lengths=[max(1,len(mark["label"])) for mark in group]
    old_char=0
    mapping=[(first,first)]
    for mark,weight in zip(group,old_lengths):
        old_char+=weight
        mapping.append((min(last,mark["end"]),first+span*old_char/sum(old_lengths)))
    marks=[]
    position=first
    for label,weight in zip(labels,weights):
        end=position+span*weight/count
        sample=sample_curve([(new,old) for old,new in mapping],(position+end)/2)
        prior=next((m for m in group if m["start"]<=sample<m["end"]),group[-1])
        marks.append({**prior,"label":label,"start":position,"end":min(last,end),
                      "split":"corrected","word_index":prior.get("word_index",word_index)})
        position=end
    start=event.syllables.index(group[0])
    event.syllables[start:start+len(group)]=marks
    for index,mark in enumerate(event.syllables):
        mark["onset"]=index
    for lane in ("pitch","rate"):
        points=getattr(event,lane)
        moved={sample_curve(mapping,x*duration)/duration if first<x*duration<last else x:y for x,y in points}
        for mark in marks:
            for point in (mark["start"],(mark["start"]+mark["end"])/2,mark["end"]):
                original=sample_curve([(new,old) for old,new in mapping],point)/duration
                moved.setdefault(max(0.,min(1.,point/duration)),sample_curve(points,original))
        setattr(event,lane,[[x,value] for x,value in sorted(moved.items())])
