import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { site } from "@/lib/site";

export const alt = "Crunch Cartel: fried chicken and snacks, delivered in Bengaluru East";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share card for WhatsApp, Instagram and search. */
export default async function OpengraphImage() {
  const logo = await readFile(join(process.cwd(), "public/logo.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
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
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse needs a plain img */}
        <img src={logoSrc} width={160} height={147} alt="" style={{ transform: "rotate(-6deg)" }} />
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
