import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { CUSTOM_DOMAIN_URL } from '@/lib/mobileConfig';
import { themeInitScript } from '@/lib/theme';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  metadataBase: new URL(CUSTOM_DOMAIN_URL),
  title: "Benjamin Bettin'",
  description: 'Live betting scoreboard. Record, units, and running results.',
  alternates: { canonical: '/' },
  openGraph: {
    title: "Benjamin Bettin'",
    description: 'Live betting scoreboard.',
    url: CUSTOM_DOMAIN_URL,
    siteName: "Benjamin Bettin'",
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#05070b',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <script
          dangerouslySetInnerHTML={{
            __html: themeInitScript(),
          }}
        />
        {children}
      </body>
    </html>
  );
}
