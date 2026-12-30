import { notFound } from "next/navigation";

import { AdminManagementPage } from "../../../components/admin/admin-management-page";
import { isLocale } from "../../../messages/ui";

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <AdminManagementPage locale={locale} />;
}
