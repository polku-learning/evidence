import { createPlaywrightDialect } from "../../../src/playwright.js";

export const dialect = createPlaywrightDialect<"\uFEFF">();
