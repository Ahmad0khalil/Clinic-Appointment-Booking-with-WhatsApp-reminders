import { notFound } from "next/navigation";

import { PatientLinkPage } from "../../../../components/appointment-links/patient-link-page";
import { PageHeader } from "../../../../components/layout/page-header";
import { isLocale } from "../../../../messages/ui";

export default async function AppointmentLinkPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  return (
    <>
      <PageHeader
        locale={locale}
        title="appointmentStatus"
        pagePath={`/links/${encodeURIComponent(token)}`}
      />
      <PatientLinkPage locale={locale} token={token} />
    </>
  );
}
