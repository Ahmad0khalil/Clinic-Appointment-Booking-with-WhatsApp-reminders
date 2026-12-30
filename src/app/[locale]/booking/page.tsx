import { notFound } from "next/navigation";

import { BookingFlow } from "../../../components/booking/booking-flow";
import { PageHeader } from "../../../components/layout/page-header";
import { isLocale } from "../../../messages/ui";

export default async function BookingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  return (
    <>
      <PageHeader locale={locale} title="patientBooking" pagePath="/booking" />
      <BookingFlow locale={locale} />
    </>
  );
}
