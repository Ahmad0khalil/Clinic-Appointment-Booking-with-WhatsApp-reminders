import { describe, expect, it } from "vitest";

import { createPatientActionFixture } from "../../domain/appointments/patient-actions/patient-action-fixtures";
import { AppointmentStatus } from "../../../src/generated/prisma/client";

describe("patient link integration", () => {
  it("supports cancellation, confirmation, inclusive expiry boundaries, and privacy", async () => {
    const cancellation = createPatientActionFixture();
    const cancelTokens = await cancellation.issueTokens();
    await expect(
      cancellation.service.performLinkAction(cancelTokens.cancelToken),
    ).resolves.toMatchObject({ kind: "changed", status: "Cancelled" });

    const confirmation = createPatientActionFixture();
    const confirmTokens = await confirmation.issueTokens();
    await expect(
      confirmation.service.performLinkAction(confirmTokens.confirmToken),
    ).resolves.toMatchObject({ kind: "changed", status: "Confirmed" });

    const invalid = createPatientActionFixture();
    await expect(invalid.service.getLinkStatus("invalid")).resolves.toBeNull();

    const expired = createPatientActionFixture({
      status: AppointmentStatus.Confirmed,
      now: new Date("2026-12-20T06:20:00.001Z"),
    });
    const expiredTokens = await expired.issueTokens();
    await expect(
      expired.service.getLinkStatus(expiredTokens.cancelToken),
    ).resolves.toBeNull();
  });
});
