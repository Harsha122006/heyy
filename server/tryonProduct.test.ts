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
import { productURL } from "./tryonProduct";
it("normalizes shared Myntra product URLs without changing the product ID", () => {
  expect(
    productURL(
      "Check this out https://www.myntra.com/mailers/shirts/jack-&-jones/style/24577032/buy?utm_source=share on Myntra"
    ).href
  ).toBe("https://www.myntra.com/shirts/jack-&-jones/style/24577032/buy");
  expect(() => productURL("https://example.test/")).toThrow();
});
it("picks embedded assets by exact Myntra style ID", () => {
  const pic =
    "https://assets.myntassets.com/v1/assets/images/24577032/2023/shirt.jpg";
  expect(
    candidates(
      JSON.stringify([pic.replace("24577032", "245770321"), pic]),
      new URL("https://www.myntra.com/shirts/brand/item/24577032/buy")
    )
  ).toEqual([pic]);
});
