export default async function run(page, ui) {
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 5000 });
  } catch {}
  // Give the server time to boot after restart
  for (let i = 0; i < 20; i++) {
    try {
      await page.goto("http://localhost:3000/", {
        waitUntil: "domcontentloaded",
        timeout: 10000,
      });
      break;
    } catch {
      await page.waitForTimeout(2000);
    }
  }
  try {
    await page
      .getByRole("button", { name: "Accept All" })
      .click({ timeout: 4000 });
  } catch {}
  await page.waitForTimeout(3000);
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 160));
  });
  const info = await page.evaluate(async () => {
    const imgs = Array.from(
      document.querySelectorAll("#latest-release img, #graffiti img"),
    );
    const results = [];
    for (const img of imgs.slice(0, 6)) {
      const status = await new Promise((res) => {
        if (img.complete) res(img.naturalWidth > 0 ? "ok" : "broken");
        else {
          img.onload = () => res("ok");
          img.onerror = () => res("broken");
        }
      });
      results.push({ cls: img.className.slice(0, 30), status });
    }
    return { imgCount: imgs.length, results };
  });
  await page.waitForTimeout(1200);
  await page
    .locator("#latest-release")
    .screenshot({ path: ".tmp-latest-img.png" });
  return { ...info, consoleErrors: errors.slice(0, 5) };
}
