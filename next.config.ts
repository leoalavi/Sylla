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
      // API routes: full static headers, including a script-free CSP.
      { source: "/api/:path*", headers: securityHeaders({ embed: false }) },
      // Pages: the nonce-based CSP is set per request by proxy.ts.
      { source: "/((?!embed|api/).*)", headers: securityHeaders({ embed: false, csp: false }) },
      { source: "/embed", headers: securityHeaders({ embed: true, csp: false }) },
    ];
  },
};

export default nextConfig;
