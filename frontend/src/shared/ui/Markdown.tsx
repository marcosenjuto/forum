import { useMemo, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { parseMarkdown, type Block, type Inline } from '@/shared/lib/markdown'

export interface MarkdownProps {
  source: string | null | undefined
  /** Baja el nivel de los títulos (un `#` del texto pasa a ser h2 con `headingOffset={1}`). */
  headingOffset?: number
  className?: string
}

function renderInline(nodes: Inline[], keyPrefix = ''): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}${index}`
    switch (node.type) {
      case 'text':
        return <span key={key}>{node.text}</span>
      case 'strong':
        return <strong key={key}>{renderInline(node.children, `${key}-`)}</strong>
      case 'em':
        return <em key={key}>{renderInline(node.children, `${key}-`)}</em>
      case 'code':
        return (
          <code key={key} className="rounded-xs bg-surface-2 px-1 py-0.5 text-[0.9em] wrap-anywhere">
            {node.text}
          </code>
        )
      case 'link':
        return (
          <a key={key} href={node.href} target="_blank" rel="noreferrer noopener">
            {renderInline(node.children, `${key}-`)}
          </a>
        )
    }
  })
}

function renderBlock(block: Block, index: number, offset: number): ReactNode {
  switch (block.type) {
    case 'heading': {
      const level = Math.min(6, block.level + offset)
      const Tag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
      return (
        <Tag key={index} id={block.id} className="scroll-mt-28">
          {renderInline(block.children)}
        </Tag>
      )
    }
    case 'paragraph':
      return <p key={index}>{renderInline(block.children)}</p>
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul'
      return (
        <Tag key={index}>
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </Tag>
      )
    }
    case 'code':
      return (
        <pre key={index} className="overflow-x-auto rounded-md border border-line bg-surface-2 p-3 text-xs">
          <code>{block.text}</code>
        </pre>
      )
    case 'table':
      return (
        <div key={index} className="not-prose my-4 max-h-[28rem] overflow-auto rounded-md border border-line">
          <table className="num w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-surface-2 text-xs text-ink-muted">
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap" style={{ textAlign: i === 0 ? 'left' : block.align[i] === 'left' ? 'right' : block.align[i] }}>
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-line">
                  {row.map((cell, i) => (
                    <td key={i} className="px-3 py-1.5 text-ink" style={{ textAlign: i === 0 ? 'left' : block.align[i] === 'left' ? 'right' : block.align[i] }}>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
  }
}

/** Markdown → React, sin HTML crudo. Pensado para textos que escribe el pipeline (advertencias de datos). */
export function Markdown({ source, headingOffset = 0, className }: MarkdownProps) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return <div className={cn('prose-forum', className)}>{blocks.map((block, index) => renderBlock(block, index, headingOffset))}</div>
}
