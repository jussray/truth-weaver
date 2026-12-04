import { expect, test } from "@playwright/test";

// Real route smoke tests against the running TanStack app. No mocked users,
// fake purchases, private legal narratives, or provider-success claims.
test("source registry and legal library are reachable on mobile and desktop", async ({ page }) => {
  await page.goto("/sources", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /source registry/i, level: 1 })).toBeVisible();
  await expect(page.getByText(/not exhaustive coverage/i).first()).toBeVisible();

  await page.goto("/legal-library", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Legal library/i, level: 1 })).toBeVisible();
});

test("account and recovery screens exist without logging anyone in", async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  await expect(page.locator("#main").getByRole("link", { name: "Create account", exact: true })).toBeVisible();

  await page.goto("/signup", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Create account|Sign up/i, level: 1 })).toBeVisible();

  await page.goto("/forgot-password", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /reset|forgot|recover/i, level: 1 })).toBeVisible();
});

test("dashboard requires an authenticated user", async ({ page }) => {
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login(?:\?|$)/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
});

test("navigation surfaces the customer workspace and public sources", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const sourceLinks = page.locator('a[href="/sources"]');
  const workspaceLinks = page.locator('a[href="/dashboard"]');
  await expect(sourceLinks.first()).toBeAttached();
  await expect(workspaceLinks.first()).toBeAttached();
});


test("fulfillment cannot reveal any order to an unauthenticated visitor", async ({ page }) => {
  await page.goto("/fulfillment", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login(?:\?|$)/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
});


test("new legal issue form does not open without a verified auth session", async ({ page }) => {
  await page.goto("/issues/new", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login(?:\?|$)/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
});

test("public account entry is available on desktop and mobile", async ({ page }, testInfo) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  if (testInfo.project.name === "mobile-chromium") {
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await expect(menu).toBeEnabled({ timeout: 20_000 });
    await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    const nav = page.getByRole("navigation", { name: "Primary mobile" });
    await expect(nav.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/login");
    await expect(nav.getByRole("link", { name: "Create account", exact: true })).toBeVisible();
    await nav.getByRole("link", { name: "Create account", exact: true }).click();
  } else {
    const entry = page.locator('a[href="/signup"]').filter({ hasText: "Create account" });
    await expect(entry.filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in", exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId("account-welcome").getByRole("link", { name: "Sign in to your workspace", exact: true })).toHaveAttribute("href", "/login");
    await expect(page.getByTestId("account-welcome").getByRole("link", { name: "Create your account", exact: true })).toHaveAttribute("href", "/signup");
    await entry.filter({ visible: true }).click();
  }
  await expect(page.getByRole("heading", { name: /Create account|Sign up/i, level: 1 })).toBeVisible();
});
