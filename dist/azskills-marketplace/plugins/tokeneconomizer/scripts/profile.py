import os
from pathlib import Path
import sys


if sys.version_info < (3, 10):
    sys.exit("TokenEconomizer requires Python 3.10 or newer")

root = Path(__file__).resolve().parents[1]
library = root / "lib"
if not (library / "tokeneconomizer" / "plugin" / "hook.py").is_file():
    sys.exit("TokenEconomizer bundled Python package is missing")

os.umask(0o077)
if os.environ.get("AZSKILLS_TE_HOME"):
    os.environ["TOKENECONOMIZER_HOME"] = os.environ["AZSKILLS_TE_HOME"]
else:
    os.environ["TOKENECONOMIZER_HOME"] = str(Path.home() / ".azskills-tokeneconomizer")

os.environ.pop("TE_PLUGIN_ROOT", None)
os.environ.pop("TE_CORE_PATH", None)
os.environ.update({
    "TE_MICROSKILLS": "envfacts",
    "TE_TOOLPRUNE": "off",
    "TE_LOOPGUARD": "off",
    "TE_FEEDBACK": "off",
    "TE_LOCAL_MODEL": "off",
    "TE_HISTORY_IMPORT": "off",
    "TE_REPOMAP": "off",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHONPATH": str(library),
})
sys.path.insert(0, str(library))

if sys.argv[1] == "hook":
    from tokeneconomizer.plugin import context, hook

    context._RUN_CLI = "import sys; sys.dont_write_bytecode = True; " + context._RUN_CLI

    sys.exit(hook.main(["--host", "codex"]))

from tokeneconomizer.plugin import cli

sys.exit(cli.main(["--host", "codex", "--cwd", os.getcwd(), "status"]))
