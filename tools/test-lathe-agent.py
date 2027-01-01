"""Exercise the CLI boundary without a Bloodlathe install or generated art."""
from contextlib import redirect_stderr
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import lathe_agent


class LatheAgent(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "trusted checkout"
        self.root.mkdir()
        self.exe = self.root / "bloodlathe"
        self.exe.write_text("""#!/usr/bin/env python3
from pathlib import Path
import json, sys
Path("received.json").write_text(json.dumps(sys.argv[1:]))
print(json.dumps({"command": sys.argv[1]}))
sys.exit(3 if sys.argv[1] == "result" else 0)
""")
        self.exe.chmod(0o755)
        self.opts = ["--root", str(self.root)]
        self.picture = self.root.parent / "test picture.png"
        self.picture.write_bytes(b"\x89PNG\r\n\x1a\n")
        self.answers = self.root.parent / "my answers.json"
        self.answers.write_text('{"shape":"animal"}')

    @unittest.skipIf(os.name == "nt", "Bloodlathe runs inside WSL on Windows")
    def test_command_line_preserves_argv_cwd_stdout_and_exit_code(self):
        cli = [sys.executable, str(Path(__file__).resolve().parents[1] / "roina"), "lathe"]
        line = "A red fox $(touch should-never-exist) & tail"
        result = subprocess.run(cli + ["start", "red-fox", os.path.relpath(self.picture), line,
            os.path.relpath(self.answers), *self.opts], capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(result.stdout), {"command": "start"})
        received = self.root / "received.json"
        self.assertEqual(json.loads(received.read_text()),
                         ["start", "red-fox", str(self.picture), line, str(self.answers)])
        self.assertFalse((self.root / "should-never-exist").exists())
        result = subprocess.run(cli + [*self.opts, "result", "red-fox", "--json"], capture_output=True)
        self.assertEqual(result.returncode, 3)
        self.assertEqual(json.loads(received.read_text()), ["result", "red-fox", "--json"])

    @patch.object(subprocess, "run")
    def test_local_commands(self, run):
        commands = [["questions"], ["skeletons"], ["orders", "red-fox", "body", "head"],
                    ["shape", "red-fox", "good"], ["far", "red-fox", "walk", "run"]]
        commands.extend(["questions", kind] for kind in lathe_agent.BODIES)
        commands.extend([cmd, "red-fox"] for cmd in ["next", "build", "check", "watch", "result"])
        for words in commands:
            lathe_agent.run([*words, *self.opts])
            run.assert_called_with([str(self.exe), *words], cwd=self.root, check=True)

    @patch.object(subprocess, "run")
    def test_reject_unsafe_or_malformed_requests_before_execution(self, run):
        for words in (["setup"], ["make", "fox"], ["questions", "car"], ["orders", "../fox"],
                      ["orders", "fox", "--draw"], ["far", "fox", "../run"], ["shape", "fox"],
                      ["build", "fox", "other"], ["check", "fox", "--json"], ["start", "fox"]):
            with self.subTest(words=words), redirect_stderr(io.StringIO()), self.assertRaises((ValueError, SystemExit)):
                lathe_agent.run(self.opts + words)
        with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            lathe_agent.run(["questions"])
        start = ["start", "fox", str(self.picture), "fox", str(self.answers)]
        self.answers.write_text("[]")
        with self.assertRaises(ValueError):
            lathe_agent.run(self.opts + start)
        self.picture.write_bytes(b"invalid")
        with self.assertRaisesRegex(ValueError, "PNG"):
            lathe_agent.run(self.opts + start)
        self.exe.unlink()
        with self.assertRaisesRegex(ValueError, "No Bloodlathe"):
            lathe_agent.run(self.opts + ["questions"])
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
