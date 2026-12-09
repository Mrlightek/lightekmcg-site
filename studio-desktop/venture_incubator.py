"""Append-only venture checkpoints, independent of the University grading ledger."""

import base64
import binascii
import re

from lightek_intelligence.policy import check, content_id
from lightek_intelligence.store import WorkflowStore, default_workflow_path

STAGES = ("venture", "render", "drop", "operations", "launch")
SLUGS = ("identity-and-bible", "shot-and-render", "channel-delivery", "business-setup", "launch-health")
ID = re.compile(r"[1-9][0-9]{0,18}\Z")
SHA = re.compile(r"[0-9a-f]{64}\Z")
TITLE = re.compile(r"[\w][\w .&'’()-]{1,79}\Z")
SECRET = re.compile(r"(?i)(?:sk[-_](?:live|test|proj)[-_]|gh[pousr]_|github_pat_|xox[baprs]-|bearer\s)")


def exact(data, fields):
    check(type(data) is dict and data.keys() == set(fields.split()), "Unexpected venture evidence fields.")


def valid(value, pattern):
    return type(value) is str and bool(pattern.fullmatch(value))


def checksum(value):
    if type(value) is not str or len(value) != 24:
        return False
    try:
        result = base64.b64decode(value, validate=True)
        return len(result) == 16 and base64.b64encode(result).decode() == value
    except (ValueError, binascii.Error):
        return False


def flags(value, names):
    exact(value, names)
    check(all(item is True for item in value.values()), "Complete every service check before continuing.")


MONEY_RULES = {
    "creator_subscription": {"unavailable", "offer_enabled", "offer_not_enabled"},
    "infrastructure_fee": {"no_verified_plan", "personal", "business"},
    "monthly_card_balance_load": {"unavailable"},
    "susu_ledger": {"no_settled_contribution", "settled_contribution_on_record"},
}


def network_identity(value):
    exact(value, "account site origin")
    check(valid(value["account"], ID) and valid(value["site"], ID) and valid(value["origin"], SHA),
          "Verify the venture account and Lightek website.")


def money_receipt(value):
    exact(value, "rules_version money_rules")
    check(type(value["rules_version"]) is int and value["rules_version"] == 2,
          "The Lightek site must support readiness rules version 2.")
    rules = value["money_rules"]
    exact(rules, " ".join(MONEY_RULES))
    check(all(type(status) is str and status in MONEY_RULES[key] for key, status in rules.items()),
          "Invalid business service readiness status.")


def evidence(stage, payload, done, *, replay=False):
    if stage == "venture":
        if type(payload) is dict and payload.get("mode") == "local-mac":
            exact(payload, "title bible mode")
        else:
            exact(payload, "title account site origin bible")
            network_identity({key: payload[key] for key in ("account", "site", "origin")})
        check(valid(payload["title"], TITLE) and not SECRET.search(payload["title"]), "Use a public venture name.")
        check(valid(payload["bible"], SHA), "Lock the Studio Bible.")
    elif stage == "render":
        exact(payload, "bible sha256 checksum frames")
        check(payload["bible"] == done[0]["bible"], "Open the locked venture Bible before rendering.")
        check(valid(payload["sha256"], SHA) and checksum(payload["checksum"]) and
              type(payload["frames"]) is int and 0 < payload["frames"] <= 86400, "Save a verified Studio MP4 render.")
    elif stage == "drop":
        check("account" in done[0], "Connect the venture to Lightek before verifying publication.")
        exact(payload, "cut_post bundle_post bundle_checksum checks")
        check(valid(payload["cut_post"], ID) and valid(payload["bundle_post"], ID)
              and payload["cut_post"] != payload["bundle_post"] and checksum(payload["bundle_checksum"]),
              "Provide two published Lightek post IDs and the saved show package.")
        flags(payload["checks"], "cut bundle")
    elif stage == "operations":
        service_evidence(payload, "checks", replay=replay)
        flags(payload["checks"], "creator_card susu accounting")
    else:
        service_evidence(payload, "host checks", replay=replay)
        check(valid(payload["host"], re.compile(r"[a-z0-9](?:[a-z0-9.-]{0,251})[a-z0-9]\Z"))
              and "." in payload["host"], "Lightek hosting did not return a public domain.")
        flags(payload["checks"], "cut bundle creator_card susu accounting storefront infrastructure health rollback")


def service_evidence(payload, fields, *, replay):
    legacy = replay and type(payload) is dict and payload.keys() == set(fields.split())
    exact(payload, fields if legacy else fields + " rules_version money_rules")
    if not legacy:
        money_receipt({key: payload[key] for key in ("rules_version", "money_rules")})


def bind_network_identity(done, value):
    check(0 < len(done) <= 2 and done[0].get("mode") == "local-mac",
          "Only an unconnected local venture can be linked.")
    network_identity(value)
    local = done[0]
    return [{"title": local["title"], "bible": local["bible"], **value}, *done[1:]]


def read(store):
    state = {"main": content_id(["venture-incubator", 1]), "done": [], "history": [], "branches": []}
    for event in store.events():
        if event["kind"] != "venture-incubator":
            continue
        check(event["parent"] == state["main"], "Venture history is out of order.")
        contents = {key: value for key, value in event.items() if key not in {"revision", "commit"}}
        check(content_id(contents) == event["commit"], "Venture checkpoint digest mismatch.")
        check(event["before"] == state["done"], "Venture snapshot did not match its parent.")
        op, payload = event["op"], event["data"]
        if op == "complete":
            index = len(state["done"])
            check(index < len(STAGES) and payload["stage"] == STAGES[index], "Invalid venture stage order.")
            evidence(payload["stage"], payload["evidence"], state["done"], replay=True)
            state["done"].append(payload["evidence"])
            for branch in state["branches"]:
                if branch["stage"] == payload["stage"] and branch["status"] == "open" and branch["name"].startswith("should/"):
                    branch["status"] = "resolved"
        elif op == "connect":
            state["done"] = bind_network_identity(state["done"], payload)
        elif op == "branch":
            check(payload["stage"] == STAGES[min(len(state["done"]), len(STAGES)-1)]
                  and payload["base"] == state["main"] and payload["lane"] in ("should", "could"),
                  "Invalid venture branch.")
            state["branches"].append({"stage": payload["stage"], "name": payload["lane"] + "/" +
                                      SLUGS[STAGES.index(payload["stage"])] + "-" + event["commit"][:8],
                                      "snapshot": payload["base"], "status": "open"})
        elif op == "resolve":
            branch = next((item for item in state["branches"] if item["name"] == payload["name"]), None)
            check(branch is not None and branch["name"].startswith("could/") and branch["status"] == "open",
                  "Only open optional improvements can be closed manually.")
            branch["status"] = "resolved"
        elif op == "restore":
            target = next((item for item in state["history"] if item["commit"] == payload["snapshot"]), None)
            check(target is not None, "Unknown venture snapshot.")
            state["done"] = list(target["done"])
            for branch in state["branches"]:
                if STAGES.index(branch["stage"]) >= len(state["done"]):
                    branch["status"] = "reset"
        else:
            raise ValueError("Unknown venture operation.")
        state["history"].append({"commit": state["main"], "done": list(event.get("before", []))})
        state["main"] = event["commit"]
    return state


def record(store, state, op, data):
    event = {"kind": "venture-incubator", "parent": state["main"], "before": state["done"],
             "op": op, "data": data}
    store.event({**event, "commit": content_id(event)})


def action(command, data, path=None):
    check(type(data) is dict, "Invalid venture request.")
    path = path or default_workflow_path().with_name("venture-incubator.sqlite3")
    with WorkflowStore(path) as store:
        if command == "status":
            exact(data, "")
        else:
            with store.write():
                state = read(store)
                check(data.get("main") == state["main"], "The venture changed. Reopen the incubator and review it.")
                index = len(state["done"])
                if command == "complete":
                    exact(data, "main stage evidence")
                    check(index < len(STAGES) and data["stage"] == STAGES[index], "Complete the current stage first.")
                    evidence(data["stage"], data["evidence"], state["done"])
                    if data["stage"] == "launch":
                        check(any(item["done"] == state["done"][:-1] for item in state["history"]),
                              "Save a recoverable business setup snapshot before completing launch.")
                    record(store, state, "complete", {"stage": data["stage"], "evidence": data["evidence"]})
                elif command == "connect":
                    exact(data, "main identity")
                    bind_network_identity(state["done"], data["identity"])
                    record(store, state, "connect", data["identity"])
                elif command == "branch":
                    exact(data, "main lane")
                    check(data["lane"] in ("should", "could"), "Choose a fix or optional improvement.")
                    stage = STAGES[min(index, len(STAGES)-1)]
                    if not any(b["stage"] == stage and b["status"] == "open" and b["name"].startswith(data["lane"] + "/")
                               for b in state["branches"]):
                        record(store, state, "branch", {"lane": data["lane"], "stage": stage, "base": state["main"]})
                elif command == "resolve":
                    exact(data, "main name")
                    check(any(item["name"] == data["name"] and item["name"].startswith("could/")
                              and item["status"] == "open" for item in state["branches"]),
                          "Only open optional improvements can be closed manually.")
                    record(store, state, "resolve", {"name": data["name"]})
                elif command == "restore":
                    exact(data, "main snapshot")
                    check(any(item["commit"] == data["snapshot"] for item in state["history"]), "Unknown venture snapshot.")
                    record(store, state, "restore", {"snapshot": data["snapshot"]})
                else:
                    raise ValueError("Unknown venture operation.")
        state = read(store)
        state["history"] = [{"commit": item["commit"], "stages": len(item["done"])} for item in state["history"]][-30:]
        return state
