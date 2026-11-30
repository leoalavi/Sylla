import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security/headers";

/**
 * Security headers: see lib/security/headers.ts.
 *
 * Only /embed is frameable, and only by Syllabus Sync (its bottom-right Sylla
 * panel). Every other page refuses to be framed, which blocks clickjacking.
 * SYLLA_FRAME_ANCESTORS (space-separated origins) overrides the default.
 */
const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/((?!embed).*)", headers: securityHeaders({ embed: false }) },
      { source: "/embed", headers: securityHeaders({ embed: true }) },
    ];
  },
};

export default nextConfig;
