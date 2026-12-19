import {
  AppointmentStatus,
  LinkAction,
} from "../../../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientActionFixture } from "./patient-action-fixtures";

describe("patient cancellation window", () => {
  it.each([AppointmentStatus.Booked, AppointmentStatus.Confirmed])(
    "allows cancellation of %s exactly at the configured inclusive limit",
    async (status) => {
      const fixture = createPatientActionFixture({ status });
      const tokens = await fixture.issueTokens();

      await expect(
        fixture.service.getLinkStatus(tokens.cancelToken),
      ).resolves.toMatchObject({
        action: LinkAction.Cancel,
        actionAllowed: true,
      });
      await expect(
        fixture.service.performLinkAction(tokens.cancelToken),
      ).resolves.toEqual({
        kind: "changed",
        status: AppointmentStatus.Cancelled,
      });
    },
  );

  it("rejects cancellation one millisecond after the inclusive limit", async () => {
    const fixture = createPatientActionFixture({
      now: new Date("2026-12-20T03:00:00.001Z"),
    });
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.getLinkStatus(tokens.cancelToken),
    ).resolves.toMatchObject({
      actionAllowed: false,
      message: "Please call the clinic to cancel.",
    });
    await expect(
      fixture.service.performLinkAction(tokens.cancelToken),
    ).resolves.toEqual({
      kind: "late-cancellation",
      status: AppointmentStatus.Booked,
    });
    expect(fixture.appointment.status).toBe(AppointmentStatus.Booked);
    expect(fixture.cancelledReminderAppointmentIds).toHaveLength(0);
    expect(fixture.statusChanges).toHaveLength(0);
  });
});
