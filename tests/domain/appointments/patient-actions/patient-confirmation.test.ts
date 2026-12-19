import { AppointmentStatus, LinkAction } from "../../../../src/generated/prisma/client";
import { describe, expect, it } from "vitest";

import { createPatientActionFixture } from "./patient-action-fixtures";

describe("patient confirmation", () => {
  it("changes a Booked appointment to Confirmed and audits the transition", async () => {
    const fixture = createPatientActionFixture();
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.getLinkStatus(tokens.confirmToken),
    ).resolves.toMatchObject({
      action: LinkAction.Confirm,
      status: AppointmentStatus.Booked,
      actionAllowed: true,
    });
    await expect(
      fixture.service.performLinkAction(tokens.confirmToken),
    ).resolves.toEqual({
      kind: "changed",
      status: AppointmentStatus.Confirmed,
    });
    expect(fixture.statusChanges[0]).toMatchObject({
      previousStatus: AppointmentStatus.Booked,
      status: AppointmentStatus.Confirmed,
    });
  });

  it("rejects transitions from final statuses", async () => {
    const fixture = createPatientActionFixture({
      status: AppointmentStatus.Cancelled,
    });
    const tokens = await fixture.issueTokens();

    await expect(
      fixture.service.performLinkAction(tokens.confirmToken),
    ).resolves.toEqual({
      kind: "unavailable",
      status: AppointmentStatus.Cancelled,
    });
    expect(fixture.appointment.status).toBe(AppointmentStatus.Cancelled);
    expect(fixture.statusChanges).toHaveLength(0);
  });
});
