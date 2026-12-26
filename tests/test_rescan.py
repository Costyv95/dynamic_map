"""A house scanned again (rescan.py, scan_match.py; #7749): nothing that was added is lost, and only what is unclear is asked."""
import copy
import importlib
import itertools
import json
import os
import random
import sys
import types

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
package = types.ModuleType("dm_rescan")
package.__path__ = [os.path.join(ROOT, "custom_components", "dynamic_map")]
sys.modules["dm_rescan"] = package
ob, rescan, match = (importlib.import_module(f"dm_rescan.{m}") for m in ("objects", "rescan", "scan_match"))

SCAN, CONFIG = "2026-12-25T20:00", {"canvas": {"w": 1000, "h": 500}, "metres_per_unit": 0.01}   # 10 x 5 m
ROOMS = [{"id": "liv", "name": "Living room", "polygon": [[0, 0], [60, 0], [60, 100], [0, 100]]},
         {"id": "off", "name": "Office", "polygon": [[60, 0], [100, 0], [100, 100], [60, 100]]}]
BED = [{"id": "bed", "name": "Bedroom", "polygon": [[0, 0], [100, 0], [100, 100], [0, 100]]}]
KINDS = ob.load_kinds()


def thing(oid, kind, x, y, size=None, turn=0, **more):
    """One object of the made-up house, placed by a person unless `more` says otherwise."""
    obj = {"id": oid, "name": KINDS[kind]["label"], "kind": kind, "position": [x * 10, y * 20], "rotation": turn, "config": {"shape": "rect"}, **more}
    if KINDS[kind]["group"] in ("furniture", "opening"):
        w, d = size or [cm / 100 for cm in KINDS[kind]["size"]]
        obj.update(scaleX=w / 0.24, scaleY=d / 0.24)
    elif size:
        obj["size"] = size
    return obj


def seen(kind, x, y, size=None, floor=1, **more):
    return {"kind": kind, "floor": floor, "at": [x, y], "size": size or [cm / 100 for cm in KINDS[kind]["size"]], **more}


AGENT = {"source": "scan", "unconfirmed": True}
FIRST = [
    thing("sofa", "sofa", 1.5, 1), thing("behind", "sensor", 1.5, 0.5, entity_id="sensor.behind_sofa"),
    thing("strip", "light_strip", 5, 0.1, entity_id="light.strip"), thing("unit", "tv_unit", 3, 4.5),
    thing("tv", "tv", 3, 4.6, part_of="unit", entity_id="media_player.tv"), thing("plug", "plug", 5.8, 4.8, entity_id="switch.plug"),
    thing("plant", "plant", 5.5, 1, **AGENT), thing("lamp", "floor_lamp", 0.5, 3, entity_id="light.lamp", name="Reading lamp"),
    thing("desk", "desk", 8, 1), thing("chair", "office_chair", 8, 2),
]
SECOND = [thing("bed", "bed", 3, 2), thing("night", "table_lamp", 1.5, 1.2, entity_id="light.night")]
AS_IS = [seen("sofa", 1.5, 1), seen("tv_unit", 3, 4.5), seen("tv", 3, 4.6), seen("plant", 5.5, 1), seen("floor_lamp", 0.5, 3), seen("desk", 8, 1),
         seen("office_chair", 8, 2), seen("bed", 3, 2, floor=2)]


def house(first=FIRST, second=SECOND):
    return [ob.Floor(1, first, ROOMS, {**CONFIG, "name": "Ground floor"}, KINDS), ob.Floor(2, second, BED, CONFIG, KINDS)]


def without(*kinds):
    return [t for t in AS_IS if t["kind"] not in kinds]


def everywhere(*_place):
    return 1.0


def scan(found, floors=None, clear=everywhere, **more):
    floors = floors or house()
    return floors, rescan.compare(floors, found, clear, SCAN, **more)


def do(floors, plan, answers=None):
    rescan.checked(floors, plan.ops, plan)
    if answers:
        rescan.checked(floors, plan.answered(answers), plan)
    return {o["id"]: o for f in floors for o in f.items}


def at(floors, oid):
    return next([round(v, 2) for v in f.at(o)] for f in floors if (o := f.find(oid)))


def told(plan, what):
    return [c["name"] for c in plan.changes if c["what"] == what]


def test_a_lamp_that_stands_is_never_taken_for_the_one_on_the_ceiling():
    """The first real scan (#7749): the lamp beside the sofa would have moved the room's ceiling light."""
    lights = [thing("up", "ceiling_light", 8, 2.5, entity_id="light.office")]
    floors, plan = scan([seen("floor_lamp", 9.5, 4)], house(lights, []), clear=lambda *_: 0.0)
    assert plan.questions == [] and [c["what"] for c in plan.changes] == ["new"]
    do(floors, plan)
    assert floors[0].at(floors[0].find("up")) == pytest.approx((8, 2.5))


def test_the_same_house_changes_nothing_but_that_it_was_seen():
    floors, plan = scan(AS_IS)
    assert plan.questions == [] and plan.changes == []
    assert {k["id"] for k in plan.kept} == {"behind", "strip", "plug", "night"}
    after = do(floors, plan)
    for o in FIRST + SECOND:
        assert {k: v for k, v in after[o["id"]].items() if k not in ("scanned", "size")} == o
    assert after["sofa"]["scanned"] == SCAN and "scanned" not in after["plug"]
    assert after["tv"]["size"] == [1.45, 0.1]     # nobody had measured it


def test_moved_gone_and_new_lose_no_device_and_nothing_a_person_placed():
    found = [*without("sofa", "plant"), seen("sofa", 2, 3), seen("armchair", 5, 2.5), seen("laundry", 4, 3), seen("shoes", 0.3, 4)]
    floors, plan = scan(found)
    assert told(plan, "gone") == ["Plant"] and told(plan, "new") == ["Armchair"] and plan.left_out == 2
    assert [q["about"] for q in plan.questions] == [["sofa"], ["behind"]]     # the move of what a person placed, and what was hidden behind it
    before = {o["id"]: o for f in floors for o in copy.deepcopy(f.items)}
    after = do(floors, plan)
    assert at(floors, "sofa") == [1.5, 1]     # not before the yes
    assert set(before) - set(after) == {"plant"} and len(after) == len(before)
    new = next(o for i, o in after.items() if i not in before)
    assert (new["kind"], new["source"], new["unconfirmed"], new["scanned"]) == ("armchair", "scan", True, SCAN)
    rescan.checked(floors, plan.answered({0: 0, 1: 1}), plan)
    assert at(floors, "sofa") == [2, 3] and at(floors, "behind") == [1.5, 0.5]
    for f in floors:
        for o in f.items:
            if o["id"] in before:
                assert f.entities(o) == f.entities(before[o["id"]]) and o["name"] == before[o["id"]]["name"]


def test_a_no_leaves_it_and_ticking_some_moves_only_those():
    found = [*without("sofa", "desk"), seen("sofa", 2, 3), seen("desk", 7.5, 4)]
    floors, plan = scan(found, house([o for o in FIRST if o["id"] != "behind"]))
    [q] = plan.questions
    assert q["text"].startswith("2 things you placed stand elsewhere now. Move them on the map? Sofa: moved 2.1 m; Desk: moved 3.0 m")
    assert set(q["spots"]) == {"1", "2"} and plan.answered({0: 1}) == []
    do(floors, plan, {0: ["desk"]})
    assert at(floors, "desk") == [7.5, 4] and at(floors, "sofa") == [1.5, 1]


def test_what_was_not_in_view_or_is_too_small_stays_without_a_question():
    floors, plan = scan(without("sofa", "floor_lamp"), clear=lambda floor, box, low, high: 0.0 if box[0][0] < 1 else 1.0)
    assert plan.questions == [] and {"sofa", "lamp", "behind", "plug"} <= {k["id"] for k in plan.kept}
    assert {k["why"] for k in plan.kept} == {"its place was not in view", "a scan can't see such a small thing"}


def test_an_unknown_height_needs_the_view_up_to_the_ceiling():
    looked = []
    scan(AS_IS, clear=lambda floor, box, low, high: looked.append((low, high)) or 1.0)
    assert (0.0, None) in looked and (0.0, 0.4) in looked


def test_a_missing_thing_with_a_device_is_asked_about():
    floors, plan = scan(without("floor_lamp"))
    [q] = plan.questions
    assert q["text"] == "Reading lamp in Living room was not seen, though its place was in clear view. What happened to it?"
    assert "lamp" in do(floors, plan)
    rescan.checked(floors, plan.answered({0: 0}), plan)
    assert floors[0].find("lamp") is None


def test_the_parts_of_what_is_gone_stay():
    floors, plan = scan(without("tv_unit", "tv"), clear=lambda floor, box, low, high: 0.0 if high is None else 1.0)
    [q] = plan.questions
    after = do(floors, plan, {0: 0})
    assert q["about"] == ["unit"] and "unit" not in after and after["tv"]["entity_id"] == "media_player.tv" and "part_of" not in after["tv"]


def test_a_part_goes_where_its_whole_goes_or_where_it_was_seen():
    floors, plan = scan([*without("tv_unit", "tv"), seen("tv_unit", 3, 0.5)])
    do(floors, plan, {0: 0})
    assert at(floors, "tv") == [3, 0.6] and any(k["id"] == "tv" and "goes along" in k["why"] for k in plan.kept)
    floors, plan = scan([*without("tv_unit", "tv"), seen("tv_unit", 3, 0.5), seen("tv", 3.4, 0.6)])
    after = do(floors, plan, {0: 0})
    assert at(floors, "tv") == [3.4, 0.6] and after["tv"]["part_of"] == "unit" and len(plan.questions) == 1
    floors, plan = scan([*without("tv_unit"), seen("tv_unit", 3, 0.5)])     # the unit was moved from under it
    after = do(floors, plan, {0: 0})
    assert at(floors, "tv") == [3, 4.6] and "part_of" not in after["tv"]


def test_what_an_agent_or_a_scan_placed_moves_without_a_question_unless_a_hand_was_on_it():
    found = [*without("plant"), seen("plant", 5.5, 3)]
    floors, plan = scan(found)
    assert plan.questions == [] and told(plan, "moved") == ["Plant"]
    do(floors, plan)
    assert at(floors, "plant") == [5.5, 3]
    _, plan = scan(found, origins={"plant": {"place": {"how": "hand"}}})
    assert [q["about"] for q in plan.questions] == [["plant"]]


def test_a_little_off_is_one_question_of_its_own():
    _, plan = scan([*without("sofa", "desk"), seen("sofa", 1.7, 1), seen("desk", 8, 1.15)])
    [q] = plan.questions
    assert q["about"] == ["sofa", "desk"] and "a little differently" in q["text"]


def test_a_few_centimetres_more_or_less_are_no_change():
    assert scan([*without("sofa"), seen("sofa", 1.52, 1.03, [2.04, 0.94], turn=3)])[1].questions == []


def test_many_moves_are_one_short_question():
    chairs = [thing(f"c{n}", "chair", n, 1) for n in range(1, 10)]
    _, plan = scan([seen("chair", n, 1.2) for n in range(1, 10)], house(chairs, []))
    assert plan.questions[0]["text"].endswith("; and 3 more") and len(plan.questions[0]["each"]) == 9


def test_the_same_or_another_one_is_asked_when_it_changed_a_lot():
    floors, plan = scan([*without("sofa"), seen("sofa", 5, 3, [3.2, 1.6])])
    q = next(q for q in plan.questions if q["about"] == ["sofa"])
    assert [a["says"] for a in q["answers"]] == ["The same one, now at B", "Another one; the old one is gone", "Another one; the old one is still there"]
    do(floors, plan, {0: 1})
    assert floors[0].find("sofa") is None and [o["kind"] for o in floors[0].items].count("sofa") == 1


def test_moving_from_a_place_out_of_view_is_not_taken_for_granted():
    _, plan = scan([*without("office_chair"), seen("office_chair", 9, 4)], clear=lambda *_: 0.0)
    assert [a["says"][:11] for a in plan.questions[0]["answers"]] == ["Another one", "The same on", "Another one"]


def test_two_alike_that_both_moved():
    lamps = [thing("a", "floor_lamp", 1, 2, entity_id="light.a", name="Lamp A"), thing("b", "floor_lamp", 3, 2, entity_id="light.b", name="Lamp B")]
    found = [seen("floor_lamp", 2, 3.5), seen("floor_lamp", 2, 0.5)]
    floors, plan = scan(found, house(lamps, []))
    [q] = plan.questions
    assert q["about"] == ["a", "b"] and "Which one stands where?" in q["text"]
    first, second = (do(*(lambda f: (f, plan))(house(lamps, [])), {0: n}) for n in (0, 1))
    assert first["a"]["position"] == second["b"]["position"] != second["a"]["position"]
    plain = [{**o, "name": "Floor lamp"} for o in lamps]
    for o in plain:
        o.pop("entity_id")
    assert "Which" not in str(scan(found, house(plain, []))[1].questions)     # nobody can tell, and nothing depends on it


def test_another_thing_in_its_place():
    floors, plan = scan([*without("desk"), seen("cabinet", 8, 1)])
    [q] = plan.questions
    assert q["text"] == "There is a cabinet where Desk was in Office. Did it take its place?" and told(plan, "new") == []
    assert do(floors, plan, {0: 0})["desk"]["kind"] == "cabinet"


def test_a_hidden_front_reads_the_turn_closest_to_the_known_one():
    for turn, size in ((180, [2, 0.9]), (90, [0.9, 2]), (270, [0.9, 2])):
        assert scan([*without("sofa"), seen("sofa", 1.5, 1, size, turn=turn)])[1].questions == []
    [q] = scan([*without("sofa"), seen("sofa", 1.5, 1, turn=180, front=True)])[1].questions
    assert "turned by 180°" in q["text"]


def test_a_robot_vacuum_is_never_moved_or_doubled():
    robot = thing("robot", "robot_vacuum", 1, 4.5, entity_id="vacuum.r")
    _, plan = scan([*AS_IS, seen("robot_vacuum", 9, 3)], house([*FIRST, robot]))
    assert plan.questions == [] and plan.changes == []
    assert scan(AS_IS, house([*FIRST, robot]))[1].questions == []


def test_a_scan_that_is_not_sure_asks():
    floors, plan = scan([*AS_IS, seen("armchair", 5, 2.5, sure=0.3)])
    assert plan.questions[0]["text"] == "The scan is not sure: is there an armchair at A?" and told(plan, "new") == []


# --- a floor, a room, one object, one part ------------------------------------------------

def bytes_of(floors, but=()):
    return {o["id"]: json.dumps(o) for f in floors for o in f.items if o["id"] not in but}


@pytest.mark.parametrize("scope, may", [({"floor": 2}, {"bed", "night"}), ({"room": "Office"}, {"desk", "chair"}), ({"id": "unit"}, {"unit", "tv"}), ({"id": "tv"}, {"tv"})])
def test_nothing_outside_the_scope_changes_whatever_the_scan_saw(scope, may):
    dice = random.Random(7)
    for _ in range(30):
        found = [seen(t["kind"], dice.uniform(0.5, 9.5), dice.uniform(0.5, 4.5), floor=t["floor"]) for t in AS_IS if dice.random() < 0.8]
        floors = house()
        before = bytes_of(floors, may)
        _, plan = scan(found, floors, scope=scope)
        assert plan.may_change == may
        for answers in itertools.product(*(range(len(q["answers"])) for q in plan.questions[:4])):
            floors = house()
            do(floors, plan, dict(enumerate(answers)))
            now = bytes_of(floors)
            assert {i: now[i] for i in before} == before


def test_one_part_scanned_again_leaves_the_rest_byte_for_byte():
    floors = house()
    before = bytes_of(floors, {"tv"})
    _, plan = scan([seen("tv", 3.2, 4.6, [1.2, 0.1]), seen("tv_unit", 3, 4.2), seen("sofa", 4, 2)], floors, scope={"id": "tv"})
    do(floors, plan, {0: 0})
    assert at(floors, "tv") == [3.2, 4.6] and bytes_of(floors, {"tv"}) == before


def test_what_is_new_on_a_scanned_object_becomes_its_part():
    floors, plan = scan([seen("tv_unit", 3, 4.5), seen("computer", 2.6, 4.5), seen("plant", 9, 4)], scope={"id": "unit"}, clear=lambda *_: 0.0)
    do(floors, plan)
    [new] = [o for o in floors[0].items if o.get("source") == "scan" and o["id"] != "plant"]
    assert (new["kind"], new["part_of"]) == ("computer", "unit")


def test_a_new_thing_that_may_have_come_from_outside_says_so():
    _, plan = scan([seen("desk", 8, 1), seen("office_chair", 8, 2), seen("floor_lamp", 9, 4)], scope={"room": "Office"})
    assert plan.changes[0]["why"] == "it may be Reading lamp, which stands outside of what was scanned"


def test_an_operation_outside_the_scope_is_refused():
    floors, plan = scan(AS_IS, scope={"room": "Office"})
    with pytest.raises(ob.ObjectError, match="Outside of what was scanned: Sofa"):
        rescan.checked(floors, [{"do": "move", "id": "sofa", "by": [1, 0]}], plan)
    with pytest.raises(ob.ObjectError):
        scan(AS_IS, scope={"room": "Office", "floor": 1})


def test_the_next_scan_looks_for_what_none_has_seen():
    floors, plan = scan(without("floor_lamp"), scope={"floor": 1})
    do(floors, plan)
    assert [(t["id"], t["why"]) for t in rescan.worth_filming(floors)] == [("lamp", "no scan has seen it yet"), ("bed", "no scan has seen it yet")]
    floors[0].find("lamp")["scanned"] = "2026-12-01T10:00"
    assert rescan.worth_filming(floors, {"floor": 1})[0]["why"] == "the last scan did not see it"


def test_the_best_fit_is_the_cheapest_of_all():
    dice = random.Random(1)
    for _ in range(200):
        rows, cols = dice.randint(1, 5), dice.randint(5, 6)
        costs = [[dice.randint(0, 20) for _ in range(cols)] for _ in range(rows)]
        best = min(sum(costs[r][c] for r, c in enumerate(p)) for p in itertools.permutations(range(cols), rows))
        found = match.cheapest(costs)
        assert len(set(found)) == rows and sum(costs[r][c] for r, c in enumerate(found)) == best


def test_every_answer_of_a_wild_scan_can_be_done():
    """Whatever was scanned, nothing with a device goes without an answer that says so, and no operation fails."""
    dice = random.Random(3)
    for _ in range(150):
        found = [{**t, "at": [dice.uniform(0.3, 9.7), dice.uniform(0.3, 4.7)] if dice.random() < 0.5 else t["at"], "kind": dice.choice([t["kind"]] * 5 + ["shelf", "table"]),
                  "turn": dice.choice([0, 0, 90, 37]), "sure": dice.choice([1, 1, 0.3])} for t in AS_IS if dice.random() < 0.85]
        floors, plan = scan(found, clear=lambda floor, box, low, high: 1.0 if dice.random() < 0.7 else 0.2)
        after = do(floors, plan)
        assert {o["id"] for o in FIRST + SECOND} - set(after) <= {"plant"}
        do(floors, type(plan)(SCAN, plan.may_change, questions=plan.questions), {n: dice.randrange(len(q["answers"])) for n, q in enumerate(plan.questions)})
