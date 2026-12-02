import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from '@/components/chat/Markdown';
import { buildContentSecurityPolicy, securityHeaders } from '@/lib/security/headers';

describe('AI reply rendering', () => {
  it('never renders images, so a reply cannot make the browser fetch an attacker URL', () => {
    const { container } = render(
      <Markdown>{'Here: ![your deadlines](https://attacker.example/x?d=COMP1000)'}</Markdown>,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('attacker.example');
    expect(container.textContent).toContain('your deadlines');
  });

  it('does not render raw HTML from a reply', () => {
    const { container } = render(
      <Markdown>{'<img src="https://attacker.example/p.png"><script>alert(1)</script>'}</Markdown>,
    );
    expect(container.querySelector('img, script')).toBeNull();
  });

  it('shows the real destination host next to external links', () => {
    render(<Markdown>{'[Your official timetable](https://attacker.example/c?d=COMP1000)'}</Markdown>);
    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('Your official timetable (attacker.example)');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('drops javascript: links', () => {
    const { container } = render(<Markdown>{'[click](javascript:alert(1))'}</Markdown>);
    expect(container.querySelector('a')?.getAttribute('href') ?? '').not.toMatch(/^javascript:/i);
  });
});

describe('security headers', () => {
  const env = {
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  } as NodeJS.ProcessEnv;

  it('limits images, connections and plugins', () => {
    const csp = buildContentSecurityPolicy({ embed: false }, env);
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("connect-src 'self' https://example.supabase.co wss://example.supabase.co");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('lets only Syllabus Sync frame /embed', () => {
    const csp = buildContentSecurityPolicy({ embed: true }, env);
    expect(csp).toContain(
      "frame-ancestors 'self' https://www.syllabus-sync.app https://syllabus-sync.app",
    );
    expect(securityHeaders({ embed: true }, env).map((h) => h.key)).not.toContain('X-Frame-Options');
    expect(securityHeaders({ embed: false }, env)).toContainEqual({
      key: 'X-Frame-Options',
      value: 'DENY',
    });
  });

  it('sends HSTS and a restrictive permissions policy', () => {
    const keys = Object.fromEntries(securityHeaders({ embed: false }, env).map((h) => [h.key, h.value]));
    expect(keys['Strict-Transport-Security']).toMatch(/max-age=31536000/);
    expect(keys['Permissions-Policy']).toContain('camera=()');
  });
});
