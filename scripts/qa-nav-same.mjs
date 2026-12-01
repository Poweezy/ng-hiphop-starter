export default async function run(page, ui) {
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 4000 });
  } catch {}
  await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 3000 });
  } catch {}
  await page.waitForTimeout(2000);
  // Scroll to top first so the click is a real "jump"
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(500);
  const link = page.locator(".nav-desktop-menu a", { hasText: "Community" });
  await link.click();
  try {
    await page.waitForFunction(
      () => {
        const s = document.querySelector("#community-quotes");
        if (!s) return false;
        const r = s.getBoundingClientRect();
        return r.top < window.innerHeight * 0.5 && r.bottom > 0;
      },
      { timeout: 8000 },
    );
  } catch {}
  await page.waitForTimeout(600);
  const result = await page.evaluate(() => {
    const r = document
      .querySelector("#community-quotes")
      ?.getBoundingClientRect();
    return {
      hash: document.location.hash,
      scrollY: Math.round(window.scrollY),
      sectionTop: r ? Math.round(r.top) : null,
      inView: r ? r.top < window.innerHeight * 0.5 && r.bottom > 0 : false,
    };
  });
  return result;
}
