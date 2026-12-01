import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Run against the dev server or an exported preview.
const url = new URL("/docs/select-aligned", process.argv[2] ?? "http://localhost:3000");
const viewport = { width: 1250, height: 305 };
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chrome" });

async function openSearchableSelect(hasTouch = false) {
  const page = await browser.newPage({ viewport, hasTouch, reducedMotion: "reduce" });
  await page.goto(url.href);
  await page.getByRole("checkbox", { name: "Search field" }).check();
  const trigger = page.locator('[data-slot="aligned-select-trigger"]');
  if (hasTouch) await trigger.tap();
  else await trigger.click();
  const list = page.getByRole("listbox");
  await list.waitFor();
  return { page, list };
}

try {
  const { page, list } = await openSearchableSelect();
  const arrows = ["up", "down"].map((direction) =>
    page.locator(`[data-slot="aligned-select-scroll-${direction}"]`),
  );
  const moveToMiddle = () => list.evaluate((element) => {
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
    return element.scrollTop;
  });

  await moveToMiddle();
  for (const arrow of arrows) await arrow.waitFor();
  const geometry = await list.evaluate((element) => {
    const popup = element.closest('[data-slot="aligned-select-content"]');
    const popupBox = popup.getBoundingClientRect();
    const listBox = element.getBoundingClientRect();
    const searchBox = popup.querySelector("input").getBoundingClientRect();
    return {
      popup: [popupBox.top, popupBox.bottom],
      list: [listBox.top, listBox.bottom],
      listLeft: listBox.left,
      listRight: listBox.right,
      searchBottom: searchBox.bottom,
    };
  });
  assert(geometry.popup[0] >= 0 && geometry.popup[1] <= viewport.height);
  assert(geometry.list[0] >= geometry.searchBottom && geometry.list[1] <= geometry.popup[1]);

  for (const [index, arrow] of arrows.entries()) {
    await page.mouse.move(0, 0);
    const before = await moveToMiddle();
    const box = await arrow.boundingBox();
    assert(box && box.y >= geometry.list[0] && box.y + box.height <= geometry.list[1]);
    assert(Math.abs(box.x - geometry.listLeft) <= 1 &&
      Math.abs(box.x + box.width - geometry.listRight) <= 1,
    "Each arrow must cover the full width of the scrollable list");
    const edge = index === 0 ? box.y : box.y + box.height;
    assert(Math.abs(edge - geometry.list[index]) <= 1, "Arrow must sit on its list edge");
    assert(await arrow.evaluate((element) => {
      const { left, width, top, height } = element.getBoundingClientRect();
      return [0.1, 0.5, 0.9].every((fraction) => element.contains(
        document.elementFromPoint(left + width * fraction, top + height / 2),
      ));
    }));
    await arrow.hover();
    await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2);
    const listHandle = await list.elementHandle();
    await page.waitForFunction(({ element, offset, upward }) =>
      upward ? element.scrollTop < offset : element.scrollTop > offset,
    { element: listHandle, offset: before, upward: index === 0 });
    await listHandle.dispose();
  }
  await page.close();

  const touch = await openSearchableSelect(true);
  assert.equal(await touch.page.locator('[data-slot^="aligned-select-scroll-"]').count(), 0);
  assert(await touch.list.evaluate((element) => {
    element.scrollTop = element.scrollHeight - element.clientHeight;
    return element.scrollTop > 0;
  }));
  console.log("Select Aligned short-viewport pointer and touch checks passed.");
} finally {
  await browser.close();
}
