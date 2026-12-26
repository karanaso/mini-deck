import { expect, test, type Page } from "@playwright/test";

import {
  addSlide,
  addText,
  collectPageErrors,
  createDeck,
  drawElement,
  editTextElement,
  elementCount,
  getCanvasBox,
  getViewUrl,
  insertEmoji,
  makeDeckLegacy,
  openDeck,
  seedUnownedDeckContent,
  selectElement,
  setNativeValue,
} from "./helpers";

async function beginSlideDrag(
  page: Page,
  fromIndex: number,
  targetIndex: number,
  placement: "before" | "after" | "past-end",
) {
  const handleBox = await page.getByTestId(`reorder-handle-${fromIndex}`).boundingBox();
  const targetBox = await page.getByTestId(`slide-${targetIndex}`).boundingBox();
  if (!handleBox || !targetBox) throw new Error("Slide rail controls are not visible");
  const x = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  const endY =
    placement === "before"
      ? targetBox.y + targetBox.height * 0.25
      : placement === "after"
        ? targetBox.y + targetBox.height * 0.75
        : targetBox.y + targetBox.height + 24;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x, endY, { steps: 10 });
  return { endY, x };
}

test("edits text, shapes, styles, transforms, undo, and slides", async ({ page }) => {
  const errors = collectPageErrors(page);
  await createDeck(page);

  const title = page.getByTestId("deck-title");
  await title.fill("Quarterly plan");
  await title.press("Enter");
  await expect(title).toHaveValue("Quarterly plan");

  await addText(page, { x: 420, y: 260 }, "Hello world");
  await expect(page.locator('[data-testid="element-list"] button')).toHaveCount(1);
  await expect(
    page.locator('[data-testid="element-list"] button').first(),
  ).toHaveAttribute("data-element-text", "Hello world");

  await drawElement(page, "rect", { x: 240, y: 360 }, { x: 420, y: 490 });
  await drawElement(page, "ellipse", { x: 480, y: 360 }, { x: 620, y: 470 });
  await drawElement(page, "arrow", { x: 680, y: 520 }, { x: 880, y: 620 });
  await expect.poll(() => elementCount(page)).toBe(4);

  // Style the rectangle.
  await selectElement(page, 1);
  await expect(page.getByTestId("style-panel")).toContainText("Rectangle");
  await setNativeValue(page, "style-fill", "#ef4444");
  await expect(
    page.locator('[data-testid="element-list"] button').nth(1),
  ).toHaveAttribute("data-element-fill", "#ef4444");

  // Nudge and undo.
  const before = await page
    .locator('[data-testid="element-list"] button')
    .nth(1)
    .getAttribute("data-element-x");
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () =>
      page.locator('[data-testid="element-list"] button').nth(1).getAttribute("data-element-x"),
    )
    .not.toBe(before);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () =>
      page.locator('[data-testid="element-list"] button').nth(1).getAttribute("data-element-x"),
    )
    .toBe(before);

  // Duplicate and delete.
  await page.getByTestId("duplicate-element").click();
  await expect.poll(() => elementCount(page)).toBe(5);
  await page.getByTestId("delete-element").click();
  await expect.poll(() => elementCount(page)).toBe(4);

  // Slides.
  await addSlide(page);
  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(2);
  await expect(page.getByTestId("slide-1")).toHaveAttribute("data-current", "true");
  await page.getByRole("button", { name: "Duplicate slide" }).click();
  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(3);
  await page.getByRole("button", { name: "Delete slide" }).click();
  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(2);
  await page.getByRole("button", { name: "Delete slide" }).click();
  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Delete slide" })).toBeDisabled();

  expect(errors).toEqual([]);
});

test("moves, resizes, and rotates an element", async ({ page }) => {
  await createDeck(page);
  await drawElement(page, "rect", { x: 300, y: 320 }, { x: 500, y: 460 });
  await selectElement(page, 0);
  const element = page.locator('[data-testid="element-list"] button').first();
  const transform = await page.getByTestId("canvas-stage").evaluate((stage) => ({
    scale: Number((stage as HTMLElement).dataset.scale),
    contentX: Number((stage as HTMLElement).dataset.contentX),
    contentY: Number((stage as HTMLElement).dataset.contentY),
  }));
  const box = await getCanvasBox(page);

  const startX = Number(await element.getAttribute("data-element-x"));
  const startY = Number(await element.getAttribute("data-element-y"));
  const width = Number(await element.getAttribute("data-element-width"));
  const height = Number(await element.getAttribute("data-element-height"));
  const center = {
    x: box.x + transform.contentX + (startX + width / 2) * transform.scale,
    y: box.y + transform.contentY + (startY + height / 2) * transform.scale,
  };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 80, center.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await element.getAttribute("data-element-x")))
    .toBeGreaterThan(startX + 100);

  const movedX = Number(await element.getAttribute("data-element-x"));
  const movedY = Number(await element.getAttribute("data-element-y"));
  const movedW = Number(await element.getAttribute("data-element-width"));
  const movedH = Number(await element.getAttribute("data-element-height"));
  const right = box.x + transform.contentX + (movedX + movedW) * transform.scale;
  const bottom = box.y + transform.contentY + (movedY + movedH) * transform.scale;
  await page.mouse.move(right, bottom);
  await page.mouse.down();
  await page.mouse.move(right + 50, bottom + 50, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await element.getAttribute("data-element-width")))
    .toBeGreaterThan(movedW + 40);
  await expect
    .poll(async () => Number(await element.getAttribute("data-element-height")))
    .toBeGreaterThan(movedH + 20);

  await setNativeValue(page, "style-rotation", "30");
  await expect(element).toHaveAttribute("data-element-rotation", "30");
  await expect(page.getByTestId("style-rotation")).toHaveValue("30");
});

test("presents slides and returns to the presented slide", async ({ page }) => {
  await createDeck(page);
  await addText(page, { x: 320, y: 260 }, "First slide");
  await addSlide(page);
  await addText(page, { x: 320, y: 260 }, "Second slide");
  await page.getByTestId("slide-0").click();

  await page.getByTestId("present-button").click();
  await expect(page.getByTestId("presentation")).toBeVisible();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("2 / 2")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("1 / 2")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("presentation")).toHaveCount(0);
  await expect(page.getByTestId("slide-0")).toHaveAttribute("data-current", "true");
});

test("clones a specific slide and keeps its content together", async ({ page }) => {
  await createDeck(page);
  const labels = [
    "Slide one",
    "Slide two",
    "Slide three",
    "Slide four",
    "Slide five",
  ];
  await addText(page, { x: 320, y: 260 }, labels[0]);
  for (const label of labels.slice(1)) {
    await addSlide(page);
    await addText(page, { x: 320, y: 260 }, label);
  }
  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(5);

  // Keyboard navigation reaches the per-slide clone control.
  const slideThree = page.getByTestId("slide-2");
  const slideThreeSelect = slideThree.getByRole("button", { name: "Go to slide 3" });
  await slideThreeSelect.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("clone-slide-2")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(6);
  await expect(page.getByTestId("slide-3")).toHaveAttribute("data-current", "true");
  await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
    "data-element-text",
    "Slide three",
  );

  const expectedOrder = [
    "Slide one",
    "Slide two",
    "Slide three",
    "Slide three",
    "Slide four",
    "Slide five",
  ];
  for (const [index, label] of expectedOrder.entries()) {
    await page.getByTestId(`slide-${index}`).getByRole("button", { name: /^Go to slide/ }).click();
    await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
      "data-element-text",
      label,
    );
  }

  await page.keyboard.press("Control+z");
  await expect(page.locator('[data-testid^="slide-"]')).toHaveCount(5);
  await page.getByTestId("slide-2").getByRole("button", { name: "Go to slide 3" }).click();
  await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
    "data-element-text",
    "Slide three",
  );
  await page.getByTestId("slide-3").getByRole("button", { name: "Go to slide 4" }).click();
  await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
    "data-element-text",
    "Slide four",
  );
});

test("reorders slides with the pointer and keeps their content together", async ({
  page,
}) => {
  await createDeck(page);
  await addText(page, { x: 320, y: 260 }, "Slide one text");
  await addSlide(page);
  await addText(page, { x: 320, y: 260 }, "Slide two text");
  await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
    "data-element-text",
    "Slide two text",
  );

  await beginSlideDrag(page, 1, 0, "before");
  await expect(page.getByTestId("reorder-indicator")).toHaveAttribute(
    "data-placement",
    "before",
  );
  await page.mouse.up();
  await expect(page.getByTestId("slide-0")).toHaveAttribute("data-current", "true");
  await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
    "data-element-text",
    "Slide two text",
  );
});

test("shows drag insertion feedback, drops past the end, and cancels on Escape", async ({
  page,
}) => {
  await createDeck(page);
  const labels = ["One", "Two", "Three", "Four"];
  await addText(page, { x: 320, y: 260 }, labels[0]);
  for (const label of labels.slice(1)) {
    await addSlide(page);
    await addText(page, { x: 320, y: 260 }, label);
  }

  // Drag slide 3 above slide 1.
  await beginSlideDrag(page, 2, 0, "before");
  await expect(page.getByTestId("reorder-indicator")).toBeVisible();
  await expect(page.getByTestId("reorder-indicator")).toHaveAttribute(
    "data-placement",
    "before",
  );
  await page.mouse.up();
  await expect(page.getByTestId("slide-0").getByRole("button", { name: "Go to slide 1" })).toBeVisible();

  const labelsAfterFirstDrag = ["Three", "One", "Two", "Four"];
  for (const [index, label] of labelsAfterFirstDrag.entries()) {
    await page
      .getByTestId(`slide-${index}`)
      .getByRole("button", { name: new RegExp(`^Go to slide ${index + 1}$`) })
      .click();
    await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
      "data-element-text",
      label,
    );
  }

  // Drag the first slide past the last slide.
  await beginSlideDrag(page, 0, 3, "past-end");
  await expect(page.getByTestId("reorder-indicator")).toHaveAttribute(
    "data-placement",
    "after",
  );
  await page.mouse.up();
  const labelsAfterEndDrop = ["One", "Two", "Four", "Three"];
  for (const [index, label] of labelsAfterEndDrop.entries()) {
    await page
      .getByTestId(`slide-${index}`)
      .getByRole("button", { name: new RegExp(`^Go to slide ${index + 1}$`) })
      .click();
    await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
      "data-element-text",
      label,
    );
  }

  // Cancel an in-progress drag with Escape.
  await beginSlideDrag(page, 0, 1, "after");
  await expect(page.getByTestId("reorder-indicator")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("reorder-indicator")).toHaveCount(0);
  await page.mouse.up();
  for (const [index, label] of labelsAfterEndDrop.entries()) {
    await page
      .getByTestId(`slide-${index}`)
      .getByRole("button", { name: new RegExp(`^Go to slide ${index + 1}$`) })
      .click();
    await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
      "data-element-text",
      label,
    );
  }
});

test("reorders slides with the keyboard without nudging selected elements", async ({
  page,
}) => {
  await createDeck(page);
  const labels = ["One", "Two", "Three", "Four"];
  await addText(page, { x: 320, y: 260 }, labels[0]);
  for (const label of labels.slice(1)) {
    await addSlide(page);
    await addText(page, { x: 320, y: 260 }, label);
  }
  await page.getByTestId("slide-0").getByRole("button", { name: "Go to slide 1" }).click();
  await selectElement(page, 0);
  const element = page.locator('[data-testid="element-list"] button').first();
  const position = async () => ({
    x: await element.getAttribute("data-element-x"),
    y: await element.getAttribute("data-element-y"),
  });
  const originalPosition = await position();

  // Boundary shortcuts on the first slide do nothing and never nudge elements.
  const firstSlide = page.getByTestId("slide-0").getByRole("button", {
    name: "Go to slide 1",
  });
  await firstSlide.focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(firstSlide).toBeFocused();
  expect(await position()).toEqual(originalPosition);
  await page.getByTestId("clone-slide-0").focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await position()).toEqual(originalPosition);

  // The shortcut also works while the clone control is focused.
  const slideFourClone = page.getByTestId("clone-slide-3");
  await slideFourClone.focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(
    page.getByTestId("slide-2").getByRole("button", { name: "Go to slide 3" }),
  ).toBeFocused();
  expect(await position()).toEqual(originalPosition);

  await page.keyboard.press("Alt+ArrowUp");
  await expect(
    page.getByTestId("slide-1").getByRole("button", { name: "Go to slide 2" }),
  ).toBeFocused();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(
    page.getByTestId("slide-2").getByRole("button", { name: "Go to slide 3" }),
  ).toBeFocused();
  expect(await position()).toEqual(originalPosition);

  const lastSlide = page.getByTestId("slide-3").getByRole("button", {
    name: "Go to slide 4",
  });
  await lastSlide.focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(lastSlide).toBeFocused();
  expect(await position()).toEqual(originalPosition);

  const expectedOrder = ["One", "Two", "Four", "Three"];
  for (const [index, label] of expectedOrder.entries()) {
    await page
      .getByTestId(`slide-${index}`)
      .getByRole("button", { name: new RegExp(`^Go to slide ${index + 1}$`) })
      .click();
    await expect(page.locator('[data-testid="element-list"] button').first()).toHaveAttribute(
      "data-element-text",
      label,
    );
  }
});

test("draws, styles, and shares the extended shape library", async ({ page, browser }) => {
  const deck = await createDeck(page);
  await drawElement(page, "triangle", { x: 200, y: 260 }, { x: 360, y: 400 });
  await drawElement(page, "star", { x: 420, y: 260 }, { x: 600, y: 440 });
  await drawElement(page, "pentagon", { x: 660, y: 260 }, { x: 840, y: 420 });
  await drawElement(page, "line", { x: 300, y: 520 }, { x: 780, y: 640 });
  await expect.poll(() => elementCount(page)).toBe(4);

  const elements = page.locator('[data-testid="element-list"] button');
  await expect(elements.nth(0)).toHaveAttribute("data-element-type", "shape");
  await expect(elements.nth(0)).toHaveAttribute("data-element-shape", "triangle");
  await expect(elements.nth(1)).toHaveAttribute("data-element-shape", "star");
  await expect(elements.nth(2)).toHaveAttribute("data-element-shape", "pentagon");
  await expect(elements.nth(3)).toHaveAttribute("data-element-type", "line");

  await selectElement(page, 2);
  await expect(page.getByTestId("style-panel")).toContainText("Pentagon");
  await setNativeValue(page, "style-fill", "#ef4444");
  await setNativeValue(page, "style-stroke", "#0f172a");
  await setNativeValue(page, "style-stroke-width", "7");
  await expect(elements.nth(2)).toHaveAttribute("data-element-fill", "#ef4444");
  await expect(elements.nth(2)).toHaveAttribute("data-element-stroke", "#0f172a");

  await selectElement(page, 3);
  await expect(page.getByTestId("style-panel")).toContainText("Line");
  await expect(page.getByTestId("style-fill")).toHaveCount(0);
  await expect(page.getByTestId("style-stroke")).toHaveCount(1);
  await expect(page.getByTestId("style-stroke-width")).toHaveCount(1);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const other = await context.newPage();
  await openDeck(other, deck.url, "editor");
  const shared = other.locator('[data-testid="element-list"] button');
  await expect(shared).toHaveCount(4);
  await expect(shared.nth(2)).toHaveAttribute("data-element-shape", "pentagon");
  await expect(shared.nth(2)).toHaveAttribute("data-element-fill", "#ef4444");
  await context.close();

  await expect(page.locator('[data-testid="slide-0"] img')).toHaveCount(1);
});

test("uses L for the line tool and ignores tool shortcuts while typing", async ({ page }) => {
  await createDeck(page);
  await page.keyboard.press("v");
  await expect(page.getByTestId("tool-select")).toHaveAttribute("aria-pressed", "true");

  const title = page.getByTestId("deck-title");
  await title.click();
  await title.press("l");
  await expect(page.getByTestId("tool-select")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("tool-shapes")).toHaveAttribute("aria-pressed", "false");

  await page.getByTestId("canvas-stage").click({ position: { x: 10, y: 10 } });
  await page.keyboard.press("l");
  await expect(page.getByTestId("tool-shapes")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("tool-shapes")).toHaveAttribute(
    "aria-label",
    "Shapes: Line (L)",
  );
});

test("inserts, edits, and shares an emoji text element", async ({ page, browser }) => {
  const deck = await createDeck(page);
  await insertEmoji(page, "grin");
  await expect.poll(() => elementCount(page)).toBe(1);

  const element = page.locator('[data-testid="element-list"] button').first();
  await expect(element).toHaveAttribute("data-element-type", "text");
  await expect(element).toHaveAttribute("data-element-text", "😀");
  await expect(page.getByTestId("style-panel")).toContainText("Text");

  await editTextElement(page, 0, "😀🎉");
  await expect(element).toHaveAttribute("data-element-text", "😀🎉");

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const other = await context.newPage();
  await openDeck(other, deck.url, "editor");
  await expect(
    other.locator('[data-testid="element-list"] button').first(),
  ).toHaveAttribute("data-element-text", "😀🎉");
  await context.close();

  await openDeck(page, deck.url, "editor");
  await expect(
    page.locator('[data-testid="element-list"] button').first(),
  ).toHaveAttribute("data-element-text", "😀🎉");
});

test("viewers cannot draw shapes, clone, or reorder slides", async ({ page, browser }) => {
  await createDeck(page);
  await addText(page, { x: 320, y: 260 }, "Viewer one");
  await addSlide(page);
  await addText(page, { x: 320, y: 260 }, "Viewer two");
  const viewUrl = await getViewUrl(page);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await context.newPage();
  await openDeck(viewer, viewUrl, "viewer");
  await expect(viewer.getByTestId("tool-shapes")).toHaveCount(0);
  await expect(viewer.getByTestId("tool-emoji")).toHaveCount(0);
  await expect(viewer.locator('[data-testid^="clone-slide-"]')).toHaveCount(0);
  await expect(viewer.locator('[data-testid^="reorder-handle-"]')).toHaveCount(0);

  const secondSlide = viewer.getByTestId("slide-1").getByRole("button", { name: "Go to slide 2" });
  await secondSlide.focus();
  await viewer.keyboard.press("Alt+ArrowUp");
  await viewer.getByTestId("slide-0").getByRole("button", { name: "Go to slide 1" }).click();
  await expect(
    viewer.locator('[data-testid="element-list"] button').first(),
  ).toHaveAttribute("data-element-text", "Viewer one");
  await context.close();
});

test("opens a pre-ownership deck and deletes its unowned element", async ({ page }) => {
  const response = await page.request.post("/api/decks");
  expect(response.ok()).toBe(true);
  const created = (await response.json()) as { deckId: string; editToken: string };

  await makeDeckLegacy(created.deckId);
  await seedUnownedDeckContent(created.deckId);

  const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3100";
  await openDeck(page, `${origin}/d/${created.deckId}#${created.editToken}`);
  await expect.poll(() => elementCount(page)).toBe(1);
  await expect(
    page.locator('[data-testid="element-list"] button').first(),
  ).toHaveAttribute("data-element-text", "Legacy unowned element");

  await selectElement(page, 0);
  await page.keyboard.press("Delete");
  await expect.poll(() => elementCount(page)).toBe(0);
});
