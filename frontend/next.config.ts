import type { NextConfig } from "next";

/** Where the Express backend runs; the website's domain forwards Meta's webhook calls to it. */
const backendUrl = process.env.BACKEND_URL || "https://bizinvite.onrender.com";

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  async rewrites() {
    return [{ source: "/api/v1/webhooks/:path*", destination: `${backendUrl}/api/v1/webhooks/:path*` }];
  },
};

export default nextConfig;
