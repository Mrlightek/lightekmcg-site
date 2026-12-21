"""Authenticated Studio adapter for the dedicated local University ledger."""

from ..policy import check
from ..store import default_workflow_path
from .ledger import University
from . import degree
from .degree_rules import DegreeCurriculum
from .workflow import review


def curriculum_progress(university, status):
    mastery = status["mastery"]
    return {"mastery": mastery,
            "attempted": {key: row["mastery"] for key, row in status["recent"].items()},
            "locked": [target for target in university.catalog.assessments
                       if university.catalog.missing(target, mastery)]}


def action(name, data, ledger=None):
    check(type(data) is dict, "Invalid University request.")
    university = ledger or University(default_workflow_path().parent / "university.sqlite3")
    candidate = data.get("candidate", "creator")
    check(candidate in ("creator", "engine_li_001"), "Unknown University candidate.")
    has_candidate = "candidate" in data
    data = {key: value for key, value in data.items() if key != "candidate"}
    engine = candidate == "engine_li_001"
    if engine:
        university = University(university.path.with_name("intelligence-degree.sqlite3"), DegreeCurriculum())
    if name == "catalog" and not data:
        status = university.init()
        progress = curriculum_progress(university, status)
        if engine:
            return {"degree_courses": university.catalog.data["courses"], "progress": progress}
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
        return {**catalog, "progress": progress}
    if name == "bridge-grade" and has_candidate and data.keys() == {"telemetry"}:
        return university.submit_bridge(data["telemetry"])
    if name == "train" and engine and data.keys() == {"assessment"}:
        return degree.train(university, data["assessment"], [])
    if name == "promote" and data.keys() == {"receipt", "main"}:
        if engine:
            return degree.promote(university, data["receipt"], data["main"])
        return review(university, data["receipt"], mode="manual", expected_main=data["main"])
    if name == "rollback" and data.keys() == {"snapshot", "main"}:
        return university.rollback(data["snapshot"], data["main"])
    if name == "transcript" and not data:
        return university.transcript()
    if name == "progress" and not data:
        return curriculum_progress(university, university.status())
    if name == "lesson" and data.keys() == {"assessment", "receipt"}:
        return university.lesson(data["assessment"], data["receipt"])
    if name == "enroll" and not engine and data.keys() == {"assessment"}:
        return university.enroll(data["assessment"])
    if name == "submit" and not engine and data.keys() == {"assessment", "recipe", "branch", "preset", "shot_case"}:
        check(type(data["shot_case"]) is list, "Capture a Studio shot first.")
        result = university.submit(data["assessment"], data["recipe"], data["branch"],
                                   preset_mode=data["preset"], shot_case=data["shot_case"])
        return {"receipt": result["attempt"], "merged": bool(result["merged"])}
    if name == "merge" and not engine and data.keys() == {"receipt"}:
        return university.merge(data["receipt"])
    if name == "export-record" and data.keys() == {"receipt"}:
        return university.record(data["receipt"])
    raise ValueError("Invalid University operation.")
