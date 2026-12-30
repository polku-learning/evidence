import { walk } from "../../../src/playwright.js";

class BaseState {
  readonly url: string;
  private readonly secret: number;
  constructor(url: string, secret: number) {
    this.url = url;
    this.secret = secret;
  }
}

class ExtraState extends BaseState {
  readonly extra: string;
  constructor(url: string, secret: number, extra: string) {
    super(url, secret);
    this.extra = extra;
  }
}

walk({
  name: "nominal subclass with extra public field in walk want",
  run: async ({ page }) => new BaseState(page.url(), 1),
  spec: ["neg.extra-nominal-walk"],
  want: () => new ExtraState("https://example.com", 1, "bad"),
});
