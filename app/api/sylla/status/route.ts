// Reports (honestly) whether a real AI provider is configured, so the client
// can show a "development preview — mock responses" notice when it is not.
// Never exposes the key itself.

import { aiProviderMode } from '@/lib/sylla/cost-controls';

export function GET() {
  return Response.json({
    // False when no key is set OR when SYLLA_AI_PROVIDER=mock forces mock
    // replies, so the client shows the "mock responses" notice in both cases.
    aiConfigured: aiProviderMode() === 'gemini',
  });
}
