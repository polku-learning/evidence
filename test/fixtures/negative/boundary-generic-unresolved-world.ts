import { mintRuntimeBoundary, type RuntimeBoundary, type ValidSpec } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const reversed = mintRuntimeBoundary<Promise<{id:number}>, "reversed">({kind:"reversed",open:()=>Promise.resolve({id:1})});
const unresolved = <K extends string, W>(
  kind: K & ValidSpec<K>,
  open: () => W
): RuntimeBoundary<K, W> => mintRuntimeBoundary<K,W>({kind,open});
const wrap = <K extends string, W>(
  kind: K & ValidSpec<K>,
  open: () => W
): RuntimeBoundary<K, Awaited<W>> => mintRuntimeBoundary<K,W>({kind,open});
const safe = wrap("generic",()=>Promise.resolve({id:2}));
scenario({boundary:safe,name:"resolved",spec:["negative.generic-world"],run:async w=>({id:await w.then(v=>v.id)}),want:()=>({id:2})});
void reversed; void unresolved;
