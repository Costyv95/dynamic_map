"""Which Home Assistant entities belong to an object: the operations link and unlink of object_ops.py."""
from __future__ import annotations

from .object_targets import Targets
from .objects import ObjectError


class Links(Targets):
    def _entity(self, eid):
        if not isinstance(eid, str) or not self.entity_exists(eid):
            raise ObjectError(f"No entity {eid} in Home Assistant")
        return eid

    def link(self, op):
        floor, obj = self.single(op)
        eid = self._entity(op.get("entity_id"))
        for f in self.floors:
            for other in f.items:
                if other is not obj and eid in f.entities(other):
                    raise ObjectError(f"{eid} already belongs to {other.get('name') or other['id']} ({other['id']}): unlink it there first")
        if eid in floor.entities(obj):
            return
        self._drop_gone(obj)
        if op.get("why"):
            obj["matched"] = {"entity_id": eid, "why": str(op["why"]), "unconfirmed": True}
        if obj.get("entity_id"):
            obj["entities"] = [*(obj.get("entities") or ()), eid]
        else:
            obj["entity_id"] = eid
        self.touch([obj])

    def _drop_gone(self, obj):
        """Entities no longer in Home Assistant make room for the new device."""
        left = [e for e in (obj.pop("entity_id", None), *obj.pop("entities", ())) if e and self.entity_exists(e)]
        self._show(obj, left)

    @staticmethod
    def _show(obj, entities):
        if entities:
            obj["entity_id"] = entities[0]
        if entities[1:]:
            obj["entities"] = entities[1:]
        if (obj.get("matched") or {}).get("entity_id") not in entities:
            obj.pop("matched", None)

    def unlink(self, op):
        _, obj = self.single(op)
        eid, more = op.get("entity_id"), obj.get("entities") or []
        if eid and eid != obj.get("entity_id") and eid not in more:
            raise ObjectError(f"{eid} is not linked to {obj.get('name') or obj['id']}")
        left = [e for e in [obj.get("entity_id"), *more] if e and eid and e != eid]
        obj.pop("entity_id", None)
        obj.pop("entities", None)
        self._show(obj, left)
        self.touch([obj])
