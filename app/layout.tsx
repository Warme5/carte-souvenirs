import type { Metadata } from "next";
import { Caveat, Special_Elite } from "next/font/google";
import "./globals.css";

const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"] });
const specialElite = Special_Elite({
  variable: "--font-special",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "Carnet de souvenirs",
  description: "Une carte du monde partagée pour garder nos souvenirs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={`${caveat.variable} ${specialElite.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
