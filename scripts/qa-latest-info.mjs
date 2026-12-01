export default async function run(page, ui) {
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 4000 });
  } catch {}
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    const s = document.querySelector("#latest-release");
    if (s) s.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => {
    const grid = document.querySelector(".release-grid");
    const infoEl = document.querySelector("#latest-release .info-container");
    const title = document.querySelector(".release-title");
    const audio = document.querySelector("#latest-release audio");
    const r = (e) =>
      e ? JSON.parse(JSON.stringify(e.getBoundingClientRect())) : null;
    const st = (e) =>
      e
        ? ((cs) => ({
            opacity: cs.opacity,
            transform: cs.transform,
            display: cs.display,
          }))(getComputedStyle(e))
        : null;
    return {
      gridCols: getComputedStyle(grid).gridTemplateColumns,
      infoRect: r(infoEl),
      infoStyle: st(infoEl),
      titleText: title?.textContent,
      audioSrc: audio?.getAttribute("src")?.slice(0, 60),
      sectionHTMLLen:
        document.querySelector("#latest-release")?.innerHTML.length,
    };
  });
  await page
    .locator("#latest-release")
    .screenshot({ path: ".tmp-latest-info.png" });
  return info;
}
