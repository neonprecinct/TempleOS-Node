# TempleDB

TempleDB is a small web catalog backed by a file database written in HolyC.
Both editions run the same `TempleDB.HC` in the WebAssembly port of TempleOS
V5.03. Pick one based on where you want the database to live.

| Edition | Where TempleOS runs | Where edits persist |
| --- | --- | --- |
| Local server | One Node.js process on Linux | `~/TempleOS/TempleDB.TXT` |
| Static site | A Web Worker in the visitor's tab | IndexedDB in that browser profile, keyed by site and directory |

## Follow a browser query

On the [project page](https://neonprecinct.github.io/TempleOS-Node/),
try the Maze search and choose **Inspect trace**. The link selects that
request even if another search has finished since. **Follow latest**
returns to live updates. Open the [library](https://neonprecinct.github.io/TempleOS-Node/database/)
and the [monitor](https://neonprecinct.github.io/TempleOS-Node/database/live.html)
in the same browser profile. Rename Maze to Maze 2 and select the UPDATE
in **Recent requests**. Blue text on yellow marks the HolyC source,
guest counts, output and trace. Timing and storage status come from the host.

For each request the worker puts a new ticket in `WebTicket.TXT`.
HolyC reads `Request.TXT` and writes `Trace.TXT` on the RedSea disk.
The worker checks the ticket, row count, result IDs and byte count against
the output. IndexedDB commits the event and any changed table together.
Only then does the monitor show the save. It reads the last 12 successful
requests every 600 ms while visible, including search terms, titles and
request excerpts. **Clear history** removes those traces and preserves the
catalog. **Database → Query log** shows operations in the library tab.

## Watch HolyC synchronize the database

From the repository root, start the local server with tracing enabled.
Stop any previous TempleDB server first. The database stays at
`~/TempleOS/TempleDB.TXT`.

```sh
node server.cjs --trace
```

Open [HolyC live](http://127.0.0.1:3210/live) and click **Open library**
to open a second tab. Try renaming **Maze** to **Maze 2**. Select the
**UPDATE** row under **Recent requests** in the monitor. The library
usually issues a follow-up SELECT to redraw the page. The UPDATE shows
the original title, the new title and the save acknowledgment returned
by HolyC. To see the Linux copy, run `head -n 2 ~/TempleOS/TempleDB.TXT`
in a second terminal.

Use **Sync now** to check for a valid Linux edit and bring it into
TempleOS. The next database operation also does this automatically.
A check never forces a save over an external edit. Re-run a search to
refresh the displayed results. While the monitor is visible it checks
for new events every 600 ms. The server does no file polling when idle.

| Guest acknowledgment | Meaning |
| --- | --- |
| ACK 1 | The two copies match. No write was needed. |
| ACK 2 | HolyC imported the Linux copy into TempleOS. |
| ACK 3 | HolyC created a new Linux file during startup. |
| ACK 4 | HolyC saved a change and the Linux host confirmed the write. |

A failed operation gets no acknowledgment. A read-only file, invalid
data or a conflicting version prevents the save. If publication succeeds
but the guest response cannot be verified, the monitor reports
**Save unconfirmed**. Check the file before retrying. If a file goes
missing while the server is running, restore it before restarting.
Startup uses seed records when no Linux file exists.

### How DbSync works

1. Node.js supplies a fresh ticket and a request. `DbRun()` in
   `TempleDB.HC` calls `DbSync(0,first)`. HolyC reads `L:/TempleDB.TXT`
   and compares it to `T:/Home/Linux/TempleDB.TXT` on the RedSea disk.
   It refreshes that copy only when the bytes differ.
2. HolyC scans the guest table and writes results or an edited table.
   It writes the ticket, operation, scanned row count, return value,
   output byte count and record IDs to `Trace.TXT`.
3. For an edit or first creation, `DbSync(1,0)` reads the guest table
   and calls `FileWrite("L:/TempleDB.TXT",old,size)`. The Node host
   validates the data, ticket, trace and prior version, then writes a
   temporary file, calls fsync on it and publishes the file. If the
   write fails, HolyC tries to restore the pre-edit guest copy.
4. The low 32 bits of the HolyC return value contain the result count
   or record ID. The high bits carry the acknowledgment. The host checks
   that the corresponding file operation actually took place.

The Node process opens and validates the Linux file. Its Wasm adapter in
`linux-file.cjs` accepts one virtual file during engine execution.
`L:` is local to the server and gives no access to other Linux paths.
The browser-only build uses IndexedDB separately.

The monitor keeps the last 12 events in memory, including request
snippets and titles. Click **Follow latest** to release a pinned event.
The source panel shows relevant excerpts from the loaded program. It
does not single-step the compiler. Terminal output with `--trace` can
include search terms and titles. Use sample data for demonstrations.

Request codes 0 through 3 mean SELECT, INSERT, UPDATE and DELETE.
Codes 4 and 5 run a full SELECT for manual sync and startup respectively.
The elapsed time includes transfer, compilation, execution and file I/O.
The trace helps you inspect a trusted local build. It cannot authenticate
a modified host.

## Start on Fedora

Open a terminal in the repository root and run

```sh
node server.cjs
```

Open **http://127.0.0.1:3210/**. Use Node.js 22.23.4 or newer on Linux.
The Wasm runtime and fonts are included. No npm install is needed.
Stop the server with Ctrl+C. To use another port, run
`PORT=4200 node server.cjs`.

A new database starts with 18 sample records pointing to files on the
bundled TempleOS disk. To start with zero records instead, use
`node server.cjs --empty` on the first run. This option leaves an existing
database alone. The Linux folder must belong to you and disallow writes
by other users. The server uses Linux /proc and a local process lock.

1. Search for **Maze**, open the result and choose **View source**. The
   app reads the corresponding file inside TempleOS. The viewer shows
   original text and DolDoc markup up to any embedded binary data.
2. Choose **Add entry**, give the record a title and save it. Open the
   record again to edit or delete it. Use the bookmark to put it in Saved.
   File paths are references. Adding a record does not create or run a program.
   Only paths in the bundled public catalog have a source preview.
3. Open **Database** to view records, inspect recent operations, see the
   actual guest file, read the HolyC engine, or export CSV. The times
   include guest request transfer, compilation and execution. The log
   holds the most recent 12 operations for this running instance.
4. Restart the server and search for your new entry. The Linux copy
   is read on startup. Valid changes to the file are picked up before
   the next request.

## Verify from the TempleOS prompt

Stop the server or leave it running for a read-only check. In another
terminal in this directory, start `node prompt.cjs --mount`. Run these lines
one at a time at the TempleOS prompt.

```c
Dir("T:/Home/Linux/*");
Type("T:/Home/Linux/TempleDB.TXT");
```

That is the same table the site uses. Use the web interface for edits so
the header, IDs and field layout remain valid. See the [prompt guide](prompt.md) for the
terminal controls. The general purpose prompt shares supported files in
the whole folder. The web server accesses only its own database file
there. The guest request, engine and result files stay in memory.

## Host on GitHub Pages

Build the landing page, examples, browser library and live monitor from
the repository root. For the standalone library and monitor, substitute
`node build-pages.cjs dist`. The full site puts the library at `database/`
and the monitor at `database/live.html`. Publish the contents of the output
directory, including `.nojekyll`, at the root of the `gh-pages` branch.
Assets use relative URLs so the site works under a repository path.

```sh
node build-site.cjs dist
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Use an empty output directory. Open **http://127.0.0.1:8080/**. A file
opened by double-clicking will not have the HTTP origin needed by the
worker. Use HTTPS or localhost and a current browser with WebAssembly,
Web Workers, IndexedDB and DecompressionStream. The first visit downloads
about 15 MiB for the compressed kernel and disk. Each tab boots its own
guest. Closing the tab ends that guest.

GitHub Pages serves the files. The Web Worker runs queries locally, so
there is no server process running on GitHub. Tabs in one profile at the
same site and path share the IndexedDB snapshot. Refresh to see another
tab's edits. Different profiles or devices have separate data. Clearing
site data, ending a private session, storage eviction, or changing site
address can lose access to edits. Export important records. The sample
catalog is public. Edits do not change the repository. Keep the included local server on loopback.

## How the harness works

- `public/app.js` requests rows. The Node edition uses HTTP. The static
  edition uses `pages/pages.js` to send the same requests to `pages/worker.js`.
- `prompt.cjs` boots the Node guest and exposes the RedSea file bridge.
  The worker boots the same self-contained Wasm in the static edition.
- `store.js` validates and transports data. It puts the engine and request
  on the guest disk. Only one fixed command reaches the compiler,
  `#include "Linux/Engine.HC";`. Browser input is passed as file data.
- `TempleDB.HC` implements a single-table, linear-scan database. `DbRun`
  reads the table with `FileRead`, filters by ID, category, saved flag and
  search text, and writes matching records to `Results.TXT`. Inserts,
  updates and deletes write the new table with `FileWrite`. On Linux,
  HolyC calls `DbSync` to request persistence through the virtual file.
  Sorting and pagination happen in the interface.
- `catalog.json` supplies first-run data and the public source allowlist.
  Changing it affects the initial contents of new databases. Existing
  databases keep their records.

## Build another page

From a page served by the Node server, use the HTTP API.

```js
const response = await fetch("/api/entries?q=maze&category=2");
const { rows, ms, version } = await response.json();
console.table(rows);
```

| Request | Returns |
| --- | --- |
| GET /api/entries | Rows, total, timing, version and byte count |
| GET /api/entries/1 | One selected entry |
| GET /api/entries/1/source | Source preview for a public catalog file |
| POST /api/sync | Check for Linux changes with a JSON body of `{}` and return the acknowledgment |
| GET /api/live | Recent requests, acknowledgments and HolyC source |
| GET /api/database | Guest table, engine source and query log |
| POST /api/entries | Insert and return the new ID |
| PUT /api/entries/1 | Replace a record |
| DELETE /api/entries/1 | Remove a record from the table |

Search uses `q` (100 characters maximum), `saved=1` for bookmarks and
`category` (0 all, 1 apps, 2 games, 3 demos, 4 docs, 5 music). Use the
latest response's `version` as the `If-Match` header when writing. A 409
means you should re-read before saving. For entry POST and PUT requests send
`Content-Type: application/json` and a complete entry.

```json
{"title":"My demo","category":3,"path":"T:/Home/Linux/Demo.HC","summary":"My first program","saved":false,"icon":8}
```

For another Node project you can also use `require("./database.cjs").openDB()`
in a single process. Call `db.query({q:"maze"})`, `db.info()`, `db.sync()` or
`db.change("INSERT",0,entry,version)`, then `db.close()`. Keep one instance
per process. Stop the server before using a separate writer.

## Storage and limits

The guest uses `T:/Home/Linux/TempleDB.TXT`. A header stores the next ID
and each following line is a tab-separated record with a six-digit ID,
category, saved flag, two-digit icon, UTC date, title, path and description.
String fields use JSON escapes without the outer quotes. Non-ASCII text is
escaped for the shared disk. Search folds ASCII case and matches literal
encoded substrings in title, path and description. Title length is 80,
path 145 and description 1,200 UTF-16 units. The limit is 300 records
or 256 KiB, whichever comes first.

Each query scans one table. Edits rewrite the file. The local server has
no authentication. Linux writes use a temporary file and
rename with a version check. Avoid simultaneous external writers. Back up
the Linux file before editing it. CSV is for export, not a restorable
disk snapshot. Keep private or sensitive data out of a public site.

## Tests and provenance

Run `node --test test/*.test.cjs`. These tests use isolated files, the
real Wasm compiler, the server and a separate TempleOS prompt. They cover
search, the source viewer, stale writes, restart, readback, external
edits, invalid database files and the empty catalog. Two control experiments change only the HolyC code. One
changes the search result and another removes the guest save call. With
that call removed the host refuses the edit and the Linux copy stays
unchanged. Additional checks cover write errors, conflicts, stale traces
and recovery. The optional browser checks use Python Playwright and
Chromium. Run `python3 test/sync-ui.py` for the Node monitor and
`python3 test/pages.py` for the standalone browser build. Run
`python3 test/site.py` to verify the complete site under a repository
subpath, including cross-tab updates, trace selection and history clearing.

TempleOS V5.03 and HolyC are the work of Terry A. Davis. The Wasm port is
[neonprecinct/TemplsOSWASM at ad3f628](https://github.com/neonprecinct/TemplsOSWASM/tree/ad3f628023238c89a78e74b6781861a539979571).
The included `build.cjs` repacks that checkout's kernel and RedSea volume.
The service numbers in this harness target that build. TempleDB is an
additional HolyC program. The fonts Inter, Jersey 10 and IBM Plex Mono are
bundled under the SIL Open Font License with notices in `public/fonts/`.
