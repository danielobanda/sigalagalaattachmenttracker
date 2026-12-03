import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Sigalagala Attachment Tracker", description: "Digital industrial attachment monitoring for Sigalagala National Polytechnic." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
