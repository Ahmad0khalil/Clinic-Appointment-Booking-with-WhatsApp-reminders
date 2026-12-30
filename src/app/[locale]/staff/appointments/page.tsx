import { notFound } from "next/navigation";

import { StaffSchedulePage } from "../../../../components/staff/staff-schedule-page";
import { isLocale } from "../../../../messages/ui";

export default async function StaffAppointmentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <StaffSchedulePage locale={locale} />;
}
