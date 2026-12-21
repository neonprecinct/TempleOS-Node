"""Test real xterm sequences and redirected function keys on a pseudoterminal."""
from pathlib import Path
import os
import tempfile

import pexpect


def check(cols, rows, colour):
    with tempfile.TemporaryDirectory() as home:
        env = dict(os.environ, HOME=home, TERM="xterm-256color", NO_COLOR="" if colour else "1")
        root = Path(__file__).resolve().parents[1]
        p = pexpect.spawn("node", ["prompt.cjs"], cwd=str(root), env=env,
                          encoding="utf-8", timeout=15, dimensions=(rows, cols))

        def key(seq, expected):
            p.send(seq)
            p.expect_exact(expected)

        try:
            p.expect_exact("T:/Home>")
            key("\x1b[21~", "[File]")
            p.expect_exact("SaveAs")
            for name in ("Edit", "Insert", "Program", "View", "Help"):
                key("\x1b[C", "[" + name + "]")
            key("\x1b[D", "[View]")
            key("\x1b[B" * 5, "> FileMgr")
            key("\r", "File Manager")
            key("\x1b", "T:/Home>")
            key("\x1d0", "[File]")
            key("\x1b[C" * 2, "[Insert]")
            key("\x1b[B" * 21, "> PageBreak")
            key("\x1b", "T:/Home>")
            key("1+", "1+")
            key("\x1d0", "[File]")
            key("2;\r", "=3")
            key('FileWrite("Test.HC","42;");\r', "T:/Home>")
            key('Ed("Test.HC");\r', "Esc save")
            key("7+", "7+")
            key("\x1b[21~", "[File]")
            key("\x1b[B" * 4, "> Exit")
            key("\r", "T:/Home>")
            key('#include "Test";\r', "=49")
            p.send("\x03")
            p.expect(pexpect.EOF)
            p.close()
            assert p.exitstatus == 0
            print(f"PASS {cols}x{rows} colour={colour}, F10, Ctrl+] 0, all headings, FileMgr, "
                  "long menu, dismiss and type, Ed save and include", flush=True)
        finally:
            p.close(force=True)


check(100, 28, True)
check(48, 12, False)
