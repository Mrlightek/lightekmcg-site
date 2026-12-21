"""Bounded build recipes and deterministic mastery rubrics."""

import operator
from types import MappingProxyType

from ..policy import check, content_id

OPS = MappingProxyType({
    "add": operator.add, "sub": operator.sub, "mul": operator.mul, "div": operator.floordiv,
    "min": min, "max": max, "ceil_div": lambda a, b: -(-a // b),
})


def graphics(fg, bg, alpha, width, height):
    return [(fg * alpha + bg * (255 - alpha)) // 255, 4 * width * height,
            4 * (width // 2) * (height // 2)]


def cad(anchor, offset, opening, size, margin):
    spare = opening - size - 2 * margin
    return [anchor + offset, spare, max(0, -spare)]


def motion(start, end, playhead, beat, transition):
    held = max(start, min(end, playhead))
    return [held, ((2 * held + beat) // (2 * beat)) * beat, max(start, end - transition)]


def pipeline(first, frames, chunk, size, ready):
    return [-(-frames // chunk), frames * size, first + min(frames, chunk * ready)]


def production(cut_in, cut_out, handle, source_end, fps):
    length = cut_out - cut_in
    return [length, max(0, cut_in - handle), min(source_end, cut_out + handle), 1000 * length // fps]


REFERENCES = MappingProxyType({
    "graphics": graphics, "cad": cad, "motion": motion, "pipeline": pipeline, "production": production,
})


def resolve(operand, values):
    if type(operand) is int:
        check(-100000 <= operand <= 100000, "Recipe literal is out of range.")
        return operand
    check(type(operand) is dict and operand.keys() == {"ref"}, "Invalid recipe operand.")
    ref = operand["ref"]
    check(type(ref) is int and 0 <= ref < len(values), "Recipe reference must point to an earlier register.")
    return values[ref]


def compile_recipe(recipe, input_count, output_count):
    check(type(recipe) is dict and recipe.keys() == {"steps", "outputs"}, "Invalid recipe fields.")
    steps, outputs = recipe["steps"], recipe["outputs"]
    check(type(steps) is list and len(steps) <= 64, "Use at most 64 recipe steps.")
    check(type(outputs) is list and len(outputs) == output_count, "Recipe output count does not match the lab.")
    for index, step in enumerate(steps):
        check(type(step) is dict and step.keys() == {"op", "a", "b"}, "Invalid recipe step fields.")
        check(type(step["op"]) is str and step["op"] in OPS, "Unknown recipe operation.")
        registers = [0] * (input_count + index)
        resolve(step["a"], registers)
        resolve(step["b"], registers)
    for item in outputs:
        resolve(item, [0] * (len(steps) + input_count))
    return steps, outputs


def run(compiled, inputs):
    steps, outputs = compiled
    values = list(inputs)
    for step in steps:
        a, b = resolve(step["a"], values), resolve(step["b"], values)
        if step["op"] in ("div", "ceil_div") and b == 0:
            return None
        value = OPS[step["op"]](a, b)
        if abs(value) > 1000000000:
            return None
        values.append(value)
    return [resolve(item, values) for item in outputs]


def shot_inputs(lab, case):
    """Accept only numeric measurements in the pinned assessment register order."""
    check(type(case) is list and len(case) == len(lab["inputs"])
          and all(type(value) is int and -100_000_000 <= value <= 100_000_000 for value in case),
          "Invalid Studio shot measurements.")
    course = lab["course"]
    if course == "graphics":
        fg, bg, alpha, width, height = case
        check(all(0 <= value <= 255 for value in (fg, bg, alpha))
              and 0 < width <= 8192 and 0 < height <= 8192, "Invalid raster inputs.")
    elif course == "cad":
        check(min(case[2:]) >= 0, "Clearance dimensions must be nonnegative.")
    elif course == "motion":
        start, end, playhead, beat, transition = case
        check(0 <= start <= end and playhead >= 0 and beat > 0 and transition >= 0, "Invalid timing inputs.")
    elif course == "pipeline":
        first, frames, chunk, size, ready = case
        check(first >= 0 and frames > 0 and chunk > 0 and size > 0 and 0 <= ready <= -(-frames // chunk),
              "Invalid PNG sequence measurements.")
    else:
        start, end, handles, source_end, fps = case
        check(0 <= start < end <= source_end and handles >= 0 and fps > 0, "Invalid editorial measurements.")
    check(all(abs(value) <= 1_000_000_000 for value in REFERENCES[course](*case)), "Shot measurements exceed the lab range.")
    return case


def shot_review(lab, recipe, case):
    case = shot_inputs(lab, case)
    count = len(lab["outputs"])
    actual = run(compile_recipe(recipe, len(lab["inputs"]), count), case)
    expected = REFERENCES[lab["course"]](*case)[:count]
    return {"inputs": dict(zip(lab["inputs"], case)), "actual": actual, "expected": expected,
            "outputs": lab["outputs"], "passed": actual == expected}


def mastery(lab, recipe, shot_case=None):
    count = len(lab["outputs"])
    compiled = compile_recipe(recipe, len(lab["inputs"]), count)
    cases = lab["cases"]
    if shot_case is not None:
        cases = [*cases, shot_inputs(lab, shot_case)]
    shot_passed = None
    correct = reliable = failed = 0
    for index, case in enumerate(cases):
        expected = REFERENCES[lab["course"]](*case)[:count]
        result = run(compiled, case)
        if shot_case is not None and index == len(cases) - 1:
            shot_passed = result == expected
        if result is None:
            failed += 1
            continue
        correct += sum(actual == target for actual, target in zip(result, expected))
        reliable += result == expected
    # Percentages are floored to keep the receipt independent of floating point.
    accuracy = 100 * correct // (len(cases) * count)
    reliability = 100 * reliable // len(cases)
    steps = len(compiled[0])
    rubric = lab["rubric"]
    efficiency = min(100, 100 * rubric["operation_budget"] // max(1, steps))
    score = (60 * accuracy + 25 * reliability + 15 * efficiency) // 100
    return {"cases": len(cases), "failed_builds": failed, "operations": steps,
            "accuracy": accuracy, "reliability": reliability, "efficiency": efficiency,
            "mastery": score, "passed": failed == 0 and score >= rubric["mastery"]
            and accuracy >= rubric["accuracy"] and reliability >= rubric["reliability"] and shot_passed is not False,
            **({"shot_passed": shot_passed} if shot_case is not None else {}),
            "recipe_sha256": content_id(recipe)}
