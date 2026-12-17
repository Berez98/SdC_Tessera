import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { sanitizeMarkdownUrl } from "./markdown-utils.ts";

type Props = {
  content: string;
  className?: string;
};

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="mt-6 mb-3 break-words page-title first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-6 mb-2.5 break-words border-b border-outline-variant pb-1.5 font-headline text-headline-md text-on-surface first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-5 mb-2 break-words font-title text-title-lg text-on-surface first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-4 mb-1.5 break-words font-body text-body-lg font-semibold text-on-surface first:mt-0">
      {children}
    </h4>
  ),
  p: ({ children }) => (
    <p className="my-3 break-words leading-relaxed text-on-surface first:mt-0 last:mb-0">
      {children}
    </p>
  ),
  ul: ({ children, className }) => {
    const isTaskList = className?.includes("contains-task-list");
    return (
      <ul
        className={
          isTaskList
            ? "my-3 list-none space-y-1.5 pl-1 text-on-surface"
            : "my-3 list-disc space-y-1.5 pl-5 text-on-surface"
        }
      >
        {children}
      </ul>
    );
  },
  ol: ({ children }) => (
    <ol className="my-3 list-decimal space-y-1.5 pl-5 text-on-surface">{children}</ol>
  ),
  li: ({ children, className }) => {
    const isTaskItem = className?.includes("task-list-item");
    return (
      <li
        className={
          isTaskItem
            ? "flex items-start gap-2 break-words leading-relaxed"
            : "break-words leading-relaxed"
        }
      >
        {children}
      </li>
    );
  },
  input: ({ type, checked }) => {
    if (type !== "checkbox") return null;
    return (
      <input
        type="checkbox"
        checked={Boolean(checked)}
        disabled
        readOnly
        aria-label={checked ? "Attività completata" : "Attività da fare"}
        className="mt-1 h-4 w-4 shrink-0 rounded border-outline accent-primary"
      />
    );
  },
  blockquote: ({ children }) => (
    <blockquote className="my-4 rounded-r-md border-l-4 border-primary/60 bg-surface-container/60 py-2 pr-3 pl-4 text-on-surface-variant italic">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => {
    if (!href) {
      return <span className="text-on-surface-variant">{children}</span>;
    }
    const isExternal = href.startsWith("http://") || href.startsWith("https://");
    return (
      <a
        href={href}
        className="link break-words [overflow-wrap:anywhere]"
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
      >
        {children}
      </a>
    );
  },
  code: ({ className, children }) => {
    const isBlock = Boolean(className && className.startsWith("language-"));
    if (isBlock) {
      return (
        <code className={`font-mono text-xs sm:text-sm ${className ?? ""}`}>
          {children}
        </code>
      );
    }
    return (
      <code className="rounded-md bg-surface-container px-1.5 py-0.5 font-mono text-[0.875em] text-on-surface">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="my-4 max-w-full overflow-x-auto rounded-md border border-outline-variant bg-surface-container p-3.5 font-mono text-xs leading-relaxed text-on-surface sm:text-sm">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-4 max-w-full overflow-x-auto rounded-md border border-outline-variant">
      <table className="w-full border-collapse text-left text-sm">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-surface-container">{children}</thead>,
  th: ({ children }) => (
    <th className="border-b border-outline-variant px-3 py-2 font-semibold text-on-surface">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-outline-variant px-3 py-2 text-on-surface">
      {children}
    </td>
  ),
  hr: () => <hr className="my-6 border-outline-variant" />,
  strong: ({ children }) => <strong className="font-semibold text-on-surface">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
};

export function MarkdownViewer({ content, className }: Props) {
  return (
    <div className={`min-w-0 text-sm sm:text-base ${className ?? ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={sanitizeMarkdownUrl}
        components={markdownComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
