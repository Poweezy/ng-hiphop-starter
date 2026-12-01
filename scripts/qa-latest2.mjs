export default async function run(page, ui) {
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 4000 });
  } catch {}
  await page.waitForTimeout(2000);
  // Scroll the section fully into view, then wait for any lazy-loaded
  // background layers to settle before reading computed styles.
  await page.evaluate(() => {
    const s = document.querySelector("#latest-release");
    if (s) s.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const bg = document.querySelector("#latest-release .release-bg-section");
    const cs = bg ? getComputedStyle(bg) : null;
    const styles = [];
    for (const sheet of document.styleSheets) {
      try {
        for (const rule of sheet.cssRules) {
          if (rule.selectorText?.includes("release-bg-section"))
            styles.push(rule.style.backgroundImage?.slice(0, 70));
        }
      } catch {}
    }
    return {
      exists: !!bg,
      computed: cs?.backgroundImage?.slice(0, 80) ?? null,
      cssRulesFound: styles,
    };
  });
  await page
    .locator("#latest-release")
    .screenshot({ path: ".tmp-latest2.png" });
  return info;
}
