import Link from "next/link";

import type { Locale, TranslationKey } from "../../messages/ui";
import { translate } from "../../messages/ui";

export function PageHeader({
  locale,
  title,
  pagePath,
}: {
  locale: Locale;
  title: TranslationKey;
  pagePath: string;
}) {
  const otherLocale = locale === "ar" ? "en" : "ar";
  return (
    <header className="page-header">
      <Link className="brand" href={`/${locale}/booking`}>
        {translate(locale, "clinic")}
      </Link>
      <h1>{translate(locale, title)}</h1>
      <Link className="locale-link" href={`/${otherLocale}${pagePath}`}>
        {translate(otherLocale, locale === "ar" ? "switchToEnglish" : "switchToArabic")}
      </Link>
    </header>
  );
}
