import React from "react";
import './public.css';
import Footer from "../_components/Footer";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="ft-public">
      {children}
      <Footer />
    </div>
  );
}