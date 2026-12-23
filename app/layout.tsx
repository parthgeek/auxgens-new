import type { Metadata } from "next";
import { Cormorant_Garamond, Outfit } from "next/font/google";
import "./globals.css";
import ScrollToTop from "./components/ScrollToTop";
import Snowfall from "./components/festive/Snowfall";
import ChristmasWish from "./components/festive/ChristmasWish";
import { FESTIVE_MODE } from "./data/festive";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Auxgens — Securing Your Digital Future",
  description:
    "Auxgens is a global cybersecurity partner helping organisations protect data, systems, and trust across Asia, EMEA, and United States of America.",
  icons: {
    icon: "/favicon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${cormorant.variable} ${outfit.variable}`}>
      <body>
        {children}
        <ScrollToTop />
        {FESTIVE_MODE && (
          <>
            <Snowfall />
            <ChristmasWish />
          </>
        )}
      </body>
    </html>
  );
}
