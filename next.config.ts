import type { NextConfig } from "next";

const config: NextConfig = {
  // The development badge would cover the phone tab bar.
  devIndicators: false,
  // Packs everything the server needs into one folder for the Docker image.
  output: "standalone",
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default config;
