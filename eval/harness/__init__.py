"""The prompt 07 evaluation harness. `eval/run_all.py` is the entry point.

Importing the package puts the model service (`services/ai`) and the bake-off
helpers (`eval/bakeoff`) on the import path, so each module can import them.
"""

import sys
from pathlib import Path

_EVAL = Path(__file__).resolve().parents[1]
for _path in (_EVAL.parent / "services" / "ai", _EVAL / "bakeoff"):
    if str(_path) not in sys.path:
        sys.path.append(str(_path))
