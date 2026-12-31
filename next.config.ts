import type { NextConfig } from "next";
import { ENABLE_EQUIPMENT_CATALOG_PAGE } from "./src/lib/features";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  serverExternalPackages: ["better-sqlite3", "pg"],
  allowedDevOrigins: [
    "192.168.1.38",
    "192.168.1.11",
    "192.168.1.22",
    "localhost",
    "127.0.0.1",
  ],
  async redirects() {
    if (!ENABLE_EQUIPMENT_CATALOG_PAGE) {
      return [
        {
          source: "/admin/equipment-catalog",
          destination: "/admin/attempts",
          permanent: false,
        },
        {
          source: "/admin/equipment-catalog/:path*",
          destination: "/admin/attempts",
          permanent: false,
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
