import { describe, expect, it } from "vitest";
import { ANY_ID, builtPage, demoParams } from "./demo";
import routes from "./demo-routes.json";
import { plainPath } from "./path";

describe("browser demo routing", () => {
  it("maps any id to the one page that was built", () => {
    for (const route of routes) {
      expect(builtPage(`/${route}/abc-12/index.txt`)).toEqual({ file: `/${route}/${ANY_ID}/index.txt`, id: "abc-12" });
      expect(builtPage(`/${route}/7/`)).toEqual({ file: `/${route}/${ANY_ID}/`, id: "7" });
    }
  });

  it("leaves other pages, files and unsafe ids alone", () => {
    for (const path of ["/", "/cart/index.txt", `/${routes[0]}/index.txt`, `/${routes[0]}/${ANY_ID}/index.txt`, `/${routes[0]}/new/index.txt`, `/${routes[0]}/<b>/`, `/${routes[0]}/a/b/c`]) {
      expect(builtPage(path)).toBeNull();
    }
  });

  it("builds no stand-in pages in the normal app", () => expect(demoParams("id")).toEqual([]));
});

it("compares paths the same way with or without a trailing slash", () => {
  expect(["/", "/app/", "/app", "/search/"].map(plainPath)).toEqual(["/", "/app", "/app", "/search"]);
});
