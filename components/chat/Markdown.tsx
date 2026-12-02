import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Assistant-message markdown: GFM (tables, strikethrough, task lists) with
 * styling tuned for chat bubbles. Wide tables/code scroll inside their own
 * container so bubbles never overflow the viewport.
 *
 * SECURITY: AI replies can be steered by text inside an uploaded document or a
 * student's own data (prompt injection). An image would make the browser fetch
 * its URL automatically, which could carry data out without any click, so
 * images are never rendered: only their alt text is shown, as plain text. Raw
 * HTML is not rendered (react-markdown's default), and react-markdown's URL
 * transform drops javascript: and similar links. The CSP in
 * lib/security/headers.ts is the second layer (img-src 'self').
 */
function externalHost(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.host : null;
  } catch {
    return null; // relative links stay on Sylla
  }
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed [&>*:first-child]:mt-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (props) => <h3 className="mt-4 text-base font-semibold" {...props} />,
          h2: (props) => <h3 className="mt-4 text-base font-semibold" {...props} />,
          h3: (props) => <h4 className="mt-3 text-sm font-semibold" {...props} />,
          h4: (props) => <h5 className="mt-3 text-sm font-semibold" {...props} />,
          p: (props) => <p {...props} />,
          ul: (props) => <ul className="list-disc space-y-1 pl-5" {...props} />,
          ol: (props) => <ol className="list-decimal space-y-1 pl-5" {...props} />,
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          a: ({ node, href, children, ...props }) => {
            // Show the real destination next to external links, so a link
            // planted by prompt injection can't hide where it goes (e.g. a
            // harmless-looking label pointing at a URL that carries data).
            const host = externalHost(href);
            return (
              <a
                {...props}
                href={href}
                className="text-primary underline underline-offset-2"
                target="_blank"
                rel="noopener noreferrer"
                title={href}
              >
                {children}
                {host && (
                  <>
                    {' '}
                    <span className="text-xs text-muted-foreground">({host})</span>
                  </>
                )}
              </a>
            );
          },
          blockquote: (props) => (
            <blockquote
              className="border-l-2 border-primary/50 pl-3 text-muted-foreground"
              {...props}
            />
          ),
          code: ({ className, children, ...props }) => {
            // Block code arrives wrapped in <pre>; inline code has no newline.
            const isBlock = /language-/.test(className ?? '') || String(children).includes('\n');
            if (isBlock) {
              return (
                <code className={`font-mono text-xs ${className ?? ''}`} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: (props) => (
            <pre
              className="overflow-x-auto rounded-xl border border-border bg-muted p-3"
              {...props}
            />
          ),
          table: (props) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs" {...props} />
            </div>
          ),
          th: (props) => (
            <th
              className="border-b border-border px-2 py-1.5 text-left font-semibold"
              {...props}
            />
          ),
          td: (props) => (
            <td className="border-b border-border/60 px-2 py-1.5 align-top" {...props} />
          ),
          hr: () => <hr className="border-border" />,
          img: ({ alt }) => (alt ? <span className="italic text-muted-foreground">{alt}</span> : null),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
