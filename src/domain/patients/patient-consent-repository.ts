import { ConsentSource as PrismaConsentSource } from "../../generated/prisma/client";
import { prisma } from "../../db/client";
import type {
  ConsentSource,
  PatientConsentRepository,
} from "../consent/types";

export const patientConsentRepository: PatientConsentRepository = {
  async recordConsent(patientId, consent) {
    await prisma.patient.update({
      where: { id: patientId },
      data: {
        consentAt: consent.consentAt,
        consentSource:
          consent.source === "web"
            ? PrismaConsentSource.Web
            : PrismaConsentSource.Staff,
        consentRecordedById: consent.recordedByStaffId,
      },
    });
  },

  async markOptedOut(patientId, optedOutAt) {
    await prisma.patient.update({
      where: { id: patientId },
      data: { optedOutAt },
    });
  },

  async getMessagingConsent(patientId) {
    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: {
        consentAt: true,
        consentSource: true,
        consentRecordedById: true,
        optedOutAt: true,
      },
    });
    if (!patient) {
      return null;
    }

    let consentSource: ConsentSource | null = null;
    if (patient.consentSource === PrismaConsentSource.Web) {
      consentSource = "web";
    } else if (patient.consentSource === PrismaConsentSource.Staff) {
      consentSource = "staff";
    }

    return {
      consentAt: patient.consentAt,
      consentSource,
      consentRecordedById: patient.consentRecordedById,
      optedOutAt: patient.optedOutAt,
    };
  },
};
