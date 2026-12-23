"""A saved recipe and its named components resolve into one executable still request."""
from pathlib import Path
import sys,tempfile
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom_resource_library as library
import studio_asset_library as legacy

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    def call(action,**kwargs):
        return library.act(dict(action=action,**kwargs),library=root,path=root/"db")
    recipe=call("put",kind="recipe",name="Portrait",data={"options":{"seed":42,"width":512,"height":512}})["resource"]
    hair=call("put",kind="hairstyle",name="Wrap",data={"key":"wrap"})["resource"]
    variant=call("combine",name="Portrait variant",parts={"recipe":recipe["id"],"hair":hair["id"]})["resource"]
    with patch.object(legacy,"generate",side_effect=AssertionError("Unexpected generation")):
        plan=call("generate",id=variant["id"],inspectInputs=True)["plan"]
    assert plan["options"]["hair"]=="wrap"
    assert plan["options"]["seed"]==42
    assert plan["sources"]==[{"id":variant["id"],"revision":1},{"id":recipe["id"],"revision":1},{"id":hair["id"],"revision":1}]
    # A second component providing the same input is ambiguous.
    second=call("put",kind="hairstyle",name="Coils",data={"key":"coils"})["resource"]
    duplicate=call("combine",name="Conflicting",parts={"recipe":recipe["id"],"hair":hair["id"],"other":second["id"]})["resource"]
    try:
        call("generate",id=duplicate["id"],inspectInputs=True)
    except ValueError as exc:
        assert "hair" in str(exc)
    else:
        raise AssertionError("Conflicting assembly accepted")
print("Pinned library assembly resolves exact still-generation options")
