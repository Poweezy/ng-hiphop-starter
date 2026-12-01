export default async function run(page, ui) {
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 4000 });
  } catch {}
  await page.waitForTimeout(1500);
  const info = await page.evaluate(async () => {
    const s = document.querySelector("#latest-release");
    if (s) s.scrollIntoView({ block: "start", behavior: "instant" });
    const bg = document.querySelector(".release-bg-section");
    const cs = bg ? getComputedStyle(bg) : null;
    const img = cs?.backgroundImage?.match(/url\("?(.*?)"?\)/)?.[1];
    let imgStatus = null;
    if (img) {
      imgStatus = await new Promise((res) => {
        const i = new Image();
        i.onload = () =>
          res("loaded " + i.naturalWidth + "x" + i.naturalHeight);
        i.onerror = () => res("FAILED");
        i.src = img;
      });
    }
    const cover = document.querySelector(".cover-wrapper img");
    const coverStatus = cover
      ? await new Promise((res) => {
          if (cover.complete) res(cover.naturalWidth > 0 ? "loaded" : "broken");
          else {
            cover.onload = () => res("loaded");
            cover.onerror = () => res("broken");
          }
        })
      : "no-cover-img";
    return {
      bgImage: img,
      bgImageStatus: imgStatus,
      bgOpacity: cs?.opacity,
      coverStatus,
      coverSrc: cover?.currentSrc,
      sectionHeight: s?.getBoundingClientRect().height,
    };
  });
  await page.evaluate(() =>
    document
      .querySelector("#latest-release")
      ?.scrollIntoView({ block: "center" }),
  );
  await page.waitForTimeout(1000);
  await page.locator("#latest-release").screenshot({ path: ".tmp-latest.png" });
  return info;
}
