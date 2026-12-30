import { notFound } from "next/navigation";

import { DoctorAvailabilityPage } from "../../../../components/availability/doctor-availability-page";
import { isLocale } from "../../../../messages/ui";

export default async function DoctorAvailabilityRoute({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <DoctorAvailabilityPage locale={locale} />;
}
