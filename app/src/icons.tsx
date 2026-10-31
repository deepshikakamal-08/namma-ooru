// Simple line icons (no emoji) and the Namma Ooru logo: a map pin with a village house inside.
const P: Record<string, string[]> = {
  back: ["M15 5l-7 7 7 7"],
  chevron: ["M9 5l7 7-7 7"],
  speaker: ["M4 9h4l5-4v14l-5-4H4z", "M16.5 8.5a5 5 0 0 1 0 7", "M19 6a8.5 8.5 0 0 1 0 12"],
  mic: ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M5.5 11a6.5 6.5 0 0 0 13 0", "M12 17.5V21", "M8.5 21h7"],
  camera: ["M4 8h3l2-3h6l2 3h3v11H4z", "M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  edit: ["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"],
  list: ["M8 6h12", "M8 12h12", "M8 18h12", "M4 6h.01", "M4 12h.01", "M4 18h.01"],
  office: ["M3 21h18", "M4 10h16", "M12 3l8 5H4z", "M6 10v8", "M10 10v8", "M14 10v8", "M18 10v8"],
  del: ["M21 6H8l-5 6 5 6h13z", "M17 10l-4 4", "M13 10l4 4"],
  home: ["M3 10.5L12 3l9 7.5", "M5 9.5V21h14V9.5", "M10 21v-6h4v6"],
  water: ["M12 3s-6.5 7-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10 12 3 12 3z", "M9 15a3 3 0 0 0 3 3"],
  receipt: ["M6 2.5h12V21l-3-2-3 2-3-2-3 2z", "M9 7h6", "M9 11h6", "M9 15h3.5"],
  shop: ["M4 4h16l1.5 5H2.5z", "M2.5 9a3.2 3.2 0 0 0 6.3 0 3.2 3.2 0 0 0 6.4 0 3.2 3.2 0 0 0 6.3 0", "M4.5 11.5V20h15v-8.5", "M10 20v-5h4v5"],
  elder: ["M12 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "M7.5 21l1.5-7.5L12 11l3 2.5 1.5 7.5", "M18.5 12v9", "M16.5 12h2"],
  doc: ["M7 3h7l4 4v14H7z", "M14 3v4h4", "M10 12h5", "M10 16h5"],
};

export function Icon({ name, size = 22, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg className={className ?? "ico"} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(P[name] ?? P.doc).map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

/** Namma Ooru logo: a map pin with a house inside ("our town"). onDark = for the green header. */
export function Logo({ size = 36, onDark = false }: { size?: number; onDark?: boolean }) {
  const pin = onDark ? "#ffffff" : "#0b5d3b";
  const house = onDark ? "#0b5d3b" : "#ffffff";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Namma Ooru">
      <path d="M24 3C15.7 3 9 9.6 9 17.8 9 29 24 45 24 45s15-16 15-27.2C39 9.6 32.3 3 24 3z" fill={pin} />
      <path d="M15.5 19.5L24 12.5l8.5 7V28h-17z" fill={house} />
      <path d="M22 28v-5h4v5z" fill={pin} />
      <path d="M14 20.2L24 12l10 8.2" fill="none" stroke={house} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const SERVICE_ICON: Record<string, string> = {
  name_transfer: "home", water_connection: "water", property_tax_new: "receipt", trade_licence: "shop", old_age_pension: "elder",
};
