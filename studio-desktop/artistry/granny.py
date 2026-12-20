"""Granny: original hand-authored contours and pigment studies for The Island That Dreamed.
Not a morph of the legacy human template. All surfaces are in character coordinates.
"""
import math,random
def linear(coords,*stops):return {"kind":"linear","coords":list(coords),"stops":[list(s) for s in stops]}
def radial(coords,*stops):return {"kind":"radial","coords":list(coords),"stops":[list(s) for s in stops]}
def L(x,y,a,b,*colors):return linear((x,y,a,b),*((i/(len(colors)-1),c) for i,c in enumerate(colors)))
def R(x,y,a,b,*colors):return radial((x,y,a,b),*((i/(len(colors)-1),c) for i,c in enumerate(colors)))
def ellipse(x,y,rx,ry):
    k=.55228475
    return f"M{x+rx:.2f} {y:.2f} C{x+rx:.2f} {y+k*ry:.2f} {x+k*rx:.2f} {y+ry:.2f} {x:.2f} {y+ry:.2f} C{x-k*rx:.2f} {y+ry:.2f} {x-rx:.2f} {y+k*ry:.2f} {x-rx:.2f} {y:.2f} C{x-rx:.2f} {y-k*ry:.2f} {x-k*rx:.2f} {y-ry:.2f} {x:.2f} {y-ry:.2f} C{x+k*rx:.2f} {y-ry:.2f} {x+rx:.2f} {y-k*ry:.2f} {x+rx:.2f} {y:.2f} Z"
class Surface:
    def __init__(self,ls,id,name,parent,pivot,z,depth):
        self.data={"id":id,"name":name,"parent":parent,"pivot":list(pivot),"z":z,"depth":depth,"offset":[0,0],"scale":[1,1],"rotation":0,"shapes":[]};ls.append(self.data)
    def p(self,id,d,fill=None,stroke=None,width=1,opacity=1):
        s={"id":id,"d":d}
        if fill is not None:s["fill"]=fill
        if stroke:s.update(stroke=stroke,width=width)
        if opacity!=1:s["opacity"]=opacity
        self.data["shapes"].append(s);return self
    def e(self,id,x,y,rx,ry,fill,stroke=None,width=1,opacity=1):return self.p(id,ellipse(x,y,rx,ry),fill,stroke,width,opacity)
    def line(self,id,d,stroke,width=1,opacity=1):return self.p(id,d,None,stroke,width,opacity)
def build():
    ls=[]
    # Pigments chosen for reflected dawn light on brown skin.
    skin="#945231";dark="#432730";shade="#693b35";mid="#a65c37";hot="#d79155";gold="#e6ba76";rim="#f0c487";cloth="#21605e";deep="#123b43";light="#4e8a77"
    # Far leg and sandals, with fully drawn ankle and toes, not geometric blocks.
    for side,x,z in (("r",491,0),("l",353,1)):
        thigh=Surface(ls,"thigh_"+side,"Thigh "+side,"body",(x,876),z-.5,.28)
        thigh.p("thigh",f"M{x-60} 876 Q{x+2} 850 {x+56} 876 C{x+51} 973 {x+52} 1051 {x+42} 1136 Q{x+3} 1156 {x-38} 1134 C{x-40} 1034 {x-58} 935 {x-60} 876 Z",L(x-53,886,x+54,1110,hot,mid,shade,dark))
        leg=Surface(ls,"shin_"+side,"Calf and ankle "+side,"thigh_"+side,(x,1120),z,.29)
        leg.p("calf",f"M{x-42} 1114 Q{x+13} 1101 {x+45} 1121 C{x+52} 1170 {x+26} 1246 {x+25} 1301 Q{x+31} 1321 {x+18} 1343 L{x-32} 1342 Q{x-30} 1325 {x-34} 1308 C{x-29} 1253 {x-53} 1170 {x-42} 1114 Z",L(x-45,1160,x+45,1190,hot,mid,shade,dark))
        leg.line("ankle",f"M{x-27} 1307 Q{x-13} 1301 {x+6} 1307",shade,2,.7)
        foot=Surface(ls,"foot_"+side,"Foot and leather sandal "+side,"shin_"+side,(x,1324),z+1,.4)
        foot.p("foot",f"M{x-30} 1317 Q{x-9} 1326 {x+22} 1317 C{x+31} 1336 {x+48} 1351 {x+73} 1361 Q{x+88} 1369 {x+78} 1380 C{x+63} 1390 {x-8} 1384 {x-39} 1381 Q{x-49} 1365 {x-30} 1317 Z",L(x-20,1325,x+43,1387,hot,mid,shade))
        foot.p("sole",f"M{x-44} 1375 C{x-20} 1384 {x+39} 1383 {x+82} 1373 L{x+83} 1384 Q{x+20} 1400 {x-44} 1385 Z","#322b30")
        foot.p("strap",f"M{x+15} 1342 Q{x+35} 1345 {x+48} 1359 Q{x+28} 1369 {x+20} 1382 L{x+6} 1381 Q{x+13} 1359 {x+15} 1342 Z",L(x+10,1340,x+44,1380,"#c09a5e","#735238","#49322d"))
        foot.line("stitch",f"M{x+18} 1346 Q{x+34} 1350 {x+43} 1358",gold,1.5,.8)
        for i in range(3):foot.line("toe"+str(i),f"M{x+48+i*9} {1362+i*2} Q{x+52+i*9} {1366+i*2} {x+52+i*9} {1371+i}",shade,1.1,.45)
    # Main skirt: angular painterly folds, hem, printed woven border.
    skirt=Surface(ls,"skirt","Indigo cotton skirt","body",(420,864),4,.36)
    skirt.p("silhouette","M284 851 C342 827 494 822 542 855 C566 968 580 1083 615 1253 Q537 1288 427 1275 Q317 1298 225 1260 C261 1147 268 1019 284 851 Z",L(229,950,614,1030,"#24484b","#36786d","#2b605f","#183d49","#0d2635"))
    skirt.p("left-fold","M294 870 Q320 945 295 1071 Q273 1193 252 1264 L311 1276 Q342 1044 338 875 Z",L(255,1020,341,1040,"#68a185","#306a61","#173e49"),opacity=.85)
    skirt.p("center-fold","M389 875 Q377 1030 357 1199 L349 1280 Q393 1267 427 1275 Q445 1053 422 891 Z",L(350,1170,428,1140,"#254e53","#508a76","#2a5f60","#163745"))
    skirt.p("right-fold","M486 870 Q500 986 503 1101 Q513 1208 555 1273 L615 1253 Q545 1111 535 872 Z",L(479,1000,615,1180,"#3c7e70","#1f5057","#152f40"))
    for i,(x,y) in enumerate([(337,921),(365,927),(462,911),(510,917)]):skirt.line("pleat"+str(i),f"M{x} {y} Q{x-7} {y+100} {x-19} {y+220}","#153e47",3,.6)
    skirt.line("hem","M234 1246 Q314 1278 427 1257 Q523 1275 606 1239","#c9a269",3,.64)
    skirt.line("hem2","M230 1253 Q318 1284 427 1265 Q529 1281 610 1248","#8d774e",1.5,.9)
    # Neck with visible trapezius and shape transitions, anchored to top of body.
    neck=Surface(ls,"neck","Neck and collarbone","body",(430,547),6,.55)
    neck.p("neck","M361 472 C374 509 360 543 333 564 Q369 615 427 626 Q490 607 519 560 C482 541 479 517 490 476 Z",L(344,536,503,578,"#bd7849","#b56d43","#96502f","#633337","#49252c"))
    neck.p("throat","M391 497 C409 532 414 567 400 599 Q423 610 444 601 C427 555 444 521 465 500 Z",R(425,544,68,90,"#c88451","#965030","#7b3f30"),opacity=.78)
    neck.line("tendon","M370 519 Q383 562 405 587",shade,3,.7)
    neck.line("fold1","M387 551 Q410 560 445 554",shade,2.8,.62)
    neck.line("fold2","M383 565 Q411 576 452 566",shade,2.2,.55)
    neck.line("light","M387 573 Q408 578 433 576",hot,1.8,.8)
    # Back sleeve and arm pieces, arms have distinct contours and pivots.
    upper_r=Surface(ls,"arm_r","Right upper arm and sleeve","body",(548,640),7,.32)
    upper_r.p("sleeve","M518 590 C572 570 613 603 629 657 Q648 708 650 757 Q603 782 555 766 L532 685 Z",L(520,620,651,729,"#568d79","#2c6e65","#24525b","#123c48"))
    upper_r.p("sleeve-fold","M566 610 Q581 669 570 728 L598 762 Q622 739 616 708 Z",L(570,625,619,750,"#397467","#193e50"),opacity=.9)
    upper_r.line("hem","M558 757 Q609 777 646 749","#d5b982",2,.64)
    upper_r.p("arm","M566 759 Q603 783 642 753 C648 784 650 812 643 836 Q621 854 595 836 C591 811 583 781 566 759 Z",L(575,776,643,834,hot,mid,shade,dark))
    fore_r=Surface(ls,"forearm_r","Right forearm","arm_r",(625,831),9,.48)
    fore_r.p("forearm","M597 817 C615 803 643 810 648 835 C645 889 627 935 605 975 Q583 991 565 968 C576 920 583 856 597 817 Z",L(576,860,644,913,hot,mid,shade,dark))
    fore_r.p("highlight","M598 832 Q605 868 582 940 Q576 955 575 963 Q602 927 614 873 Q622 836 610 827 Z",R(602,873,27,95,hot,mid),opacity=.74)
    fore_r.line("elbow","M597 834 Q618 840 634 831",shade,2.2,.8)
    hand_r=Surface(ls,"hand_r","Right hand","forearm_r",(586,970),13,.56)
    hand_r.p("hand","M569 957 Q590 951 607 970 C613 991 604 1010 600 1032 Q598 1046 591 1043 L588 1029 Q584 1054 575 1051 Q572 1046 573 1032 Q564 1053 557 1044 L557 1027 Q548 1042 542 1033 L549 1007 Q535 1017 533 1009 Q533 1004 547 985 Z",L(550,971,601,1039,hot,mid,shade,dark))
    for i,d in enumerate(["M557 998 Q571 992 579 998","M557 1027 Q560 1011 568 1004","M573 1032 Q574 1014 581 1009","M588 1029 Q589 1014 596 1008","M548 1009 Q549 999 554 994"]):hand_r.line("knuckle"+str(i),d,shade,1.6,.8)
    # Bodice, intersected with upper arm contours on purpose at sewn seams.
    body=Surface(ls,"body","Cotton blouse and torso","root",(420,855),10,.5)
    body.p("blouse","M333 555 Q366 575 421 605 Q482 579 520 555 C565 569 590 583 609 619 L563 721 C545 764 555 810 557 859 Q500 890 421 881 Q341 896 279 862 C294 807 288 758 277 712 L235 623 Q271 576 333 555 Z",L(263,585,566,822,"#76a78b","#34766b","#2b665f","#214f55","#133b49"))
    body.p("chest_light","M339 578 Q372 624 406 627 Q374 692 350 733 Q313 733 291 705 Q303 632 339 578 Z",R(338,648,79,104,"#70a28b","#4c9079","#377569"),opacity=.8)
    body.p("chest_shadow","M487 575 Q515 594 551 613 L538 693 Q530 752 544 842 Q506 853 471 846 Q466 781 453 729 Q486 661 487 575 Z",L(469,586,548,817,"#3a786e","#245a5c","#17444d"),opacity=.9)
    body.p("neckline","M332 555 Q370 569 422 608 Q479 573 519 555 L523 575 Q478 603 424 645 Q371 604 328 574 Z",L(332,554,521,622,"#ddb67c","#b58b5c","#6c654f"))
    body.line("neckbinding","M333 573 Q381 601 425 640 Q474 603 520 573","#eac38a",2,.85)
    body.p("placket","M422 643 L436 642 Q441 739 445 873 L425 878 Q427 740 422 643 Z",L(418,652,451,653,"#37756a","#276067","#18434c"))
    for i in range(5):
        cy=662+i*39;body.e("button"+str(i),432+i*1.3,cy,4.6,5.2,L(429,cy-4,436,cy+4,"#e8c58a","#a67847","#613d34"))
    for i,d in enumerate(["M294 726 Q337 740 377 725","M466 726 Q500 729 543 711","M300 799 Q355 824 395 810","M449 816 Q490 824 537 789","M303 856 Q341 867 382 852","M460 854 Q498 861 540 846"]):
        body.line("fold"+str(i),d,"#173f4a",4,.56)
        body.line("foldlight"+str(i),d,"#81ad92",1.1,.35)
    # Hand-stamped botanical emblems, not tiled asset texture.
    for i,(x,y) in enumerate([(317,665),(355,689),(302,753),(369,766),(342,835),(503,667),(519,738),(475,787),(508,850)]):
        body.line("stem"+str(i),f"M{x-6} {y+13} Q{x+1} {y+1} {x+12} {y-10}","#c5b67f",1.4,.58)
        body.p("leaf"+str(i),f"M{x+1} {y+5} Q{x-17} {y-1} {x-11} {y-6} Q{x-2} {y-8} {x+1} {y+5} M{x+7} {y-3} Q{x+25} {y-7} {x+17} {y+2} Q{x+10} {y+6} {x+7} {y-3}","#b2bb83",opacity=.45)
        body.e("flower"+str(i),x+12,y-10,3,3,"#e7bd83",opacity=.6)
    upper_l=Surface(ls,"arm_l","Left upper arm and sleeve","body",(269,642),11,.61)
    upper_l.p("sleeve","M333 555 C294 556 250 587 228 626 C209 666 202 720 203 754 Q247 787 293 762 L304 680 Z",L(218,624,325,719,"#83ad8f","#4f8b78","#2b6b63","#16424a"))
    upper_l.p("sleevefold","M266 586 Q242 645 235 713 L243 765 Q272 756 284 721 Q278 654 298 584 Z",L(241,625,289,755,"#508c78","#34716b","#1b4852"))
    upper_l.line("hem","M207 747 Q251 774 292 754","#ddc18a",2.3,.8)
    upper_l.p("arm","M211 760 Q248 784 288 762 C290 792 278 827 266 853 Q239 862 219 842 C216 808 207 789 211 760 Z",L(212,782,288,837,hot,mid,shade,dark))
    fore_l=Surface(ls,"forearm_l","Left forearm","arm_l",(245,841),12,.66)
    fore_l.p("arm","M220 826 Q246 816 268 843 C276 877 285 921 310 960 Q307 985 281 994 C254 960 232 920 222 887 Q215 855 220 826 Z",L(229,834,304,982,hot,mid,shade,dark))
    fore_l.p("light","M226 848 Q229 893 257 940 L283 971 Q252 923 245 883 Q239 857 226 848 Z",R(236,876,43,104,hot,mid),opacity=.75)
    fore_l.line("fold","M227 845 Q247 853 261 845",shade,2.5,.75)
    hand_l=Surface(ls,"hand_l","Left hand","forearm_l",(293,967),14,.7)
    hand_l.p("hand","M279 954 Q292 950 307 958 Q318 971 325 987 L344 1010 Q351 1021 343 1025 L326 1013 L339 1040 Q343 1055 334 1056 L319 1035 Q328 1062 318 1066 L302 1040 Q311 1066 302 1070 Q297 1070 282 1037 Q269 1010 274 990 Z",L(276,973,339,1061,hot,mid,shade,dark))
    for i,d in enumerate(["M284 986 Q304 982 315 993","M281 1002 Q300 995 312 1007","M293 1027 Q300 1033 302 1040","M311 1028 Q314 1033 319 1035","M323 1005 Q325 1010 326 1013"]):hand_l.line("knuckle"+str(i),d,shade,1.9,.8)
    for i,(x,y) in enumerate([(300,1057),(318,1054),(335,1046),(343,1020)]):hand_l.e("nail"+str(i),x,y,2.3,4.5,"#c98b69",opacity=.65)
    # Three-quarter portrait. Original anatomical contours; no reused human mesh.
    ear=Surface(ls,"ear_l","Visible ear","head",(303,335),17,.55)
    ear.p("outline","M323 310 C295 282 271 305 278 338 Q284 380 314 392 Q330 383 335 357 Z",L(279,311,332,385,hot,mid,shade,dark))
    ear.p("concha","M308 320 Q287 300 288 330 Q289 357 310 371 Q307 348 319 342 Z",R(302,336,21,35,"#603233","#a35d3d","#b8794b"))
    ear.line("helix","M309 316 C286 307 286 333 296 347",hot,3,.84)
    ear.line("tragus","M310 347 Q301 341 301 354 L314 365",dark,2.5,.8)
    # skin base head: temple, cheek, jowl, asymmetrical jaw, and neck meet.
    head=Surface(ls,"head","Sculpted face and skull","neck",(429,495),18,.66)
    head.p("silhouette","M328 203 C363 155 463 151 516 186 C557 210 578 244 579 290 Q585 320 576 353 C579 381 564 403 552 425 Q536 463 511 489 C490 511 459 519 428 513 C389 511 361 492 343 467 Q313 438 310 402 C301 376 305 350 312 326 C300 291 305 238 328 203 Z",L(312,215,577,421,"#bd804f","#a66b43","#8f553b","#784235","#472d33"))
    head.p("forehead","M331 220 C365 179 454 166 505 190 Q550 215 555 270 Q521 283 488 289 Q451 285 417 293 Q368 301 326 283 Q312 251 331 220 Z",R(393,223,146,82,"#d7a36a","#c18b58","#a56843","#875239"),opacity=.93)
    head.p("temple","M321 276 Q336 296 354 306 Q344 338 342 371 Q339 394 321 407 Q300 374 312 336 Z",L(309,293,356,392,"#8e4c32","#a4643c","#6b3833"),opacity=.9)
    head.p("cheek-light","M347 347 Q370 335 397 346 Q427 357 433 383 Q425 404 402 433 Q375 450 349 433 Q332 403 339 375 Z",R(370,387,68,72,"#d79b66","#be7b4f","#a36141","#8c5038"),opacity=.95)
    head.p("cheek-right","M529 345 Q553 338 571 352 Q569 393 542 425 Q523 429 512 402 Q509 380 529 345 Z",R(550,375,41,65,"#c58b5e","#a86a46","#744138"),opacity=.84)
    head.p("cheek-shadow","M332 422 Q363 462 398 474 Q431 484 451 477 Q486 486 517 468 Q540 453 550 430 Q543 472 511 492 Q466 528 420 509 Q362 506 343 467 Z",L(341,429,525,508,"#894935","#985132","#743932","#512c30"),opacity=.95)
    head.p("chin","M405 467 Q438 453 476 464 Q498 470 505 487 Q468 511 428 502 Q407 492 405 467 Z",R(451,481,63,37,"#c5834e","#ad653b","#8d4936"),opacity=.95)
    head.p("orbital-left","M350 310 Q387 284 427 306 Q444 319 448 345 Q435 367 406 367 Q365 374 350 346 Z",R(394,332,59,46,"#7e4535","#a46142","#b16c47"),opacity=.87)
    head.p("orbital-right","M501 308 Q530 287 559 309 Q573 325 568 349 Q550 367 518 367 Q501 355 501 308 Z",R(535,330,47,42,"#79402f","#985336","#ac633f"),opacity=.85)
    head.p("cheek_bounce","M345 371 Q365 355 388 367 Q413 380 401 398 Q377 420 348 403 Z",R(371,381,43,35,"#e1aa79","#c68d57","#b27147"),opacity=.33)
    head.p("temple_glow","M310 239 Q323 201 348 193 Q335 225 332 263 Q322 289 312 288 Z",R(327,244,24,75,"#e5b37e","#c08e61","#9c6240"),opacity=.56)
    head.p("jaw_fill","M530 414 Q558 410 551 440 Q533 474 506 492 Q524 458 530 414 Z",R(541,446,39,63,"#925e55","#785050","#64383b"),opacity=.62)
    head.line("rim_cheek","M310 369 Q308 402 324 423 Q334 445 349 454","#e1b18a",2.1,.65)
    head.line("rim_jaw","M357 473 Q386 498 416 505","#d79c69",1.5,.55)
    # Wrinkles are hand-plotted on surface, with warm ridge and darker shadow.
    wrinkles=[
    ("M349 261 Q390 248 431 254 Q467 259 501 248",2.4,.56),
    ("M351 274 Q391 263 425 269 Q455 275 492 264",1.8,.48),
    ("M375 242 Q417 230 456 236",1.5,.41),
    ("M455 282 Q449 295 456 310",2.1,.64),
    ("M468 284 Q470 301 465 310",1.8,.57),
    ("M341 329 Q333 324 327 322",2,.62),
    ("M341 343 Q330 343 323 348",2,.7),
    ("M344 354 Q330 363 325 370",2,.65),
    ("M563 330 Q574 329 578 324",1.6,.52),
    ("M561 345 Q570 348 574 355",1.7,.57),
    ("M355 367 Q388 386 422 369",2.2,.62),
    ("M360 377 Q391 391 411 381",1.5,.48),
    ("M512 365 Q540 381 561 363",1.9,.57),
    ("M516 377 Q541 388 555 375",1.4,.44),
    ("M431 390 Q413 406 410 426 Q407 439 400 446",3.2,.7),
    ("M519 391 Q534 412 526 433 Q523 441 520 445",2.6,.66),
    ("M405 439 Q397 457 400 468",2.2,.52),
    ("M521 444 Q522 455 514 467",1.9,.48),
    ("M424 467 Q458 482 489 465",2.4,.56),
    ("M427 488 Q457 497 480 486",1.8,.48),
    ("M342 418 Q347 444 360 453",1.5,.45),
    ("M354 430 Q365 452 384 463",1.4,.43)]
    for i,(d,w,a) in enumerate(wrinkles):head.line("crease"+str(i),d,"#6e3a31",w,a)
    # Soft reflected light accents, not black cartoon outlines.
    for i,(d,w,a) in enumerate([("M344 247 Q386 236 426 240",1.6,.65),("M354 260 Q388 253 423 259",1.2,.65),("M356 371 Q387 384 419 367",1.7,.78),("M513 369 Q539 381 556 365",1.3,.65),("M426 398 Q416 411 416 424",1.6,.68),("M522 398 Q530 414 523 429",1.4,.57),("M427 470 Q456 479 486 469",1.6,.7)]):head.line("ridge"+str(i),d,"#e1a064",w,a)
    # Small individually spaced age marks, with restrained pigmentation.
    rng=random.Random(1207)
    for i in range(39):
        x=rng.uniform(350,412);y=rng.uniform(381,420);rx=rng.uniform(.55,1.7);ry=rng.uniform(.5,1.3)
        head.e("freckle"+str(i),x,y,rx,ry,"#744333",opacity=rng.uniform(.17,.32))
    for i in range(15):
        x=rng.uniform(534,558);y=rng.uniform(380,410);head.e("spot"+str(i),x,y,rng.uniform(.5,1.3),1,"#6d3b31",opacity=.23)
    # Brows and eyes are independently editable components.
    for side,pivot,z in [("l",(395,310),22),("r",(538,309),23)]:
        brow=Surface(ls,"brow_"+side,"Silver eyebrow "+side,"head",pivot,z,.8)
        if side=="l":
            brow.p("brow","M348 311 Q374 293 398 299 Q424 300 440 313 Q414 309 396 307 Q370 304 350 318 Z",L(348,302,439,314,"#60504a","#87736e","#b6a294","#6f5148"))
            for i in range(23):
                x=350+i*3.7;y=311-7*math.sin(i/22*math.pi)
                brow.line("strand"+str(i),f"M{x:.2f} {y+2+math.sin(i*1.9)*1.2:.2f} Q{x+2:.2f} {y-2:.2f} {x+5+math.sin(i*2.1):.2f} {y-3+math.cos(i*3)*1.3:.2f}",["#b2a091","#7d6b64","#d3bfaa"][i%3],.65+(i%4)*.09,.64)
        else:
            brow.p("brow","M502 312 Q526 292 551 298 Q564 300 572 310 Q550 305 535 306 Q515 307 502 317 Z",L(505,299,571,309,"#7e6254","#a89380","#6a4e45"))
            for i in range(18):
                x=504+i*3.6;y=310-7*math.sin(i/17*math.pi);brow.line("strand"+str(i),f"M{x:.2f} {y+2+math.cos(i*1.8):.2f} Q{x+1:.2f} {y-2:.2f} {x+5+math.sin(i):.2f} {y-3+math.cos(i*2):.2f}",["#b2a091","#7d6b64","#c8b7a0"][i%3],.7+(i%4)*.08,.64)
    def draw_eye(side,x,y,rx,ry):
        s=Surface(ls,"eye_"+side,"Eye and lids "+side,"head",(x,y),25 if side=="l" else 26,.91)
        # Hooded lids wrap the almond; the near lid is intentionally heavier.
        s.p("upperlid",f"M{x-rx-8} {y-4} Q{x-rx+10} {y-29} {x+4} {y-24} Q{x+rx-3} {y-25} {x+rx+6} {y-3} Q{x+7} {y-11} {x-rx-8} {y-4} Z",L(x,y-26,x,y-6,"#b37c56","#935c43","#714336"))
        s.line("lidcrease",f"M{x-rx-5} {y-10} Q{x-5} {y-31} {x+rx+3} {y-11}","#6b3b32",2.6,.78)
        s.p("almond",f"M{x-rx} {y} Q{x-2} {y-15} {x+rx} {y-2} Q{x+4} {y+15} {x-rx} {y} Z",L(x,y-12,x,y+12,"#a99b8a","#e4d8b8","#c5b6a0"),"#5b352e",1.8)
        # Iris partly hidden under lids, a dark limbal edge, fine radial warm tones.
        ix=x+rx*.17;iy=y-1
        s.e("iris",ix,iy,ry*.78,ry*.92,R(ix-2,iy+2,ry,ry,"#916138","#563c2d","#291f25"),"#302027",1.5)
        s.e("pupil",ix+.5,iy-.6,ry*.38,ry*.48,"#171a20")
        s.e("glint",ix-ry*.24,iy-ry*.4,2.6,2.1,"#f6e1b2")
        s.e("bounce",ix+ry*.32,iy+ry*.25,1.3,1.1,"#a7c5ba",opacity=.72)
        s.line("upperlash",f"M{x-rx} {y} Q{x-4} {y-13} {x+rx} {y-2}","#36252c",3.0)
        s.line("lowerwater",f"M{x-rx+3} {y+2} Q{x} {y+12} {x+rx-2} {y}","#d68e66",1.4,.85)
        s.line("lowerlid",f"M{x-rx-2} {y+10} Q{x} {y+22} {x+rx-1} {y+8}","#6d3c35",2.1,.58)
        s.line("lidridge",f"M{x-rx+4} {y+11} Q{x} {y+19} {x+rx-4} {y+9}","#d99162",1.4,.65)
        for i in range(4):
            xx=x-rx+2+i*4.5
            yy=y-1-i*1.5
            s.line("lash"+str(i),f"M{xx:.2f} {yy:.2f} Q{xx-2:.2f} {yy-2:.2f} {xx-4:.2f} {yy-4:.2f}","#473032",.85,.85)
        s.line("cornerlight",f"M{x-rx+4} {y+3} Q{x-rx+9} {y+7} {x-rx+14} {y+7}","#d2a27f",1.3,.72)
        # Closed variant paints the lid over the same model, never a vanished eye.
        tmp=[];closed=Surface(tmp,"closed","Closed","head",(x,y),0,0)
        closed.p("skinlid",f"M{x-rx-5} {y-5} Q{x} {y-27} {x+rx+6} {y-5} Q{x+rx+6} {y+14} {x} {y+13} Q{x-rx-3} {y+13} {x-rx-5} {y-5} Z",L(x,y-25,x,y+15,"#b7774e","#935237","#b47449"))
        closed.line("seam",f"M{x-rx} {y+2} Q{x} {y+9} {x+rx} {y-1}","#45302c",2.8)
        closed.line("crease",f"M{x-rx-3} {y-8} Q{x} {y-23} {x+rx+2} {y-7}","#6b3d32",1.8,.7)
        # Duplicate and reposition only iris and pupil in gaze variants.
        import copy
        def shifted(dx,dy=0):
            ss=copy.deepcopy(s.data["shapes"])
            for p in ss:
                if p["id"] not in ("iris","pupil","glint","bounce"):continue
                from .contract import path_tokens
                p["d"]=" ".join(c+(" "+" ".join(f"{v+(dx if i%2==0 else dy):.3f}" for i,v in enumerate(a)) if a else "") for c,a in path_tokens(p["d"]))
                if isinstance(p.get("fill"),dict):p["fill"]["coords"][0]+=dx;p["fill"]["coords"][1]+=dy
            return ss
        half=copy.deepcopy(s.data["shapes"])
        half.append({"id":"half_lid","d":f"M{x-rx} {y} Q{x} {y-17} {x+rx} {y-2} Q{x} {y+3} {x-rx} {y+2} Z","fill":L(x,y-12,x,y+3,"#ac714e","#a16646","#7e4a38")})
        half.append({"id":"half_lash","d":f"M{x-rx} {y+2} Q{x} {y+1} {x+rx} {y-2}","stroke":"#45302c","width":2.5})
        s.data["variants"]={"closed":closed.data["shapes"],"half":half,"left":shifted(-7),"right":shifted(5),"down":shifted(0,2)}
    draw_eye("l",393,337,36,11)
    draw_eye("r",539,333,29,10)
    # Separate sculpted nose: shaded bridge, ala, nostril, reflected light.
    nose=Surface(ls,"nose","Nose bridge and alae","head",(478,345),28,.94)
    nose.p("bridge","M459 309 Q472 293 487 308 C488 337 500 355 512 373 Q525 387 512 399 Q496 408 479 401 Q461 404 450 396 Q440 384 452 369 C460 352 454 329 459 309 Z",L(450,324,515,387,"#b57950","#c8905d","#bd8050","#854d3c","#5f3436"))
    nose.p("bridge-light","M468 318 Q480 318 481 337 Q486 360 496 373 Q491 383 474 382 Q459 378 462 366 Q469 341 468 318 Z",R(476,356,34,49,"#e2ad77","#c68b59","#a96a43"),opacity=.95)
    nose.p("near-ala","M454 376 Q467 371 479 385 Q478 397 466 401 Q452 399 449 390 Z",R(460,381,25,23,"#d58b54","#ad633e","#844331"))
    nose.p("far-ala","M498 378 Q514 372 519 385 Q520 395 509 398 Q496 396 493 388 Z",L(495,378,520,393,"#b87845","#8b4631","#6a3430"))
    nose.p("nostril-l","M455 391 Q464 384 476 391 Q474 395 465 397 Q459 396 455 391 Z","#42292b")
    nose.p("nostril-r","M498 391 Q507 386 514 390 Q509 396 504 396 Z","#3b272b")
    nose.line("rim-l","M454 388 Q465 381 478 390","#d9955d",1.8,.8)
    nose.line("tip","M472 379 Q482 375 493 379","#f0b579",1.8,.8)
    # Mouth: gently raised corners; age folds and colored lip planes.
    mouth=Surface(ls,"mouth","Lips and mouth","head",(477,443),30,.97)
    def lips(s,open_=False,wide=False):
        s.p("philtrum","M465 401 Q478 401 490 403 Q487 415 495 423 Q473 419 458 425 Z",L(459,402,493,425,"#95502e","#c47b49","#a9613c"),opacity=.9)
        s.line("philtrum-shade","M475 405 Q472 413 469 420","#7b4335",1.8,.78)
        if not open_:
            s.p("upperlip","M421 439 C439 438 450 422 469 426 Q478 431 488 428 C503 425 516 434 527 433 Q517 441 496 444 Q470 445 453 441 Q437 443 421 439 Z",L(437,429,509,447,"#a96550","#9e594a","#773b3d","#582c37"))
            s.p("lowerlip","M421 439 Q441 441 455 441 Q473 447 495 444 Q516 441 527 433 C518 454 497 463 477 465 Q455 462 440 455 Z",L(446,444,503,464,"#8b4042","#bc705b","#a45b4b","#72383b"))
            s.line("seam","M422 439 Q439 442 455 440 Q477 448 498 443 Q519 441 527 433","#482631",2.5,.98)
            s.line("lip-light","M450 450 Q473 460 499 450","#d18e71",2.3,.74)
            s.line("upper-light","M444 433 Q458 427 470 429","#d29268",1.4,.72)
            for i in range(8):
                x=455+i*5.4;s.line("lipline"+str(i),f"M{x:.1f} {449+2*math.sin(i*.5):.1f} Q{x+1:.1f} 455 {x+1:.1f} 457","#7f4042",.8,.45)
        else:
            s.p("upperlip","M421 436 Q446 423 468 426 Q478 431 488 428 Q510 426 527 433 Q517 448 496 452 Q477 449 453 446 Q436 446 421 436 Z",L(437,430,509,450,"#b46c56","#915149","#58303b"))
            s.p("inside","M429 438 Q456 439 474 441 Q505 440 520 435 Q508 461 478 470 Q447 460 429 438 Z","#3c2630")
            s.p("teeth","M437 439 Q461 440 484 441 Q508 439 516 438 Q509 448 487 450 Q458 450 444 446 Z",L(443,439,507,450,"#ead3a3","#c6ac90","#aa8b74"))
            s.p("lowerlip","M430 440 Q447 459 477 468 Q505 463 520 435 Q513 469 482 478 Q446 472 430 440 Z",L(452,456,503,477,"#b76d58","#9f4f49","#6d383d"))
            s.line("shine","M455 466 Q478 472 498 463","#dc9472",2,.8)
    lips(mouth)
    tmp=[];m=Surface(tmp,"open","Open","head",(477,442),0,0);lips(m,True)
    import copy
    pressed=copy.deepcopy(mouth.data["shapes"])
    for shape in pressed:
        if shape["id"] not in ("upperlip","lowerlip","seam","lip-light","upper-light") and not shape["id"].startswith("lipline"):continue
        from .contract import path_tokens
        shape["d"]=" ".join(c+(" "+" ".join(f"{v if i%2==0 else 441+(v-441)*.5:.3f}" for i,v in enumerate(a)) if a else "") for c,a in path_tokens(shape["d"]))
    f=Surface([],"frown","Frown","head",(477,441),0,0)
    f.p("upperlip","M424 451 Q449 427 471 430 Q483 430 492 431 Q511 432 525 449 Q497 442 477 443 Q447 442 424 451 Z",L(444,432,504,449,"#ad6553","#8a4946","#583039"))
    f.p("lowerlip","M424 451 Q448 440 477 443 Q503 442 525 449 Q489 467 472 466 Q446 464 424 451 Z",L(448,441,504,465,"#985148","#b86c58","#783f40"))
    f.line("seam","M424 451 Q449 439 475 444 Q501 439 525 449","#4b2b33",2.6)
    roundmouth=Surface([],"rounded","Rounded","head",(477,441),0,0)
    roundmouth.p("lips","M450 452 C443 432 459 416 476 420 Q501 418 506 438 C510 454 492 475 475 476 Q459 472 450 452 Z",L(451,427,500,470,"#aa6556","#7c3a3d","#c67c63","#763b3e"))
    roundmouth.e("inside",477,447,17,20,"#3d2930")
    roundmouth.p("tongue","M465 461 Q478 456 487 463 Q477 470 465 465 Z","#a65c50")
    roundmouth.line("highlight","M460 464 Q473 474 488 465","#d18e72",1.8,.8)
    teeth=copy.deepcopy(m.data["shapes"])
    from .contract import path_tokens
    for shape in teeth:
        if shape["id"]=="philtrum" or shape["id"]=="philtrum-shade":continue
        shape["d"]=" ".join(c+(" "+" ".join(f"{v if i%2==0 else 442+(v-442)*.60:.3f}" for i,v in enumerate(a)) if a else "") for c,a in path_tokens(shape["d"]))
    smile=copy.deepcopy(m.data["shapes"])
    for shape in smile:
        if shape["id"] in ("upperlip","inside","teeth","lowerlip","shine"):
            shape["d"]=" ".join(c+(" "+" ".join(f"{v if i%2==0 else v-4*((abs(a[i-1]-477)/56)**2):.3f}" for i,v in enumerate(a)) if a else "") for c,a in path_tokens(shape["d"]))
    mouth.data["variants"]={"open":m.data["shapes"],"smile":smile,"frown":f.data["shapes"],"rounded":roundmouth.data["shapes"],"teeth":teeth,"pressed":pressed}
    # Silver curls along the temple, under a loosely tied indigo headscarf.
    hair=Surface(ls,"hair","Silver hair at the temples","head",(430,213),31,.79)
    hair.p("hairline","M304 291 C287 243 295 201 335 170 Q377 139 437 153 Q507 145 553 187 Q580 221 580 282 Q567 278 560 265 Q540 226 508 212 Q463 193 422 197 Q373 196 342 223 Q321 248 321 287 Q328 309 311 325 Z",L(302,190,579,271,"#90847f","#c3b5a4","#6d6869","#423b44"))
    rng=random.Random(174)
    for i in range(48):
        x=rng.uniform(305,336);y=rng.uniform(232,300)
        if x>326 and y>262:continue
        hair.line("curlL"+str(i),f"M{x:.2f} {y:.2f} Q{x+7:.2f} {y-6:.2f} {x+4:.2f} {y+3:.2f} Q{x-3:.2f} {y+9:.2f} {x-1:.2f} {y+1:.2f}",rng.choice(["#d9cbba","#8f8584","#4b454c"]),rng.uniform(.9,1.8),.78)
    for i in range(23):
        x=rng.uniform(550,574);y=rng.uniform(223,271)
        hair.line("curlR"+str(i),f"M{x:.2f} {y:.2f} Q{x+5:.2f} {y-4:.2f} {x+4:.2f} {y+5:.2f} Q{x-3:.2f} {y+8:.2f} {x-1:.2f} {y+1:.2f}",rng.choice(["#c4b4a3","#91837e","#5d545b"]),1.2,.72)
    wrap=Surface(ls,"headwrap","Hand-tied indigo headwrap","head",(423,195),34,.82)
    wrap.p("base","M287 246 C268 214 276 181 294 155 C275 120 295 82 330 91 Q345 72 372 91 C425 61 483 86 522 104 C550 113 585 151 594 191 Q607 220 578 263 Q571 239 549 222 Q483 180 425 193 Q360 183 324 220 Q309 245 309 279 Q297 266 287 246 Z",L(276,104,589,245,"#7a9e99","#466d82","#2c5269","#25384f","#172b43"))
    wrap.p("knot","M286 170 Q250 152 260 118 Q265 92 292 99 Q298 72 329 85 Q355 97 342 135 Q367 130 373 155 Q349 183 317 190 Z",L(261,106,368,174,"#6d8c92","#385e79","#29455f","#14283e"))
    wrap.p("knotlight","M270 120 Q284 91 306 113 Q323 131 317 164 Q289 140 270 120 Z",L(268,110,323,168,"#8fa6a1","#557e8b","#2e526d"))
    wrap.p("fold-top","M319 161 Q367 85 450 100 Q501 103 549 150 Q501 133 458 141 Q381 141 319 185 Z",L(335,119,549,174,"#77979a","#537d87","#3a6377","#254761"))
    wrap.p("fold-middle","M306 202 C351 153 409 141 457 151 C519 148 569 181 588 213 L570 232 Q520 183 456 180 Q364 177 319 237 Z",L(314,170,580,220,"#8ea69b","#56838c","#3a647b","#203d58"))
    wrap.p("fold-bottom","M298 216 C346 191 377 184 425 187 Q492 180 548 211 Q570 224 577 263 Q552 241 526 229 Q481 204 422 207 Q359 195 325 229 Q309 252 309 279 Z",L(302,217,571,255,"#477185","#3e697e","#2c546d","#263e58"))
    # Gold/copper handwoven selvage follows a curve on each fold.
    for i,d in enumerate(["M308 159 Q365 98 430 111 Q487 109 532 141","M310 191 Q377 143 452 160 Q531 157 574 195","M309 219 Q364 183 423 195 Q509 186 568 239","M269 115 Q296 122 312 154","M300 101 Q333 113 327 141"]):
        wrap.line("edge"+str(i),d,"#ceaf69",4,.88)
        wrap.line("thread"+str(i),d,"#f1ca8a",1.1,.75)
    # Tiny tapered strokes convey woven fibres and directional fold detail.
    for i,d in enumerate(["M342 133 Q372 115 400 118","M406 118 Q450 113 485 127","M332 177 Q382 157 420 160","M463 167 Q522 166 554 186","M331 211 Q378 194 413 200","M436 201 Q491 200 537 226","M353 150 Q398 139 427 142","M493 142 Q533 154 557 177"]):
        wrap.line("weave"+str(i),d,"#b0b9a8",1.8,.4)
    # Tapered handwoven check marks follow the cloth, avoiding a flat repeating texture.
    for i,d in enumerate([
      "M363 134 Q384 125 405 117","M385 143 Q405 132 425 120","M410 143 Q434 135 447 124","M439 148 Q461 136 478 134",
      "M354 176 Q372 161 390 157","M380 185 Q400 170 422 160","M415 181 Q437 167 453 160","M450 183 Q473 173 491 165","M488 193 Q510 180 524 181",
      "M354 214 Q369 204 383 199","M399 210 Q412 204 422 198","M443 211 Q455 206 467 200","M478 219 Q492 212 504 209","M513 230 Q526 228 538 228"]):
        wrap.line("warp"+str(i),d,"#d2a65f",2,.27)
    for i,d in enumerate(["M342 139 Q375 124 414 126 Q458 125 495 141","M318 179 Q373 149 419 153 Q500 145 550 183","M327 222 Q379 190 423 205 Q485 198 546 232"]):
        wrap.line("weft"+str(i),d,"#b98955",2.2,.36)
    for i,d in enumerate(["M292 147 Q302 156 316 173","M321 153 Q337 155 352 151","M334 117 Q365 103 398 103","M479 108 Q514 119 539 139","M577 181 Q585 198 586 214","M306 243 Q310 232 322 223"]):
        wrap.line("seamshadow"+str(i),d,"#142c43",2.0,.5)
    # Individual brass earring in front of the visible ear. Highlights and reflected shade.
    ring=Surface(ls,"earring","Brass hoop earring","ear_l",(308,380),36,.88)
    ring.e("stud",309,381,5.8,6.5,L(305,376,315,388,"#ffdb8d","#c49543","#7b4c30"))
    ring.p("hoop","M308 387 C280 397 282 433 306 439 C329 443 342 413 326 394",None,L(287,394,330,435,"#ffe1a0","#c38e45","#ac7136","#f3c676"),6.5)
    ring.line("shine","M295 402 Q288 423 306 435","#ffdead",1.6,.9)

    # Art-directed pigment transitions: soften interior shading only; retain the
    # anatomical silhouette, lash lines, sewn seams and silhouette readability.
    soft={
      "head":{"cheek_bounce":8,"temple_glow":7,"jaw_fill":6,"forehead":8,"temple":5,"cheek-light":9,"cheek-right":6,"cheek-shadow":6,"chin":5,"orbital-left":4,"orbital-right":4},
      "neck":{"throat":5},"nose":{"bridge":3.5,"bridge-light":4.5,"near-ala":2,"far-ala":2},
      "body":{"chest_light":10,"chest_shadow":8},"skirt":{"left-fold":4,"center-fold":3,"right-fold":4},
      "arm_l":{"sleevefold":4},"arm_r":{"sleeve-fold":3},
      "forearm_l":{"light":5},"forearm_r":{"highlight":5},"ear_l":{"concha":2},
      "headwrap":{"knotlight":1,"fold-top":1.3,"fold-middle":1.3,"fold-bottom":1.2}}
    for surface in ls:
        ident=surface["id"];skin_finish=ident in ("head","nose","neck","mouth","ear_l") or ident.startswith(("shin","thigh","forearm","hand"))
        cloth_finish=ident in ("body","skirt","arm_l","arm_r","headwrap")
        surface["clipBase"]=ident in ("head","body","skirt","neck");surface["finish"]={"grain":.97 if skin_finish else .72 if cloth_finish else .25,"weave":.52 if cloth_finish else 0}
        for shape in surface["shapes"]:
            if shape["id"] in soft.get(ident,{}):shape["feather"]=soft[ident][shape["id"]]
            if ident=="head" and shape["id"].startswith("crease"):shape["feather"]=.33;shape["opacity"]=shape.get("opacity",1)*.84
            if ident=="head" and shape["id"].startswith("ridge"):shape["feather"]=.48;shape["opacity"]=shape.get("opacity",1)*.79
    masses={
      "head":{"silhouette":(54,42),"forehead":(14,24),"temple":(-7,17),
        "cheek-light":(24,24),"cheek-right":(17,18),"chin":(17,16),
        "orbital-left":(-14,20),"orbital-right":(-12,16)},
      "nose":{"bridge":(11,14),"bridge-light":(6,14),"near-ala":(10,6),"far-ala":(8,6)},
      "headwrap":{"base":(35,24),"knot":(21,13),"fold-top":(12,8),"fold-middle":(14,8),"fold-bottom":(10,6)},
      "body":{"blouse":(48,38),"chest_light":(20,27),"chest_shadow":(-15,24)},
      "skirt":{"silhouette":(45,39),"left-fold":(21,17),"center-fold":(24,20),"right-fold":(18,15)}}
    body.data.update(scale=[1.13,1.22],offset=[0,-117])
    head.data.update(scale=[.57,.51],offset=[0,5])
    neck.data["shapes"][0]["d"]="M384 465 C390 515 377 549 333 564 Q369 615 427 626 Q490 607 519 560 C465 535 464 512 468 465 Z"
    for p in neck.data["shapes"]:
        if p.get("stroke"):p.update(opacity=.25,feather=1.5)
    masses["neck"]={"neck":(35,24),"throat":(10,15)}
    for layer in ls:
        k=layer["id"]
        for group in [layer["shapes"],*layer.get("variants",{}).values()]:
            for p in group:
                name=p["id"]
                if name in masses.get(k,{}):
                    p["lift"],p["softness"]=masses[k][name]
                if k=="head" and name.startswith("crease"):
                    p.update(lift=-1.3,softness=1.6,opacity=.24)
                if k=="head" and name.startswith("ridge"):p["opacity"]=.13
                if k=="mouth":
                    if name.startswith("philtrum"):p.update(feather=4,opacity=.16)
                    if name in ("upperlip","lowerlip"):p.update(lift=5,softness=5,feather=1)
                if k.startswith("eye_"):
                    if name=="upperlid":p.update(lift=6,softness=6,feather=3)
                    if name=="almond":p["fill"]=R(*layer["pivot"],32,10,"#e6cfb2","#b89980","#775754")
                if k=="nose" and name in ("rim-l","tip"):p.update(opacity=.16,feather=1)
    return {"format":"lightek.character-artistry","version":1,"name":"Granny","canvas":[840,1400],"height":1.59,"surfaces":ls}
