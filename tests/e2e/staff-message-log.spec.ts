import { expect, test } from "@playwright/test";

import { json, mockPublicDoctors, mockStaffSession } from "./helpers";

test("receptionists can view mock-rendered messages and their patient links", async ({ page }) => {
  await mockStaffSession(page);
  await mockPublicDoctors(page);
  await page.route("**/api/staff/appointments*", (route) =>
    json(route, { date: "2026-12-19", timeZone: "Asia/Damascus", doctors: [] }),
  );
  await page.route("**/api/staff/messages", (route) =>
    json(route, {
      messages: [{
        id: "message-1",
        messageType: "Reminder",
        renderedText: "Reminder: appointment at 09:00. Confirm: https://clinic.example/en/links/token",
        status: "Sent",
        attemptCount: 1,
        lastError: null,
      }],
    }),
  );

  await page.goto("/en/staff/appointments");
  await expect(page.getByRole("heading", { name: "Message log" })).toBeVisible();
  await expect(page.getByText(/https:\/\/clinic\.example\/en\/links\/token/)).toBeVisible();
});
