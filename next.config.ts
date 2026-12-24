import type { NextConfig } from "next";

const CANONICAL = "https://eatcrunchcartel.com";
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

/** Every non-canonical host goes to the same path on eatcrunchcartel.com with a 301. */
const otherHosts = ["eatcrunchcartel.in", "www.eatcrunchcartel.in", "www.eatcrunchcartel.com"];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  async redirects() {
    const owner = { source: "/owner", destination: "/owner/menu", permanent: false };
    return [owner, ...otherHosts.map((host) => ({
      source: "/:path*",
      has: [{ type: "host" as const, value: host }],
      destination: `${CANONICAL}/:path*`,
      statusCode: 301 as const,
    }))];
  },
};

export default nextConfig;
