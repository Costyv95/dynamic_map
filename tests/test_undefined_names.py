"""Every global name a Python module uses exists: most modules need Home Assistant to import, so a missed rename
would otherwise only show once deployed (#7665)."""
import builtins
import symtable
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = [p for d in ("custom_components", "house_app", "render", "scratch", "scripts") for p in sorted((ROOT / d).rglob("*.py"))
           if "node_modules" not in p.parts]
KNOWN = set(dir(builtins)) | {"__file__", "__path__", "__annotations__"}


def undefined(path: Path) -> list[str]:
    """`name (scope:line)` of every global the file reads but never defines."""
    source = path.read_text()
    if "import *" in source:
        return []
    top = symtable.symtable(source, str(path), "exec")
    scopes, defined, used = [top], set(KNOWN), {}
    while scopes:
        scope = scopes.pop()
        scopes += scope.get_children()
        for s in scope.get_symbols():
            is_global = scope is top or s.is_global()
            if is_global and (s.is_assigned() or s.is_imported() or s.is_namespace()):
                defined.add(s.get_name())
            elif is_global and s.is_referenced():
                used.setdefault(s.get_name(), f"{s.get_name()} ({scope.get_name()}:{scope.get_lineno()})")
    return sorted(text for name, text in used.items() if name not in defined)


class UndefinedNames(unittest.TestCase):
    def test_every_module(self):
        self.assertGreater(len(SOURCES), 20)
        self.assertEqual({str(p.relative_to(ROOT)): u for p in SOURCES if (u := undefined(p))}, {})

    def test_it_notices_a_missed_rename(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d, "m.py")
            f.write_text("from x import proxy_device\nLIMIT = 3\n\nclass S:\n    async def added(self):\n"
                         "        return _proxy_device(LIMIT), [n for n in range(2)], proxy_device\n")
            self.assertEqual(undefined(f), ["_proxy_device (added:5)"])


if __name__ == "__main__":
    unittest.main()
