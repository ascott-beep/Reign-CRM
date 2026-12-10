import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typescript: {
    ignoreBuildErrors: false,
  },
  serverExternalPackages: ["@prisma/client"],
  // Round 10 item 9: crm.reign.partners is the old address -- send it to
  // atlas.reign.partners permanently, keeping the path and query string.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "crm.reign.partners" }],
        destination: "https://atlas.reign.partners/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
