import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { currentBrand } from "@/lib/branding";
import { Brand } from "./brand";
import "./styles.css";

const onest = Onest({ subsets: ["latin"], variable: "--font-sans" });

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await currentBrand();
  return {
    title: { default: name, template: `%s | ${name}` },
    description: "Discover movies and shows, and manage your media library",
  };
}

export const viewport: Viewport = { colorScheme: "dark", themeColor: "#0b0c10", viewportFit: "cover" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${onest.variable}`}>
      <body>
        <Brand value={await currentBrand()}>{children}</Brand>
      </body>
    </html>
  );
}
