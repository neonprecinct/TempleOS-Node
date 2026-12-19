const { run } = require("./holyc.cjs");
const total = run("I64 Total(I64 qty,I64 cents){return qty*cents;} Total(3,1250);");
console.log(total.toString());
