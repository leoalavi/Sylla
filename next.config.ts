import type { NextConfig } from "next";
import { buildContentSecurityPolicy, securityHeaders } from "./lib/security/headers";

/**
 * Security headers: see lib/security/headers.ts.
 *
 * Only /embed is frameable, and only by Syllabus Sync (its bottom-right Sylla
 * panel). Every other page refuses to be framed, which blocks clickjacking.
 * SYLLA_FRAME_ANCESTORS (space-separated origins) overrides the default.
 */
/** The paths proxy.ts does NOT run on (except /api, which has its own rule). */
export const STATIC_PATHS =
  "/((?:_next/.*)|favicon\\.ico|(?!api/).*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|json))";

const nextConfig: NextConfig = {
  async headers() {
    return [
      // API routes: full static headers, including a script-free CSP.
      { source: "/api/:path*", headers: securityHeaders({ embed: false }) },
      // Pages: the nonce-based CSP is set per request by proxy.ts.
      { source: "/((?!embed|api/).*)", headers: securityHeaders({ embed: false, csp: false }) },
      { source: "/embed", headers: securityHeaders({ embed: true, csp: false }) },
      // Everything proxy.ts skips (Next internals, the favicon and static
      // files such as SVGs) gets the strict, script-free policy, so no
      // response is ever served without a CSP. Keep in step with the proxy
      // matcher. The page rule above sets no CSP, so there is never a second
      // policy on these paths.
      { source: STATIC_PATHS, headers: [{ key: "Content-Security-Policy", value: buildContentSecurityPolicy({ embed: false }) }] },
    ];
  },
};

export default nextConfig;
