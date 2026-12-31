import { expect, it } from "vitest";
import { permitted, candidates } from "./tryonProduct";
it("only accepts HTTPS retail links and checks image hosts separately", () => {
  for (const link of [
    "http://amazon.in",
    "https://127.0.0.1",
    "https://amazon.in.example.com",
    "https://www.amazon.in@localhost",
    "https://amazon.in:8443",
    "https://user@amazon.in",
  ])
    expect(permitted(new URL(link), true)).toBe(false);
  const cdn = new URL("https://image.uniqlo.com/item.jpg");
  expect(permitted(cdn)).toBe(false);
  expect(permitted(cdn, true)).toBe(true);
});
it("extracts product references and drops unknown image destinations", () => {
  expect(
    candidates(
      `<meta content="/one.jpg" property="og:image"><meta name="twitter:image" content="https://localhost/a"><script type="application/ld+json">{"@type":"Product","image":[{"url":"/two.jpg"},"/one.jpg"]}</script>`,
      new URL("https://www.uniqlo.com/us/")
    )
  ).toEqual([
    "https://www.uniqlo.com/one.jpg",
    "https://www.uniqlo.com/two.jpg",
  ]);
});
