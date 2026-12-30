import { walk } from "../../../src/playwright.js";

walk({
  name: "rejects outcome control on scoped WalkTestInfo",
  run: async ({ testInfo }) => {
    testInfo.fail(true, "known");
    testInfo.skip();
    testInfo.fixme();
    testInfo.slow();
    testInfo.setTimeout(1000);
    testInfo.expectedStatus = "failed";
    return { value: 1 };
  },
  spec: ["neg.walk.testinfo-outcome"],
  want: () => ({ value: 1 }),
});
