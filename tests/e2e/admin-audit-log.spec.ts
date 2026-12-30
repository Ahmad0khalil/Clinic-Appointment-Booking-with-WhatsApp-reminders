import { expect, test } from "@playwright/test";

import { mockAdminApi, mockStaffSession } from "./helpers";

test("admin can view audit entries while non-admin users cannot see the admin page", async ({ page }) => {
  await mockAdminApi(page);
  await mockStaffSession(page, "Admin");
  await page.goto("/en/admin");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  await expect(page.getByText("settings_changed")).toBeVisible();
  await expect(page.getByText("Old Clinic")).toBeVisible();

  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: "staff-user",
          email: "receptionist@clinic.test",
          role: "Receptionist",
          doctorId: null,
        },
      }),
    }),
  );
  await page.goto("/en/admin");
  await expect(page.getByText("You do not have permission to view this page.")).toBeVisible();
});
