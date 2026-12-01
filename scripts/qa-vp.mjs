export default async function run(page, ui) {
  await page.waitForTimeout(1500);
  await page.evaluate(() =>
    document
      .querySelector(".quotes-section .section-hero")
      ?.scrollIntoView({ block: "start" }),
  );
  await page.waitForTimeout(800);
  const probe = await page.evaluate(() => {
    const s = document.querySelector(".quotes-section .section-hero");
    const t = s.querySelector(".section-hero-title");
    const r = t.getBoundingClientRect();
    const midX = r.x + r.width / 2,
      midY = r.y + r.height / 2;
    const els = document
      .elementsFromPoint(midX, midY)
      .map((e) =>
        e.className && typeof e.className === "string"
          ? e.className
          : e.tagName,
      );
    const ts = getComputedStyle(t);
    return {
      els,
      color: ts.color,
      opacity: ts.opacity,
      visibility: ts.visibility,
      transform: ts.transform,
      webkitTextFillColor: ts.webkitTextFillColor,
      textShadow: ts.textShadow,
    };
  });
  await page.screenshot({ path: ".tmp-vp.png" });
  return probe;
}
