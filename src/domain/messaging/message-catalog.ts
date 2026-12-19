import { Language, MessageType } from "../../generated/prisma/client";
import type { MessageTemplateVariables } from "./message-types";

export const MESSAGE_CATALOG = {
  [MessageType.BookingConfirmation]: {
    [Language.Arabic]:
      "مرحباً {patient_name}، تم حجز موعدك مع د. {doctor_name} يوم {date} الساعة {time} في {clinic_name}. للإلغاء: {cancel_link}",
    [Language.English]:
      "Hello {patient_name}, your appointment with Dr. {doctor_name} is booked for {date} at {time} at {clinic_name}. To cancel: {cancel_link}",
  },
  [MessageType.Reminder]: {
    [Language.Arabic]:
      "تذكير: موعدك مع د. {doctor_name} غداً {date} الساعة {time}. لتأكيد الحضور: {confirm_link}. للإلغاء: {cancel_link}",
    [Language.English]:
      "Reminder: your appointment with Dr. {doctor_name} is tomorrow, {date} at {time}. To confirm: {confirm_link}. To cancel: {cancel_link}",
  },
  [MessageType.Cancellation]: {
    [Language.Arabic]:
      "تم إلغاء موعدك مع د. {doctor_name} يوم {date} الساعة {time}. للحجز من جديد: {booking_link}",
    [Language.English]:
      "Your appointment with Dr. {doctor_name} on {date} at {time} has been cancelled. To book again: {booking_link}",
  },
  [MessageType.Reschedule]: {
    [Language.Arabic]:
      "تم تغيير موعدك إلى {new_date} الساعة {new_time} مع د. {doctor_name}. للإلغاء: {cancel_link}",
    [Language.English]:
      "Your appointment has been moved to {new_date} at {new_time} with Dr. {doctor_name}. To cancel: {cancel_link}",
  },
} as const;

const messagePlaceholders = [
  "patient_name",
  "doctor_name",
  "date",
  "time",
  "clinic_name",
  "cancel_link",
  "confirm_link",
  "booking_link",
  "new_date",
  "new_time",
] as const;

type MessagePlaceholder = (typeof messagePlaceholders)[number];

function isMessagePlaceholder(value: string): value is MessagePlaceholder {
  return messagePlaceholders.some((placeholder) => placeholder === value);
}

export function renderMessageTemplate(
  template: string,
  variables: MessageTemplateVariables,
) {
  return template.replace(/\{([a-z_]+)\}/g, (_match, placeholder: string) => {
    if (!isMessagePlaceholder(placeholder)) {
      throw new TypeError(`Unsupported message placeholder: ${placeholder}.`);
    }

    const value = variables[placeholder];
    if (typeof value !== "string") {
      throw new TypeError(`Missing message placeholder: ${placeholder}.`);
    }
    return value;
  });
}

export function renderMessage(
  messageType: MessageType,
  language: Language,
  variables: MessageTemplateVariables,
) {
  return renderMessageTemplate(
    MESSAGE_CATALOG[messageType][language],
    variables,
  );
}

export function formatMessageDate(
  date: Date,
  timeZone: string,
  language: Language,
) {
  const locale = language === Language.Arabic ? "ar" : "en";
  return {
    date: new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: "long",
    }).format(date),
    time: new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(date),
  };
}
