"""Exercise the interactive Linux bridge in an isolated home. Requires pexpect."""
import os
import re
import tempfile
from pathlib import Path

import pexpect

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as home:
    folder = Path(home, "TempleOS")
    folder.mkdir(mode=0o700)
    note = folder / "notes2.TXT"
    note.touch()
    env = dict(os.environ, HOME=home, TERM="xterm-256color", NO_COLOR="1")
    term = pexpect.spawn("node", ["prompt.cjs", "--mount"], cwd=str(root),
                         env=env, encoding="utf-8", timeout=15, dimensions=(28, 100))

    def command(text, expected):
        term.send(text)
        term.expect_exact(expected)

    try:
        term.expect_exact("Mounted ~/TempleOS")
        command('Cd("Linux");\r', "T:/Home/Linux>")
        command("Dir;\r", "0000 notes2.TXT")
        note.write_text("Hello back!\n")
        command('Type("notes2.TXT");\r', "Hello back!")
        replacement = folder / "temp"
        replacement.write_text("Hello again\n")
        replacement.replace(note)
        command('Type("notes2.TXT");\r', "Hello again")
        command('Ed("notes2.TXT");\r', "Esc save")
        term.send("New ")
        command("\x1b", "Saved ~/TempleOS/notes2.TXT")
        assert note.read_text() == "New Hello again\n"
        note.rename(folder / "renamed.TXT")
        command('Type("renamed.TXT");\r', "Hello again")
        (folder / "renamed.TXT").unlink()
        command("Clear;\r", "T:/Home/Linux>")
        command("Dir;\r", "Directory of T:/Home/Linux")
        term.expect_exact("T:/Home/Linux>")
        listing = re.sub(r"\x1b\[[?;0-9]*[a-zA-Z]", "", term.before)
        assert "renamed.TXT" not in listing and "notes2.TXT" not in listing, listing
        term.send("\x03")
        term.expect(pexpect.EOF)
        term.close()
        assert term.exitstatus == 0
        print("PASS live edits, replacement, Ed save, rename and deletion")
    finally:
        term.close(force=True)
