"""Pinned curriculum and ordered prerequisites."""

import json
import re
from pathlib import Path

from ..policy import check, content_id
from .scoring import REFERENCES

CATALOG = Path(__file__).resolve().parents[2] / "engines" / "university-curriculum.v1.json"

STARTER = CATALOG.with_name("university-starter-catalog.v1.json")


class Curriculum:
    def __init__(self):
        self.data = json.loads(CATALOG.read_text(encoding="utf-8"))
        check(self.data["schema_version"] == 1, "Unsupported University curriculum version.")
        self.digest = content_id(self.data)
        self.assessments = {}
        self.modules = {}
        self.courses = {}
        for course in self.data["courses"]:
            course_id = course["id"]
            check(course_id in REFERENCES and course_id not in self.courses
                  and set(course["requires"]) <= self.courses.keys(),
                  "Curriculum courses must have unique IDs and earlier prerequisites.")
            self.courses[course_id] = []
            previous = []
            for module in course["modules"]:
                module_id = course_id + "/" + module["id"]
                check(re.fullmatch(r"[a-z][a-z0-9-]*", module["id"]) and module_id not in self.modules,
                      "Curriculum module IDs must be unique.")
                check(len(module["cases"]) >= 3 and all(len(case) == len(module["inputs"]) for case in module["cases"]),
                      "Curriculum module must include aligned build cases.")
                required = []
                self.modules[module_id] = required
                for assessment in module["assessments"]:
                    full_id = course_id + "/" + assessment["id"]
                    check(re.fullmatch(r"[a-z][a-z0-9-]*", assessment["id"]) and full_id not in self.assessments,
                          "Curriculum assessment IDs must be unique.")
                    check(len(assessment["outputs"]) <= len(REFERENCES[course_id](*module["cases"][0])),
                          "Assessment outputs exceed the domain reference.")
                    self.assessments[full_id] = {
                        **assessment, "course": course_id, "module": module_id,
                        "inputs": module["inputs"], "cases": module["cases"],
                        "courses_required": course["requires"], "assessments_required": tuple(previous),
                    }
                    if assessment["kind"] not in ("elective", "honors"):
                        previous.append(full_id)
                        required.append(full_id)
                check(required, "A module requires a mastery assessment.")
                self.courses[course_id].extend(required)
            check(self.courses[course_id], "A course requires a mastery module.")

    def starter(self):
        """Join learning activities with the pinned evidence and grading definitions."""
        catalog = json.loads(STARTER.read_text(encoding="utf-8"))
        check(catalog["schema_version"] == 1, "Unsupported University starter catalog version.")
        for track in catalog["tracks"]:
            for lesson in track["assessments"]:
                assessment = self.get(lesson["assessment"])
                lesson["evaluation"] = {key: assessment[key] for key in ("rubric", "inputs", "cases", "outputs")}
        honors = catalog["shared_honors"]
        honors["evaluation"] = {key: self.get(honors["assessment"])[key]
                                for key in ("rubric", "inputs", "cases", "outputs")}
        catalog["curriculum_sha256"] = self.digest
        return catalog

    def get(self, assessment):
        check(type(assessment) is str and assessment in self.assessments, "Unknown University assessment.")
        return self.assessments[assessment]

    def missing(self, assessment, passed):
        item = self.get(assessment)
        blockers = [required for c in item["courses_required"] for required in self.courses[c]]
        return [required for required in blockers + list(item["assessments_required"]) if required not in passed]

    def completions(self, assessment, passed):
        lab = self.get(assessment)
        existing = set(passed)
        updated = existing | {assessment}
        groups = (("module", lab["module"], self.modules[lab["module"]]),
                  ("course", lab["course"], self.courses[lab["course"]]))
        awards = [{"kind": lab["kind"], "id": assessment}]
        awards.extend({"kind": kind, "id": name} for kind, name, required in groups
                      if required and set(required) <= updated and not set(required) <= existing)
        return awards
