import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { APP_NAME } from "@/lib/accounts";
import "./styles.css";

const onest = Onest({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: "Discover movies and shows, and manage your media library",
};

export const viewport: Viewport = { colorScheme: "dark", themeColor: "#0b0c10", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${onest.variable}`}>
      <body>{children}</body>
    </html>
  );
}
