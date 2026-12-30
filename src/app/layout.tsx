import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import "./global.css";

export const metadata: Metadata = {
  title: "Clinic Appointment Booking",
  description: "Clinic appointment booking application",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const incomingHeaders = await headers();
  const language = incomingHeaders.get("x-app-locale") === "ar" ? "ar" : "en";
  return (
    <html lang={language} dir={language === "ar" ? "rtl" : "ltr"}>
      <body>{children}</body>
    </html>
  );
}
