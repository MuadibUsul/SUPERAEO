import type { Metadata } from "next";
import "./globals.css";
import "./reference-type.css";

export const metadata: Metadata = {
  title: "Answerprint",
  description:
    "Answerprint records and analyzes time-bounded samples of how AI models mention, recommend, and cite brands.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
