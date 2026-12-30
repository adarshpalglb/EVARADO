import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  language: string;
  code: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-2xl border border-[#e3e3e3] bg-[#f8fafd] dark:border-[#27272a] dark:bg-[#0f0f11]">
      <div className="flex items-center justify-between border-b border-[#e3e3e3] px-4 py-2 dark:border-[#27272a]">
        <span className="font-mono text-xs text-[#444746] dark:text-[#d4d4d8]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#444746] transition-colors hover:bg-[#e8edf5] hover:text-[#1f1f1f] focus-visible:outline-2 focus-visible:outline-[#1a73e8] dark:text-[#d4d4d8] dark:hover:bg-[#2c2c30] dark:hover:text-[#e3e3e3]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#188038] dark:text-[#81c995]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <div className="custom-scrollbar overflow-x-auto p-4">
        <pre className="m-0 font-mono text-[13.5px] leading-relaxed text-[#1f1f1f] dark:text-[#f4f4f5]">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
};

function normalizeMarkdown(raw: string): string {
  // Split by fenced code blocks so we never alter code contents
  const parts = raw.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      let text = part;
      // Ensure blank line before headings accidentally glued to previous sentence or table row
      text = text.replace(/([^\n#])\s*(#{1,4}\s+)/g, '$1\n\n$2');
      // Ensure line break before table rows that were joined as `| cell || cell |`
      text = text.replace(/\|\s*\|(?=\s*[:\-\w*`])/g, '|\n|');
      // Ensure blank line before a Markdown table header glued to prose/heading
      text = text.replace(/([^\n|])(\|[^|\n]+\|[^|\n]+\|)/g, '$1\n\n$2');
      // Ensure blank line before a blockquote callout glued to prose/list
      text = text.replace(/([.!?*`\)])\s*(>\s+\*\*)/g, '$1\n\n$2');
      // Ensure newline before bullet items glued right after a heading or colon
      text = text.replace(/([?:.!])\s*(\*\s+\*\*)/g, '$1\n\n$2');
      return text;
    })
    .join('');
}

interface MarkdownRendererProps {
  content: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  const formatted = normalizeMarkdown(content);
  return (
    <div className="lumina-prose text-[#1f1f1f] dark:text-[#f4f4f5]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...rest }) {
            const match = /language-([\w+-]+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');

            if (isBlock) {
              return <CodeBlock language={match?.[1] || 'text'} code={text} />;
            }

            return (
              <code
                className="rounded-md bg-[#f0f4f9] px-1.5 py-0.5 font-mono text-[0.88em] text-[#1f1f1f] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                {...rest}
              >
                {children}
              </code>
            );
          },
          pre({ children }) {
            return <>{children}</>;
          },
          table({ children }) {
            return (
              <div className="custom-scrollbar my-4 overflow-x-auto rounded-2xl border border-[#cfd6e2] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-[#2e2e32] dark:bg-[#1a1b1e]">
                <table className="m-0 w-full min-w-[320px] border-collapse text-left text-[0.9rem]">
                  {children}
                </table>
              </div>
            );
          },
          thead({ children }) {
            return (
              <thead className="border-b-2 border-[#cfd6e2] bg-[#edf3fc] text-[#0f172a] dark:border-[#3f3f46] dark:bg-[#18181b] dark:text-[#fafafa]">
                {children}
              </thead>
            );
          },
          tr({ children }) {
            return (
              <tr className="border-b border-[#e2e7ef] transition-colors last:border-b-0 hover:bg-[#f6f9ff] dark:border-[#27272a] dark:hover:bg-[#23262c]/70">
                {children}
              </tr>
            );
          },
          th({ children }) {
            return (
              <th className="w-auto border-r border-[#cfd6e2] px-4 py-2.5 text-[0.86rem] font-semibold tracking-[0.01em] text-[#0f172a] last:border-r-0 dark:border-[#2e2e32] dark:text-[#fafafa]">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="border-r border-[#e2e7ef] px-4 py-3 align-top leading-relaxed text-[#1f2937] last:border-r-0 dark:border-[#27272a] dark:text-[#e2e6ec]">
                {children}
              </td>
            );
          },
          blockquote({ children }) {
            return (
              <blockquote className="my-3.5 rounded-r-xl border-l-[3px] border-[#1a73e8] bg-[#f0f6ff] px-4 py-3 text-[0.94rem] leading-relaxed text-[#1f2937] dark:border-white/[0.24] dark:bg-[#1f2a3d]/70 dark:text-[#f4f4f5]">
                {children}
              </blockquote>
            );
          },
          a({ href, children, ...rest }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium underline decoration-[#1a73e8]/40 underline-offset-2 transition-colors hover:decoration-[#1a73e8] dark:decoration-[#8ab4f8]/40 dark:hover:decoration-[#8ab4f8]"
                {...rest}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {formatted}
      </ReactMarkdown>
    </div>
  );
};
