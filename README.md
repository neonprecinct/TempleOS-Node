# TempleOS for Node.js

Run HolyC in a terminal, watch a maze solve itself, or try TempleDB. For this catalog, TempleOS takes the place of a separate database engine. Node.js loads the TempleOS V5.03 WebAssembly port and its RedSea disk. The TempleOS compiler runs the HolyC code.

**Try it in your browser** · [Project page](https://neonprecinct.github.io/TempleOS-Node/) · [Open TempleDB](https://neonprecinct.github.io/TempleOS-Node/database/) · [HolyC live](https://neonprecinct.github.io/TempleOS-Node/database/live.html)

Run a search and select **Inspect trace** on the project page. The monitor shows HolyC source, row counts, results and the trace in TempleOS blue on yellow. To follow new requests across tabs, select **Follow latest**.

Use Node.js 22.23.4 or newer. The runtime is included and the Node commands need no npm packages. Run them from the repository root. The shared folder and database server require Linux or WSL.

## Start with Maze

```sh
node maze.cjs 42
```

[**Maze**](maze.cjs) uses HolyC to carve a 300-room maze, search it breadth-first and trace the shortest route. Node draws the search and solution in the terminal. With seed 42 the route from **S** to **E** takes **128 steps**. Run `node maze.cjs` for a fresh maze or `node maze.cjs 42 --plain` for a printable map.

![A yellow trail marks the 128-step solution through the 300-room terminal maze for seed 42.](docs/screenshots/maze.png)

## Try the other programs

| Command | What to expect |
| --- | --- |
| `node holyc.cjs "6*7;"` | The HolyC compiler returns 42. |
| `node holyc.cjs total.HC` | Run a short HolyC file. The example returns 3750. |
| `node example.cjs` | Call a HolyC function from JavaScript. |
| `node bench.cjs` | Compare JavaScript Number, BigInt and HolyC on a repeated sum. |
| `node prompt.cjs` | Work at the interactive TempleOS text prompt. |
| `node prompt.cjs --mount` | Share supported text files with the Linux directory `~/TempleOS`. |
| `node server.cjs --trace` | Start TempleDB and the HolyC live monitor on localhost. |
| `node watch-templedb.cjs` | Watch the Linux database file for inserts, updates and deletes in another terminal. |

### Call HolyC from JavaScript

```js
const { run, createSession } = require("./holyc.cjs");
console.log(run("6*7;"));  // 42n

const evaluate = createSession();
evaluate("I64 Square(I64 n){return n*n;}");
console.log(evaluate("Square(12);"));  // 144n
```

Each `run` call starts a fresh guest. A session keeps its definitions between commands. Use trusted input. The [runner guide](docs/holyc.md) explains the single-line limit, 64-bit results and benchmark timings.

### Edit a file in TempleOS and Linux

Start `node prompt.cjs --mount`. At the initial `T:/Home>` prompt, enter `Ed("Linux/notes.TXT");`. Type a line and press Esc to save. Wait for the save message, edit `~/TempleOS/notes.TXT` in Linux, then run `Type("Linux/notes.TXT");` inside TempleOS.

![The TempleOS prompt evaluates Square(12) as 144, lists the shared directory and reads “Hello from Linux!” from notes.TXT.](docs/screenshots/prompt.png)

Use **F10** or **Ctrl+]** followed by **0** for File, Edit, Insert, Program, View and Help. The guest supplies the active menu. Use the arrows to navigate, Enter to select and Esc to close it.

The interactive prompt checks the shared directory before each command. Deleting a shared file on Linux removes the corresponding guest copy. Deleting a guest file leaves the Linux original intact. Use Ctrl+C to quit. The [prompt guide](docs/prompt.md) covers Ed, F7, Shift+F7, filename limits and conflicting edits.

### Watch TempleDB handle a request

Both versions run the same [HolyC program](TempleDB.HC) in TempleOS. Follow a search for **Maze** from the page to the database and back.

| Version | Search and response |
| --- | --- |
| [GitHub Pages](https://neonprecinct.github.io/TempleOS-Node/#how) | Page → Web Worker → HolyC in TempleOS → Web Worker → Page |
| Local server | Browser → Node.js → HolyC in TempleOS → Node.js → Browser |

The Web Worker or Node.js writes the search to `Request.TXT`. HolyC scans `TempleDB.TXT` and writes matching rows to `Results.TXT`. The worker or Node.js reads those rows and returns them to the page. `Results.TXT` stays on the RedSea disk in WebAssembly memory. Each search replaces it.

Start `node server.cjs --trace` and open the [library](http://127.0.0.1:3210/) and [HolyC live](http://127.0.0.1:3210/live).

![TempleDB’s library shows 18 sample entries, with Maze, Psalmody and Castle Frankenstein in the first row.](docs/screenshots/templedb.png)

Search for **Maze** in the library. The matching catalog entry points to the original TempleOS Maze demo on the bundled disk. The terminal example above has its own generator and solver.

Rename the entry to **Maze 2**. In the monitor, select the **UPDATE** request to inspect the HolyC trace and save acknowledgment.

![HolyC Live shows the Maze to Maze 2 update. HolyC scanned 18 rows, changed one and received ACK 4 confirming the Linux save.](docs/screenshots/holyc-live.png)

[TempleDB.HC](TempleDB.HC) searches and edits the table and requests synchronization. Node serves the local web app, validates data and performs Linux file I/O for `~/TempleOS/TempleDB.TXT`. Keep the server on localhost. It has no authentication.

The [TempleDB guide](docs/templedb.md) describes the API, backups, sync behavior and the optional static site. Build the project site with `node build-site.cjs dist` or the standalone catalog with `node build-pages.cjs dist`. Use an empty destination. Both static builds save edits in the browser.

## Verify the checkout

```sh
node --test test/*.test.cjs
```

The tests use temporary directories for file operations. Optional end-to-end checks include `python3 test/prompt.py` and `python3 test/menu.py` with Pexpect, plus `python3 test/sync-ui.py`, `python3 test/pages.py` and `python3 test/site.py` with Python Playwright and Chromium.

## Credits and runtime

Terry A. Davis created TempleOS and HolyC. The included [runtime](runtime.wasm) packages the kernel and disk from [neonprecinct/TemplsOSWASM at ad3f628](https://github.com/neonprecinct/TemplsOSWASM/tree/ad3f628023238c89a78e74b6781861a539979571). To reproduce it, check out that revision and run `node build.cjs /path/to/TemplsOSWASM`. The [font directory](public/fonts/) includes the licenses for Inter, Jersey 10 and IBM Plex Mono.
