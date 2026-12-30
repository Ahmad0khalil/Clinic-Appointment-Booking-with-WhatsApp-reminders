import Link from "next/link";

export default function HomePage() {
  return (
    <main className="home-links">
      <h1>Clinic Appointment Booking</h1>
      <Link href="/ar/booking">حجز موعد</Link>
      <Link href="/en/booking">Book an appointment</Link>
      <Link href="/ar/staff/appointments">دخول الموظفين</Link>
    </main>
  );
}
