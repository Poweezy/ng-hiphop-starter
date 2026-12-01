export default async function run(page, ui) {
  // Dismiss cookie banner
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 4000 });
  } catch {}
  await page.waitForTimeout(400);
  const results = {};
  const shots = [
    ["desktop", 1280, 900],
    ["tablet", 820, 1000],
    ["mobile", 390, 844],
  ];
  for (const [name, w, h] of shots) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("http://localhost:3000/", {
      waitUntil: "domcontentloaded",
    });
    try {
      await page
        .getByRole("button", { name: "Accept All" })
        .click({ timeout: 4000 });
    } catch {}
    await page.waitForTimeout(2500);
    // Find overflowing elements (exclude hero image drift transforms)
    results[name] = await page.evaluate(() => {
      const doc = document.documentElement;
      const overflow = doc.scrollWidth > doc.clientWidth;
      let culprits = [];
      if (overflow) {
        culprits = Array.from(document.querySelectorAll("*"))
          .filter(
            (e) =>
              e.getBoundingClientRect().right > doc.clientWidth + 2 ||
              e.getBoundingClientRect().left < -2,
          )
          .slice(0, 8)
          .map(
            (e) =>
              `${e.tagName}.${(typeof e.className === "string" ? e.className : "").split(" ").slice(0, 2).join(".")}`,
          );
      }
      const s = document.querySelector("#community-quotes");
      if (s) window.scrollTo({ top: s.offsetTop - 80, behavior: "instant" });
      return { overflow, culprits };
    });
    await page.waitForTimeout(600);
    await page
      .locator("#community-quotes")
      .screenshot({ path: `.tmp-community-${name}.png` });
  }
  return results;
}
