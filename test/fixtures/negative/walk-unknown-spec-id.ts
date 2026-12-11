import { walk } from "@polku/evidence/playwright";

declare module "@polku/evidence" {
  interface SpecRegistry {
    "canon.walk.ok": true;
  }
}

walk({
  name: "registered walk spec compiles",
  run: async ({ page }) => ({ url: page.url() }),
  spec: ["canon.walk.ok"],
  want: () => ({ url: "https://example.test" }),
});

walk({
  name: "unregistered walk spec rejected",
  run: async ({ page }) => ({ url: page.url() }),
  spec: ["not.a.registered.canon.id"],
  want: () => ({ url: "https://example.test" }),
});
