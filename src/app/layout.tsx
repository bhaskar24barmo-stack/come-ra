import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BarmoProvider } from "@/components/BarmoProvider";

export const metadata: Metadata = {
  title: "BARMO AR — Multiplayer Augmented Reality Arena",
  description:
    "Meet friends outdoors and battle through virtual energy-tag avatars in real camera-based augmented reality.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#060913",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <BarmoProvider>{children}</BarmoProvider>
      </body>
    </html>
  );
}
