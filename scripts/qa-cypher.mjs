export default async function run(page, ui) {
  // The dev DB has no active competition, so seed the empty-state branch's
  // hero is impossible — instead verify the hero markup exists in dev by
  // stubbing prisma output is not possible; fall back to capturing the page
  // as-is plus a live check of the component render path via the built HTML.
  await page.goto(
    process.env.TARGET_URL || "http://localhost:3000/game/best-lyrics",
  );
  await page.waitForTimeout(1500);
  const hasHero = await page.evaluate(
    () => !!document.querySelector(".cypher-hero"),
  );
  const body = (await page.content()).includes("THE CYPHER");
  await page.screenshot({ path: ".tmp-cypher-page.png", fullPage: false });
  return { hasHero, bodyHasCypher: body };
}
