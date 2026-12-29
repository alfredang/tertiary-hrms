import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Toaster } from "@/components/ui/toaster";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { getCompanyBranding } from "@/lib/company-settings";

const inter = Inter({ subsets: ["latin"] });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#F3F6FD",
};

export async function generateMetadata(): Promise<Metadata> {
  let displayName = "TIA HRMS";
  try {
    const branding = await getCompanyBranding();
    const label = branding.shortName || branding.name;
    if (label) displayName = `TIA HRMS - ${label}`;
  } catch {
    // DB unavailable during build/preview — fall back to generic title
  }
  return {
    title: displayName,
    description: "Human Resources Management System",
    manifest: "/manifest.json",
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: "TIA HRMS",
    },
    // Raise ?v= (here, in manifest.json and notification-bell.tsx) when the icon changes, or browsers keep the old one.
    icons: {
      icon: "/favicon.ico?v=2",
      apple: "/icons/apple-touch-icon.png?v=2",
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.className} antialiased`}>
        <Providers>
          {children}
          <Toaster />
          <ServiceWorkerRegister />
        </Providers>
      </body>
    </html>
  );
}
