import type { AsyncUnionScenarioOptions, WantBase } from "../../../src/index.js";
import type { AsyncUnionWalkOptions } from "../../../src/playwright.js";

class SecretDate extends Date { #secret = 1; }
type Result = { kind: "date"; value: SecretDate } | { kind: "text"; value: string };
type Missing = { kind: "date"; value: Date } | { kind: "text"; value: string };

const wrong: WantBase<Result> = { kind: "date", value: new Date() };
type WrongScenario = AsyncUnionScenarioOptions<"neg.nominal", { ok: 1 }, void, Promise<Result>, Missing>;
type WrongWalk = AsyncUnionWalkOptions<Promise<Result>, Missing>;
void wrong;
