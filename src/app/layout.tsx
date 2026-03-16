import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WaybackMovie",
  description: "Generate videos from Wayback Machine snapshots",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
