import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";

/** Builds a Document from an HTML string, as the extractor would see it in the page. */
export function docFrom(html: string, url = "https://shop.example/p/1"): Document {
  return new JSDOM(html, { url }).window.document;
}

/** Loads a saved vendor page from test/fixtures/ (tests run from the extension folder). */
export function fixture(name: string, url: string): Document {
  const html = readFileSync(resolve(process.cwd(), "test/fixtures", name), "utf8");
  return docFrom(html, url);
}
