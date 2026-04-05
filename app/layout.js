import "./globals.css";

export const metadata = {
  title: "HighlightFlow AI",
  description: "AI sports highlight generator MVP built with Next.js",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
