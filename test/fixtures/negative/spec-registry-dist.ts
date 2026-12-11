import { property } from "@polku/evidence";

declare module "@polku/evidence" {
  interface SpecRegistry {
    "canon.ok": true;
  }
}

property({
  cases: [1, 2],
  name: "valid augmented spec passes",
  run: (x) => ({ value: x }),
  spec: ["canon.ok"],
  want: (x) => ({ value: x }),
});

property({
  cases: [1, 2],
  name: "unknown augmented spec rejected",
  run: (x) => ({ value: x }),
  spec: ["canon.unknown"],
  want: (x) => ({ value: x }),
});
