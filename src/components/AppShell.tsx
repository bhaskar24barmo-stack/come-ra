"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Crosshair,
  Home,
  PlusCircle,
  QrCode,
  Settings,
  ArrowLeft,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/rooms/create", label: "Host", Icon: PlusCircle },
  { href: "/rooms/join", label: "Join", Icon: QrCode },
  { href: "/profile", label: "Guns", Icon: Crosshair },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export function AppShell({
  title,
  backHref,
  rightSlot,
  hideNav = false,
  children,
}: {
  title?: string;
  backHref?: string;
  rightSlot?: React.ReactNode;
  hideNav?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="app-frame">
      <div className="screen-body">
        {title && (
          <header
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {backHref && (
                <Link
                  href={backHref}
                  className="btn btn-sm"
                  aria-label="Go back"
                  style={{ width: 38, height: 38, padding: 0 }}
                >
                  <ArrowLeft size={18} />
                </Link>
              )}
              <h1 style={{ fontSize: 22 }}>{title}</h1>
            </div>
            {rightSlot}
          </header>
        )}
        {children}
      </div>

      {!hideNav && (
        <nav className="bottom-nav" aria-label="Main navigation">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`nav-item ${active ? "active" : ""}`}
              >
                <Icon size={20} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
