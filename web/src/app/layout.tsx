import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Promising Report — Studio',
  description: 'Two-game report generator',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full overflow-hidden flex flex-col bg-neutral-950 text-neutral-100">{children}</body>
    </html>
  );
}
