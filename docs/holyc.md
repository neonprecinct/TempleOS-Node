# Try HolyC from Node.js

Run the commands below from the repository root. The runtime is included.
The demo runs offline and needs no npm packages.

```sh
node holyc.cjs
node holyc.cjs "6*7;"
node holyc.cjs total.HC
```

The output is 3750, 42 and 3750 respectively. Edit the arguments to
Total in total.HC, save it, and run the third command again.

## Call HolyC from JavaScript

Run `node example.cjs` to try the [included example](../example.cjs).

```js
const { run } = require("./holyc.cjs");
const total = run("I64 Total(I64 qty,I64 cents){return qty*cents;} Total(3,1250);");
console.log(total.toString());
```

## Scope

This demo runs a short trusted HolyC snippet through the real TempleOS
prompt compiler. Each call boots a fresh in-memory guest, so definitions
and disk changes are temporary. The host runs JavaScript synchronously.
The compiler emits Wasm which uses the guest's service functions.

Finish with an integer expression and a semicolon. The API returns the
raw 64-bit result as a JavaScript BigInt. The runner does not capture
screen output or support interactive programs, graphical apps, or an
HTTP framework. A return value alone does not diagnose all guest errors.
Use printable ASCII and at most 500 characters. Newlines and tabs turn into
spaces. Avoid // comments. The file mode is for short examples like total.HC.

## Origin and optional rebuild

The demo packages the WebAssembly runtime and RedSea volume from
https://github.com/neonprecinct/TemplsOSWASM/tree/e5f3a8f4dfc5dccd4adcc6464ac804873f31ec13
and adapts the Node host in tests/consolecheck.cjs. The TempleOS V5.03
source is by Terry A. Davis. The runtime.wasm file contains the original
module with a compressed disk in a custom section. It works without
a browser. To regenerate it from that checkout, run
`node build.cjs /path/to/TemplsOSWASM` from the demo directory.

## Compare repeated arithmetic

Run `node bench.cjs`. It sums 1 through 50,000, verifies the answers,
discards nine warmups and prints medians for 51 trials. A single guest
session stays open. The prompt time includes key delivery and compilation.
The execution time is the portion spent inside the top-level Wasm call,
including nested runtime work. These two times overlap. Startup is excluded.
Each prompt submission may generate a new module. JavaScript functions
run in the same Node process and can be optimized between trials.

![A terminal runs two HolyC examples, returning 42 and 3750, then compares the four timing measurements on Node.js 24.22.3.](screenshots/runner.png)

Times vary by machine and Node.js version. This is one workload. All sums fit exactly in Number, signed 64-bit
HolyC integers and BigInt. BigInt can represent larger integers than I64.
For repeated commands in your own code, use
`const evaluate = require("./holyc.cjs").createSession();` and call
`evaluate("6*7;")` on that same session. Only use trusted snippets.
