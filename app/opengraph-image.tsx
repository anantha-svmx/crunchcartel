import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

export const alt = "Crunch Cartel: fried chicken and snacks, delivered in Bengaluru East";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share card for WhatsApp, Instagram and search. Swap for a real photo later if you like. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(circle at 85% 15%, #3a2c12 0%, #0D0D0D 55%)",
          color: "#F5F5F0",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 88,
              height: 88,
              borderRadius: 20,
              background: "#E8B04A",
              color: "#0D0D0D",
              fontSize: 40,
              fontWeight: 800,
            }}
          >
            CC
          </div>
          <div style={{ fontSize: 44, fontWeight: 800 }}>Crunch Cartel</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05 }}>Crew&apos;s hungry?</div>
          <div style={{ fontSize: 84, fontWeight: 800, lineHeight: 1.05, color: "#E8B04A" }}>
            We take crunch seriously.
          </div>
        </div>
        <div style={{ fontSize: 30, color: "#A3A39B" }}>
          {`Delivering to ${site.areas.join(" · ")} · ${site.hours.label}`}
        </div>
      </div>
    ),
    size,
  );
}
