#!/usr/bin/env python3
"""Build the hand-authored Gatekeeper terminal engraving. Pillow is build-only."""
from PIL import Image, ImageDraw
from pathlib import Path
import argparse
# Paths traced by hand from the approved Gatekeeper portrait. Each row is a
# cubic chain: (x,y), followed by groups of control/control/end points.
# Bright shoulders, hood and crest outrank the blue secondary fabric folds.
INK={'shadow':(28,78,144),'fold':(61,129,218),'edge':(106,181,247),'silver':(188,214,237),'eye':(230,248,255)}
paths=[]
def curve(kind,width,*pts):
    paths.append((kind,width,pts))
# Hood: outer sheath, inner dark opening, internal fabric edge.
curve('edge',1.45,(431,326),(457,183),(535,81),(599,79),(671,82),(708,217),(740,331))
curve('fold',1.0,(455,332),(476,208),(544,111),(599,100),(649,109),(686,212),(715,330))
curve('edge',1.5,(464,338),(518,272),(532,180),(592,155),(647,155),(671,236),(710,333))
curve('edge',1.4,(464,338),(478,392),(522,412),(599,426),(662,426),(700,388),(710,333))
curve('fold',1.0,(432,326),(423,380),(486,412),(529,418))
curve('fold',1.0,(740,331),(755,377),(721,406),(672,419))
curve('shadow',.85,(514,245),(524,205),(546,180),(566,170))
curve('shadow',.85,(648,181),(673,214),(691,255),(701,286))
# Deliberate luminous eyes: clean strokes, no facial features.
curve('eye',1.65,(559,229),(571,232),(580,238),(588,244))
curve('eye',1.65,(621,244),(635,237),(643,230),(653,229))
# Shoulders and external silhouette all the way to the kneeling robe.
curve('edge',1.45,(432,326),(345,361),(331,432),(342,528),(287,596),(288,706),(305,788),(273,860),(276,976),(241,1070),(210,1133),(100,1188),(32,1255),(108,1290),(242,1300),(359,1265))
curve('edge',1.45,(738,331),(836,337),(911,393),(943,516),(966,579),(932,626),(920,704),(935,763),(959,875),(940,979),(967,1101),(1055,1168),(1155,1236),(1181,1269),(1080,1295),(920,1264))
# Layered collar and fabric cowl
curve('edge',1.6,(357,448),(438,399),(522,447),(599,458),(666,454),(732,408),(792,375))
curve('fold',1.35,(347,469),(418,504),(529,510),(603,489),(671,470),(731,441),(790,403))
curve('edge',1.55,(342,507),(423,556),(516,557),(595,568),(661,566),(721,525),(777,470))
curve('fold',1.1,(325,535),(402,574),(470,588),(552,588),(621,589),(679,558),(735,530))
curve('fold',1.0,(419,432),(472,458),(490,464),(522,469))
curve('shadow',.9,(675,478),(706,463),(739,447),(760,432))
# Leading arm and sleeve
curve('edge',1.4,(315,603),(356,546),(437,561),(493,608),(528,625),(548,644),(575,659))
curve('fold',1.15,(306,644),(352,605),(401,605),(450,630),(474,642),(507,653),(544,675))
curve('edge',1.45,(300,728),(337,680),(402,655),(473,667),(519,675),(547,692),(566,715))
curve('fold',1.05,(314,763),(351,716),(393,701),(430,702))
curve('shadow',.95,(326,785),(348,753),(364,742),(383,733))
# Hand resting across knee.
curve('silver',1.05,(535,674),(568,665),(589,683),(610,717),(626,747),(632,761),(628,780))
curve('fold',1.05,(554,690),(571,720),(579,751),(586,777),(590,789),(602,794),(609,784))
curve('fold',.9,(575,709),(592,734),(600,760),(602,780))
# Visible knee and draped lower robe.
curve('edge',1.5,(445,703),(390,715),(350,783),(353,877),(358,960),(414,1022),(458,1038))
curve('fold',1.1,(418,735),(394,771),(386,827),(395,905),(404,951),(435,999),(467,1015))
curve('fold',1.1,(366,862),(323,954),(334,1031),(277,1127),(234,1192),(173,1239),(117,1256))
curve('edge',1.35,(458,1038),(423,1095),(421,1141),(438,1193),(456,1231),(474,1265),(493,1271))
curve('fold',1.1,(476,761),(506,843),(491,942),(532,1046),(574,1156),(567,1223),(613,1275))
curve('edge',1.35,(600,802),(646,830),(683,876),(722,945),(752,1025),(737,1100),(684,1158))
curve('fold',1.05,(626,844),(689,933),(701,1017),(682,1077),(658,1123),(648,1207),(694,1258))
curve('shadow',1.0,(584,879),(623,940),(608,1026),(590,1089))
curve('fold',1.05,(921,738),(899,828),(900,924),(930,1027),(946,1115),(1009,1182),(1082,1228))
curve('edge',1.35,(359,1265),(402,1291),(463,1293),(510,1278),(588,1292),(657,1294),(731,1272),(798,1281),(867,1293),(920,1264))
# Staff and hand. Separate straight, silver/blue strokes with ornament and crest.
curve('silver',1.35,(766,122),(766,189),(772,247),(773,298))
curve('silver',1.35,(796,122),(795,181),(799,242),(798,296))
curve('silver',1.35,(772,390),(775,642),(779,948),(779,1248))
curve('silver',1.35,(798,390),(800,654),(802,957),(803,1248))
curve('fold',1.0,(785,419),(811,472),(759,514),(785,563),(813,613),(764,654),(788,707),(810,763),(765,806),(791,856),(819,931),(764,990),(791,1049),(819,1112),(766,1185),(792,1232))
for yy in [151,493,950,1248]:
    curve('silver',1.2,(766,yy),(777,yy-3),(791,yy-3),(804,yy))
    curve('silver',1.0,(766,yy+11),(777,yy+9),(791,yy+9),(804,yy+11))
# Silver L crowned by a lightning diagonal, based on the approved staff crest.
curve('silver',1.55,(756,35),(765,37),(774,38),(784,37),(782,61),(781,80),(780,98),(798,96),(810,88),(821,78),(821,99),(821,110),(818,118),(799,124),(773,126),(751,117),(754,90),(754,59),(756,35))
curve('edge',1.4,(839,5),(826,24),(807,42),(789,56),(801,54),(811,51),(823,46),(811,65),(799,84),(788,100))
# Grip at the staff, with cuff and fingers.
curve('edge',1.45,(750,308),(770,289),(805,286),(824,310),(845,336),(829,377),(800,388),(780,393),(764,386),(754,371))
for yy in [320,339,358]:
    curve('fold',1.0,(758,yy),(771,yy-4),(788,yy-5),(808,yy+1))
curve('fold',1.3,(823,365),(854,395),(848,429),(829,459))
curve('edge',1.4,(847,410),(891,465),(921,548),(921,630))
curve('fold',1.1,(835,441),(867,510),(881,571),(887,635),(890,680),(893,700),(904,721))

def sample_chain(pts):
    p0=pts[0]
    assert (len(pts)-1)%3==0,len(pts)
    out=[p0]
    for i in range(1,len(pts),3):
        p1,p2,p3=pts[i:i+3]
        for j in range(1,36):
            t=j/35;u=1-t
            out.append(tuple(u**3*p0[k]+3*u*u*t*p1[k]+3*u*t*t*p2[k]+t**3*p3[k] for k in (0,1)))
        p0=p3
    return out

def raster(w,h,crop):
    W,H=w*2,h*4; S=6
    x0,y0,x1,y1=crop
    scale=min((W-4)/(x1-x0),(H-4)/(y1-y0)); ox=(W-(x1-x0)*scale)/2;oy=(H-(y1-y0)*scale)/2
    # Separate masks; cell palettes choose the strongest meaningful stroke.
    masks={k:Image.new('L',(W*S,H*S)) for k in INK}
    for k,width,pts in paths:
        q=[((x-x0)*scale*S+ox*S,(y-y0)*scale*S+oy*S) for x,y in sample_chain(pts)]
        ImageDraw.Draw(masks[k]).line(q,fill=255,width=max(1,round(width*S)),joint='curve')
    return {k:m.resize((W,H),Image.Resampling.LANCZOS) for k,m in masks.items()}

bits=[(0,0,1),(0,1,2),(0,2,4),(0,3,64),(1,0,8),(1,1,16),(1,2,32),(1,3,128)]
def glyphs(w,h,crop):
    ms=raster(w,h,crop); rows=[]
    for y in range(h):
        row=[]
        for x in range(w):
            code=0; weights={k:0 for k in INK}
            for dx,dy,b in bits:
                px,py=x*2+dx,y*4+dy
                vals={k:m.getpixel((px,py)) for k,m in ms.items()}
                if max(vals.values())>=90:
                    code|=b
                    for k,v in vals.items():weights[k]+=v if v>=90 else 0
            # Prefer a luminous eye to adjacent hood strokes; otherwise balance the color.
            color='eye' if weights['eye'] else max(weights,key=weights.get)
            row.append((chr(0x2800+code) if code else ' ',color))
        rows.append(row)
    return rows

variants={'compact':glyphs(29,16,(265,-5,1000,795)),'full':glyphs(40,22,(0,-12,1200,1320))}

# xterm 256-color palette, selected to preserve the sapphire/silver hierarchy.
PALETTE = {"shadow":25, "fold":69, "edge":75, "silver":153, "eye":231}
RESET = "\x1b[0m"

def ansi_rows(glyph_rows, mode):
    result = []
    for row in glyph_rows:
        output = []
        previous = None
        for glyph, color in row:
            # The engraving and surrounding panel share one uninterrupted dark background.
            color = color if glyph != " " else "shadow"
            if previous != color:
                if mode == 256:
                    output.append(f"\x1b[38;5;{PALETTE[color]};48;5;233m")
                else:
                    r,g,b=INK[color]
                    output.append(f"\x1b[38;2;{r};{g};{b};48;2;18;18;18m")
                previous = color
            output.append(glyph)
        result.append("".join(output)+RESET)
    return "\n".join(result)+"\n"

def main():
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=root/"lib/lightek/brand")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for name, rows in variants.items():
        for mode in (24,256):
            (args.out/f"guardian-panel-{name}-{mode}.ansi").write_text(ansi_rows(rows,mode), encoding="utf-8")

if __name__ == "__main__":
    main()
