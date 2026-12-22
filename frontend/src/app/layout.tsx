import type { Metadata } from "next";
import "./globals.css";
import { AppProviders } from "@/components/providers/QueryProvider";

export const metadata: Metadata = {
  title: "NimantranAI - Event Invitation, RSVP & Reminder Automation",
  description: "Enterprise operations dashboard for event invitations, WhatsApp RSVP tracking, reminder workflows, and digital QR check-in.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
