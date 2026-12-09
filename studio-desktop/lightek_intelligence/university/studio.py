"""Authenticated Studio adapter for the dedicated local University ledger."""

from ..policy import check
from ..store import default_workflow_path
from .ledger import University


def action(name, data, ledger=None):
    check(type(data) is dict, "Invalid University request.")
    university = ledger or University(default_workflow_path().parent / "university.sqlite3")
    if name == "catalog" and not data:
        university.init()
        catalog = university.catalog.starter()
        catalog["production_lessons"] = [
            {"assessment": target, "title": target.split("/")[1].replace("-", " ").title(),
             "recipe_check": assessment["assignment"], "studio_practice": [
                 "Choose a timeline clip with source handles and review its source-frame bounds."],
             "should_drill": "Check the exclusive out-frame and limit both handles to source bounds.",
             "evaluation": {key: assessment[key] for key in ("rubric", "inputs", "outputs")}}
            for target in catalog["production_bridge"]["assessments"]
            for assessment in [university.catalog.get(target)]
        ]
        return catalog
    if name == "bridge-grade" and data.keys() == {"telemetry", "candidate"}:
        check(data["candidate"] in ("creator", "engine_li_001"), "Unknown bridge lab candidate.")
        if data["candidate"] == "engine_li_001":
            from .degree_rules import DegreeCurriculum
            university = University(university.path.with_name("intelligence-degree.sqlite3"), DegreeCurriculum())
        return university.submit_bridge(data["telemetry"])
    if name == "lesson" and data.keys() == {"assessment", "receipt"}:
        return university.lesson(data["assessment"], data["receipt"])
    if name == "enroll" and data.keys() == {"assessment"}:
        return university.enroll(data["assessment"])
    if name == "submit" and data.keys() == {"assessment", "recipe", "branch", "preset", "shot_case"}:
        check(type(data["shot_case"]) is list, "Capture a Studio shot first.")
        result = university.submit(data["assessment"], data["recipe"], data["branch"],
                                   preset_mode=data["preset"], shot_case=data["shot_case"])
        return {"receipt": result["attempt"], "merged": bool(result["merged"])}
    if name == "merge" and data.keys() == {"receipt"}:
        return university.merge(data["receipt"])
    if name == "export-record" and data.keys() == {"receipt"}:
        return university.record(data["receipt"])
    raise ValueError("Invalid University operation.")
