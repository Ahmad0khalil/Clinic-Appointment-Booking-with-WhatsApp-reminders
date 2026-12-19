import { AppointmentStatus, LinkAction } from "../../../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientActionFixture } from "./patient-action-fixtures";

describe("patient link status and expiry", () => {
  it("shows a valid token's status through the appointment end inclusive", async () => {
    const fixture = createPatientActionFixture({
      now: new Date("2026-12-20T06:20:00.000Z"),
      status: AppointmentStatus.Confirmed,
    });
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.getLinkStatus(tokens.cancelToken),
    ).resolves.toMatchObject({
      action: LinkAction.Cancel,
      status: AppointmentStatus.Confirmed,
    });

    fixture.setNow(new Date("2026-12-20T06:20:00.001Z"));
    await expect(
      fixture.service.getLinkStatus(tokens.cancelToken),
    ).resolves.toBeNull();
  });

  it("returns no appointment data for an invalid token", async () => {
    const fixture = createPatientActionFixture();

    await expect(
      fixture.service.getLinkStatus("invalid"),
    ).resolves.toBeNull();
  });
});
