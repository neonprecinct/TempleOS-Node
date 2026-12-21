# TempleOS prompt for Node.js

Open a terminal in the repository root and run `node prompt.cjs`.
This text interface boots the TempleOS WebAssembly port into an in-memory
Live CD session and skips the installer and tour. It needs Node.js and
the included runtime.wasm file. No npm install or web server is needed.

At the T:/Home> prompt, try each line separately.

```c
6*7;
"Hello from TempleOS!\n";
I64 Sq(I64 n){return n*n;}
Sq(12);
Cd("..");
Dir;
```

You should see 42, the greeting, 144 and a listing of T:/. Run `GetKey;`
and then press lowercase a without Enter to see 97. Try `Sleep(200);42;`
to test a timed wait. Type `Clear;` to clear the guest terminal.

- Use the arrow keys, Backspace, Home, End and Delete to edit a command.
- Up recalls the previous command. Esc clears a pending prompt line.
- To try the editor, run `Ed("Test.HC");`, type `6*7;` and press Esc or
  Ctrl+E. Both save to the session's virtual disk and return to the prompt.
  Run `#include "Test.HC";` to see 42. Use the shared folder below to keep
  your work after quitting Node.
- Ctrl+B interrupts a waiting command and can discard an edit.
  Ctrl+C or Ctrl+D ends the Node session.
- Use an 80 x 24 or larger terminal for the best fit.
- To capture the last screen in a shell, run `printf '6*7;\n' | node prompt.cjs`.

### Share text with Linux

In a Linux terminal, run `node prompt.cjs --mount`. This creates
`~/TempleOS` and copies supported files into `T:/Home/Linux`. Without
`--mount`, the entire session stays in memory. Before switching versions,
copy anything important out of an older session while it is still running.

From the `T:/Home>` prompt, enter this command.

```c
Ed("Linux/notes.TXT");
```

Type your text and press **Esc** or **Ctrl+E** to save and close Ed.
Look for the saved filename on the bottom line. Open a second Linux
terminal and run `nano ~/TempleOS/notes.TXT` or `vi ~/TempleOS/notes.TXT`.
Use uppercase `.TXT` to avoid Ed's "Not Text File" warning. The filenames
on both sides are case sensitive.

**Linux edits, renames and deletions sync automatically** before each
interactive TempleOS command runs. After saving in nano or vi, run
`Type("T:/Home/Linux/notes.TXT");` from any guest directory. If you
are at `T:/Home/Linux>`, `Type("notes.TXT");` works too. Press
**Ctrl+]**, release, then press **r** for a manual refresh.

For a quick test, leave the prompt running and use a second Linux
terminal to create a new file. The command below replaces the contents
of `example.TXT` if it already exists.

```sh
echo "Hello back!" > ~/TempleOS/example.TXT
```

Run `Type("T:/Home/Linux/example.TXT");` in TempleOS. You should see
`Hello back!`. The 12 bytes, including the newline, show as `000C` in
a directory listing.

To write HolyC in Linux, run `nano ~/TempleOS/Hello.HC`, enter `6*7;`
and save. Run `#include "Linux/Hello.HC";` at `T:/Home>` to get 42.
Only run files you trust. Loading the folder itself does not execute them.

- To save the visible guest text, press **Ctrl+]** then **w**. Look for
  `Screen-<timestamp>.txt` in `~/TempleOS`. Non-ASCII glyphs become `?`.
- Guest saves are copied to Linux when control returns to the prompt.
  Wait for a save message before quitting. Save in one editor at a time.
  Open editor buffers and running programs keep their current contents.
  If the Linux file changes or is deleted while you are editing in Ed,
  your changed text goes to a timestamped copy when you save. The same
  protection applies if a command
  immediately overwrites a newly imported change. Run `Dir("T:/Home/Linux/*");`
  to see both files.
- This shares one folder of plain ASCII files, including tabs and line
  breaks, up to 1 MiB each. Use .TXT, .HC, .HH, .IN, .PRJ, .DD, .MD,
  .CSV or .LOG in either case. Plain text .DD files work. Rich documents
  containing binary data are skipped. Names must start with a letter or
  digit and use up to 37 characters including the extension. Letters,
  digits, spaces, dots, underscores and hyphens are allowed.
- Use a directory you own with no group or other write access. Only
  regular files you own with one link are shared. Subdirectories and links
  are skipped. The guest directory has room for 61 files. Check the
  status line for skipped files.
- Delete files in `~/TempleOS` on Linux. On your next prompt command,
  the matching synced copies disappear from `T:/Home/Linux`. To check,
  run `Dir("T:/Home/Linux/*");`. Opening a missing name in Ed can create
  a new file when you save. Renaming a Linux file also updates its name
  in TempleOS. The host keeps unsaved guest edits.
- Deleting a file with `Del` in TempleOS affects just the virtual disk.
  Linux keeps the original. Press **Ctrl+]** then **r** to load it again.
- Use a dedicated folder with files you trust and keep backups. HolyC
  programs in a mounted session can read and update shared text files.
  All other guest files and definitions remain temporary.

### Pull-down menus

Press **F10** to open the current guest menu. If your terminal takes F10,
press **Ctrl+]**, release it and press **0**. Move between headings with
Left and Right. Use Down and Up to choose a command, then press Enter.
Esc closes the menu and keeps a partly typed line.

Try **View → FileMgr** or **Help → Help**. Some actions need an editable
document. Applications may supply their own menu labels. The selected
heading appears in brackets and the current item has a `>` marker.
Long lists scroll even in a 48 by 12 terminal. This keyboard interface
also works with `NO_COLOR=1`.

### Function keys and shortcuts

At the prompt or in `Ed("Word.DD");`, press **F7** for a word or
**Shift+F7** for a Bible passage. Esc clears a word at the prompt.
In Ed, Esc saves and closes the document. The saved file stays in the
virtual disk for this Node session. Run `Type("Word.DD");` to see it.

The terminal forwards F1 through F12, navigation keys, and Shift, Ctrl
and Alt combinations. The active TempleOS program decides their meaning.
For example, F1 at an empty prompt opens Help and Shift+F1 opens About.
F6 and Shift+F6 start the song and drawing commands. The text terminal
can show their forms, but has no sound or graphics.

Some desktop shortcuts never reach Node. Others share a terminal sequence,
especially Esc and Shift+Esc. **Use the fallback for Shift+Esc to avoid
saving by accident.** Press Ctrl+] once, release it, then type the rest
of the sequence one key at a time.

| Guest action | Fallback keys in order |
| --- | --- |
| F7 | Ctrl+] then 7 |
| Shift+F7 | Ctrl+] then s then 7 |
| F1 through F10 | Ctrl+] then 1 through 9 or 0 |
| F11 or F12 | Ctrl+] then - or = |
| Shift+Esc to cancel Ed without saving | Ctrl+] then s then Esc |
| Alt+Backspace to undo | Ctrl+] then a then Backspace |
| Shift+Alt+Backspace to redo | Ctrl+] then s then a then Backspace |
| Send Ctrl+C to the guest | Ctrl+] then Ctrl+C |

After Ctrl+], the status line shows the selected modifiers. Lowercase
s, c and a toggle Shift, Ctrl and Alt. Press Space to take the next key
literally, e.g. Ctrl+] then c then Space then 7 for Ctrl+7. Press Ctrl+]
again to cancel the sequence. The fallback applies to one key only.
A terminal cannot reliably report held keys, individual key releases or
every desktop shortcut. The host sends a press and release for each key
reported to a running program.

### Session limits

The prompt and its output are read from the guest's text screen. The Node
host sends keyboard input to the guest and services its timers. Only files
saved to Linux with `--mount` persist after exit. Use trusted HolyC snippets.
This text interface accepts ASCII and does not reproduce
graphics, mouse input, sound or the complete desktop.

This host targets the screen layout of the runtime in the HolyC Node demo.
It checks the expected boot screen before enabling terminal input.
The runtime contains the TempleOS V5.03 Wasm port by neonprecinct and
its compressed RedSea volume, based on the work of Terry A. Davis.
Source and version are available at
https://github.com/neonprecinct/TemplsOSWASM/tree/ad3f628023238c89a78e74b6781861a539979571
