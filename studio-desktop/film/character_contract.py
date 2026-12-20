"""Stdlib validation for canonical editable character designs and maps."""
import re

DESIGN_OPTIONS={"hair":("coils","wrap"),"face":("rounded","angular","balanced"),"complexion":("warm","deep"),"wardrobe":("indigo","terracotta")}
MAP_KEYS=('baseMap','surfaceMap','normalMap')
TEXTURE=re.compile(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})\Z')

def valid_map(value):return isinstance(value,str) and len(value)<=2_700_000 and TEXTURE.fullmatch(value) is not None

def design_profile(design=None):
    design={} if design is None else design
    if not isinstance(design,dict) or set(design)-set(DESIGN_OPTIONS):raise ValueError("Invalid character design.")
    result={k:design.get(k,choices[0]) for k,choices in DESIGN_OPTIONS.items()}
    if any(v not in DESIGN_OPTIONS[k] for k,v in result.items()):raise ValueError("Invalid character design option.")
    return result
