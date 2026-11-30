import type { Metadata } from "next";
import "./globals.css";
import { MainNav } from "@/components/shared/MainNav";
import { AccountMenu } from "@/components/shared/AccountMenu";

export const metadata: Metadata = {
  title: "Beverage Label Studio",
  description: "Batch sheet to Nutrition Facts label for ready-to-drink beverages.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <span className="text-sm font-semibold tracking-tight text-slate-900">Beverage Label Studio</span>
            <MainNav />
            <AccountMenu />
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
        <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-slate-500">
          Generated labels are not FDA-approved or guaranteed compliant. Results depend on the ingredient data you provide and should be reviewed by a qualified professional.
        </footer>
      </body>
    </html>
  );
}
