import { expect, test } from "@playwright/test";

import {
  createDeck,
  createOpenDeck,
  getEditUrlFromShare,
  getViewUrl,
  openDeck,
  toPathViewUrl,
  waitForDeckReady,
} from "./helpers";

test("share dialog exposes both links, copies them, and warns about bearer access", async ({
  page,
}) => {
  const deck = await createDeck(page);
  await page.getByTestId("share-button").click();
  const dialog = page.getByTestId("share-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("A link or join code plus its role PIN");

  const editUrl = new URL(await page.getByTestId("edit-link-url").inputValue());
  const viewUrl = new URL(await page.getByTestId("view-link-url").inputValue());
  expect(editUrl.pathname).toBe(`/d/${deck.deckId}`);
  expect(editUrl.searchParams.get("lang")).toBe("en");
  expect(editUrl.hash).toBe(`#${deck.editToken}`);
  expect(viewUrl.pathname).toBe(`/d/${deck.deckId}`);
  expect(viewUrl.searchParams.get("lang")).toBe("en");
  expect(viewUrl.hash).not.toBe(editUrl.hash);
  expect(viewUrl.hash.length).toBeGreaterThan(1);

  await page.getByTestId("view-link-copy").click();
  await expect(page.getByTestId("view-link-copy")).toContainText("Copied");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(viewUrl.toString());

  await page.getByTestId("edit-link-copy").click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(editUrl.toString());
});

test("deck links keep tokens out of the initial request and send security headers", async ({
  page,
}) => {
  const deck = await createDeck(page);
  const editShareUrl = await getEditUrlFromShare(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const initialRequests: string[] = [];
  const documentResponses: Array<{ status: number; location: string | null }> = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document") initialRequests.push(request.url());
  });
  page.on("response", (response) => {
    if (response.request().resourceType() === "document") {
      documentResponses.push({
        status: response.status(),
        location: response.headers()["location"] ?? null,
      });
    }
  });
  const sessionAuth: string[] = [];
  const sessionRequest = page.waitForRequest((request) =>
    request.url().includes(`/api/decks/${deck.deckId}/session`),
  );
  page.on("request", (request) => {
    if (request.url().includes(`/api/decks/${deck.deckId}/session`)) {
      sessionAuth.push(request.headers()["authorization"] ?? "");
    }
  });

  const response = await page.goto(editShareUrl, { waitUntil: "networkidle" });
  expect(response).not.toBeNull();
  const headers = response!.headers();
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");

  const redirect = documentResponses.find((entry) => entry.status === 307);
  expect(redirect).toBeDefined();
  expect(redirect?.location ?? "").not.toContain(deck.editToken);
  expect(new URL(page.url()).searchParams.has("lang")).toBe(false);
  expect(new URL(page.url()).hash).toBe(`#${deck.editToken}`);

  for (const url of initialRequests) expect(url).not.toContain(deck.editToken);
  const request = await sessionRequest;
  expect(request.url()).not.toContain(deck.editToken);
  expect(request.headers()["authorization"]).toMatch(/^Bearer /);

  await waitForDeckReady(page);
  await expect(page.getByTestId("canvas-stage")).toBeVisible();
  await expect
    .poll(() => sessionAuth.some((value) => value.startsWith("Bearer v1.")))
    .toBe(true);
});

test("tampered and unknown links show the same generic not-found state", async ({ page }) => {
  const deck = await createDeck(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const tampered =
    deck.url.slice(0, -1) + (deck.url.endsWith("a") ? "b" : "a");
  await page.goto(tampered, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("This link can't open the deck")).toBeVisible();
  await expect(page.getByTestId("canvas-stage")).toHaveCount(0);

  const unknown = deck.url.replace(`/d/${deck.deckId}`, "/d/does-not-exist");
  await page.goto(unknown, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("This link can't open the deck")).toBeVisible();
});

test("viewers can open the deck but see no editable recents entry", async ({ page, browser }) => {
  await createDeck(page);
  const viewUrl = await getViewUrl(page);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await context.newPage();
  await openDeck(viewer, viewUrl, "viewer");
  await viewer.goto("/", { waitUntil: "networkidle" });
  await expect(viewer.getByTestId("recent-deck")).toHaveCount(0);
  await expect(viewer.getByText("No decks yet")).toBeVisible();
  await context.close();
});

test("path view URL opens read-only, requires the view PIN, and sets protective headers", async ({
  page,
  browser,
}) => {
  const deck = await createDeck(page);
  const pathUrl = toPathViewUrl(await getViewUrl(page));

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await context.newPage();
  const response = await viewer.goto(pathUrl, { waitUntil: "networkidle" });
  expect(response).not.toBeNull();

  const headers = response!.headers();
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["cache-control"]).toBe("no-store");

  await expect(
    viewer.getByText("Enter the view PIN to open this deck read-only."),
  ).toBeVisible();
  await expect(viewer.getByTestId("editor-workspace")).toHaveCount(0);
  await expect(viewer.getByTestId("canvas-stage")).toHaveCount(0);

  await waitForDeckReady(viewer, "viewer");
  await expect(viewer.getByTestId("share-button")).toHaveCount(0);
  await expect(viewer.getByTestId("tool-select")).toHaveCount(0);
  await expect(viewer.getByTestId("present-button")).toBeVisible();
  await expect(viewer.getByTestId("export-menu")).toBeVisible();
  expect(new URL(viewer.url()).pathname).toBe(new URL(pathUrl).pathname);
  expect(new URL(viewer.url()).pathname).toContain(`/view/${deck.deckId}/`);

  await viewer.goto("/", { waitUntil: "networkidle" });
  await expect(viewer.getByTestId("recent-deck")).toHaveCount(0);
  await context.close();
});

test("path view URL rejects edit, tampered, and unknown credentials", async ({ page }) => {
  await createDeck(page);
  const viewUrl = await getViewUrl(page);
  const editUrl = await getEditUrlFromShare(page);

  const editPath = new URL(toPathViewUrl(editUrl));
  await page.goto(editPath.toString(), { waitUntil: "domcontentloaded" });
  await expect(page.getByText("This link can't open the deck")).toBeVisible();
  await expect(page.getByTestId("editor-workspace")).toHaveCount(0);

  const tampered = new URL(toPathViewUrl(viewUrl));
  tampered.pathname =
    tampered.pathname.slice(0, -1) +
    (tampered.pathname.endsWith("a") ? "b" : "a");
  await page.goto(tampered.toString(), { waitUntil: "domcontentloaded" });
  await expect(page.getByText("This link can't open the deck")).toBeVisible();

  const unknown = new URL(toPathViewUrl(viewUrl));
  unknown.pathname = `/view/does-not-exist/${unknown.pathname.split("/").pop()}`;
  await page.goto(unknown.toString(), { waitUntil: "domcontentloaded" });
  await expect(page.getByText("This link can't open the deck")).toBeVisible();
});

test("read-only PIN URL opens the viewer in one request and sets protective headers", async ({
  page,
  browser,
}) => {
  const deck = await createDeck(page);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await context.newPage();
  const sessionRequests: string[] = [];
  viewer.on("request", (request) => {
    if (request.url().includes(`/api/decks/${deck.deckId}/session`)) {
      sessionRequests.push(request.url());
    }
  });

  const pinUrl = `/view-ro/${encodeURIComponent(deck.deckId)}/${encodeURIComponent(deck.viewPin)}`;
  const response = await viewer.goto(pinUrl, { waitUntil: "networkidle" });
  expect(response).not.toBeNull();

  const headers = response!.headers();
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["x-robots-tag"]).toBe("noindex");

  await waitForDeckReady(viewer, "viewer");
  await expect(viewer.getByTestId("share-button")).toHaveCount(0);
  await expect(viewer.getByTestId("tool-select")).toHaveCount(0);
  await expect(viewer.getByTestId("present-button")).toBeVisible();
  await expect(viewer.getByTestId("export-menu")).toBeVisible();
  expect(new URL(viewer.url()).pathname).toBe(pinUrl);
  expect(sessionRequests).toHaveLength(0);

  await viewer.goto("/", { waitUntil: "networkidle" });
  await expect(viewer.getByTestId("recent-deck")).toHaveCount(0);
  await context.close();
});

test("read-only PIN URL rejects the edit PIN, malformed PINs, and wrong PINs", async ({
  page,
}) => {
  const deck = await createDeck(page);
  const base = `/view-ro/${encodeURIComponent(deck.deckId)}`;
  const wrongPin = deck.viewPin === "000000" ? "111111" : "000000";

  for (const pin of [deck.editPin, "12345", wrongPin]) {
    await page.goto(`${base}/${pin}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("This link can't open the deck")).toBeVisible();
    await expect(page.getByTestId("editor-workspace")).toHaveCount(0);
  }

  await page.goto("/view-ro/does-not-exist/123456", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("This link can't open the deck")).toBeVisible();
});

test("read-only PIN URL opens an open deck without checking the PIN", async ({
  page,
  browser,
}) => {
  const deck = await createOpenDeck(page);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const viewer = await context.newPage();
  await viewer.goto(`/view-ro/${encodeURIComponent(deck.deckId)}/000000`, {
    waitUntil: "networkidle",
  });

  await waitForDeckReady(viewer, "viewer");
  await expect(viewer.getByTestId("share-button")).toHaveCount(0);
  await context.close();
});

test("clicking a recent deck reopens its editor", async ({ page }) => {
  const deck = await createDeck(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open Untitled deck" }).click();
  await page.waitForURL(deck.url);
  await waitForDeckReady(page);
});
