import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#0D0D0D",
        surface: { DEFAULT: "#171717", 2: "#212121" },
        text: "#F5F5F0",
        muted: "#A3A39B",
        accent: { DEFAULT: "#E8B04A", hover: "#F2C066", on: "#0D0D0D" },
        success: "#4CC38A",
        warning: "#FF8A3D",
        danger: "#FF6B61",
        line: "#75756E",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        body: ["var(--font-body)", "system-ui", "sans-serif"],
      },
      fontSize: {
        h1: ["2.5rem", { lineHeight: "1.05", letterSpacing: "-0.02em", fontWeight: "800" }],
        h2: ["2rem", { lineHeight: "1.1", letterSpacing: "-0.015em", fontWeight: "800" }],
        h3: ["1.5rem", { lineHeight: "1.2", fontWeight: "700" }],
        h4: ["1.25rem", { lineHeight: "1.3", fontWeight: "700" }],
        "body-lg": ["1.125rem", { lineHeight: "1.6" }],
        body: ["1rem", { lineHeight: "1.6" }],
        small: ["0.875rem", { lineHeight: "1.5" }],
        caption: ["0.75rem", { lineHeight: "1.4", fontWeight: "600" }],
      },
      borderRadius: { card: "20px", control: "12px" },
      boxShadow: {
        neu: "8px 8px 20px #050505, -4px -4px 14px #1C1C1C",
        "neu-inset": "inset 4px 4px 10px #050505, inset -3px -3px 8px #222222",
      },
    },
  },
  plugins: [],
};

export default config;
