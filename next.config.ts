import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  serverExternalPackages: ["better-sqlite3", "pg"],
  allowedDevOrigins: ["192.168.1.38", "192.168.1.11", "192.168.1.22", "localhost", "127.0.0.1"],
};

export default nextConfig;
