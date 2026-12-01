import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Run against the dev server or an exported preview.
const url = new URL("/docs/select", process.argv[2] ?? "http://localhost:3000");
const viewport = { width: 1250, height: 305 };
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: "chrome" });

async function checkConstrainedPanel(list, pinnedControls) {
  const getGeometry = async () => {
    const geometry = await list.evaluate((element) => {
      const popup = element.closest("[data-side]");
      const bounds = (node) => {
        const { top, bottom } = node.getBoundingClientRect();
        return [top, bottom];
      };
      return {
        popup: bounds(popup),
        list: bounds(element.parentElement),
        popupScrollTop: popup.scrollTop,
      };
    });
    const [top, bottom] = geometry.popup;
    assert(top >= 0 && bottom <= viewport.height, "The whole popup must fit the viewport");
    assert(geometry.list[0] >= top && geometry.list[1] <= bottom, "The list viewport must fit the popup");
    const controls = [];
    for (const control of pinnedControls) {
      const box = await control.boundingBox();
      assert(box && box.y >= top && box.y + box.height <= bottom, "Each pinned control must fit the popup");
      assert(await control.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      }), "Each pinned control must receive pointer input");
      controls.push(box);
    }
    return { ...geometry, controls };
  };

  const range = await list.evaluate((element) => {
    const scroller = element.parentElement;
    scroller.scrollTop = 0;
    return scroller.scrollHeight - scroller.clientHeight;
  });
  assert(range > 0, "The list must overflow in this viewport");
  const before = await getGeometry();
  const end = await list.evaluate((element) => {
    const scroller = element.parentElement;
    scroller.scrollTop = scroller.scrollHeight;
    return scroller.scrollTop;
  });
  assert(Math.abs(end - range) <= 1, "The list must scroll to its end");
  assert.deepEqual(await getGeometry(), before, "Scrolling options must keep the controls pinned");
}

try {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.goto(url.href);
  const list = page.getByRole("listbox");

  await page.getByRole("checkbox", { name: "Scrollable", exact: true }).check();
  await page.getByRole("checkbox", { name: "Search in panel", exact: true }).check();
  await page.getByRole("combobox", { name: "Fruit", exact: true }).click();
  const search = page.getByRole("textbox", { name: "Search options", exact: true });
  await list.waitFor();
  await search.and(page.locator(":focus")).waitFor();
  await checkConstrainedPanel(list, [search]);
  assert(await search.evaluate((element) => element === document.activeElement));
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Filter trigger", exact: true }).click();
  await page.getByRole("checkbox", { name: "Footer action", exact: true }).check();
  await page.getByRole("combobox", { name: "Filter projects", exact: true }).click();
  await list.waitFor();
  const archive = page.getByRole("button", { name: "Archive", exact: true });
  const clear = page.getByRole("button", { name: "Clear", exact: true });
  await checkConstrainedPanel(list, [archive, clear]);
  await clear.click();
  assert(await clear.isDisabled(), "Clear must reset the selection and keep the panel open");
  await archive.click();
  await list.waitFor({ state: "hidden" });

  console.log("Select short-viewport search and footer checks passed.");
} finally {
  await browser.close();
}
