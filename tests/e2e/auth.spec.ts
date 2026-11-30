import { expect, test } from "@playwright/test";

import { login, mockMarketApi } from "./helpers";

/**
 * Password + invitation flow against the real route handlers.
 *
 * `AUTH_DB_MOCK=1` (set by playwright.config.ts) swaps the Postgres auth store
 * for an in-process one, so Google sign-in, invitations, registration and
 * password login all run their production code without a database.
 */

test("an admin can invite someone who then signs in with a password", async ({ page, browser }) => {
  const suffix = Date.now().toString(36);
  const username = `alice${suffix}`;
  const password = "Test-Pass9";

  await login(page, "admin@gmail.com");

  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/invitations") &&
      response.request().method() === "POST",
  );
  await page.goto("/admin/invitations");
  await page.getByRole("button", { name: "New invitation" }).click();

  const invitation = ((await (await created).json()) as {
    invitation: { token: string };
  }).invitation;
  await expect(page.getByText("active", { exact: true })).toBeVisible();
  await expect(page.getByText("admin@gmail.com")).toBeVisible();

  const invitee = await browser.newContext();
  const registering = await invitee.newPage();
  await registering.goto(`/register?token=${invitation.token}`);
  await registering.getByLabel("Username", { exact: true }).fill(username);
  await registering.getByLabel("Password", { exact: true }).fill(password);
  await registering.getByLabel("Confirm password", { exact: true }).fill(password);
  await registering.getByRole("button", { name: "Create account" }).click();
  await registering.waitForURL((url) => url.pathname === "/", { timeout: 45_000 });
  await invitee.close();

  const signIn = await browser.newContext();
  const fresh = await signIn.newPage();
  const session = fresh.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/session") &&
      response.request().method() === "GET",
  );
  await fresh.goto("/login");
  await fresh.getByLabel("Username", { exact: true }).fill(username);
  await fresh.getByLabel("Password", { exact: true }).fill(password);
  await fresh.getByRole("button", { name: "Sign in" }).click();
  await fresh.waitForURL((url) => url.pathname === "/", { timeout: 45_000 });
  const body = (await (await session).json()) as { authMethod: string; username: string };
  expect(body.authMethod).toBe("password");
  expect(body.username).toBe(username);
  await signIn.close();
});

test("an invalid invitation never renders the registration form", async ({ page }) => {
  await page.goto("/register?token=not-a-real-token");

  await expect(page.getByRole("heading", { name: "This link cannot be used" })).toBeVisible();
  await expect(page.getByLabel("Username", { exact: true })).toHaveCount(0);
});

test("the invitation screen 404s for non-admins", async ({ page }) => {
  await login(page, "alpha@gmail.com");

  const response = await page.goto("/admin/invitations");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("a password user sees their username in settings", async ({ page }) => {
  const suffix = Date.now().toString(36);
  const username = `bob${suffix}`;

  await login(page, "admin@gmail.com");
  await mockMarketApi(page);
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/invitations") &&
      response.request().method() === "POST",
  );
  await page.goto("/admin/invitations");
  await page.getByRole("button", { name: "New invitation" }).click();
  const token = ((await (await created).json()) as { invitation: { token: string } }).invitation
    .token;

  await page.context().clearCookies();
  await page.goto(`/register?token=${token}`);
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByLabel("Password", { exact: true }).fill("Test-Pass9");
  await page.getByLabel("Confirm password", { exact: true }).fill("Test-Pass9");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 45_000 });

  await page.getByRole("button", { name: "Settings" }).first().click();
  await expect(page.getByText("Signed in with a password")).toBeVisible();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
});
