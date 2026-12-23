import katex from 'katex';
import { Maximize2, Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { RichBlock } from '../../shared/types';
import { assetUrl } from '../lib/offline';

function renderMath(tex: string, displayMode: boolean): { html: string; failed: boolean } {
  try {
    return {
      html: katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      }),
      failed: false,
    };
  } catch {
    return { html: '', failed: true };
  }
}

function InlineMath({ tex }: { tex: string }) {
  const rendered = useMemo(() => renderMath(tex, false), [tex]);
  if (rendered.failed) return <code className="math-fallback">{tex}</code>;
  return <span className="math-inline" dangerouslySetInnerHTML={{ __html: rendered.html }} />;
}

export function InlineText({ text }: { text: string }) {
  const parts = useMemo(() => text.split(/(\$[^$\n]+\$)/g), [text]);
  return (
    <>
      {parts.map((part, index) => {
        if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
          return <InlineMath key={index} tex={part.slice(1, -1)} />;
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}

function MathBlock({ tex }: { tex: string }) {
  const rendered = useMemo(() => renderMath(tex, true), [tex]);
  if (rendered.failed) {
    return (
      <pre className="math-block math-fallback" aria-label="Expressão matemática">
        {tex}
      </pre>
    );
  }
  return (
    <div
      className="math-block"
      role="math"
      aria-label={tex}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
}

interface Point {
  x: number;
  y: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clampScale(value: number): number {
  return Math.min(5, Math.max(1, value));
}

function FigureViewer({
  assetId,
  alt,
  caption,
  compact = false,
}: {
  assetId: string;
  alt: string;
  caption?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef({
    startDistance: 0,
    startScale: 1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const close = () => setOpen(false);
  const changeScale = (next: number) => {
    const clamped = clampScale(next);
    setScale(clamped);
    if (clamped === 1) setOffset({ x: 0, y: 0 });
  };
  const reset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const active = [...pointers.current.values()];
    if (active.length === 1) {
      gesture.current = {
        ...gesture.current,
        startDistance: 0,
        startScale: scale,
        startX: event.clientX,
        startY: event.clientY,
        originX: offset.x,
        originY: offset.y,
      };
    } else if (active.length === 2) {
      gesture.current = {
        ...gesture.current,
        startDistance: distance(active[0], active[1]),
        startScale: scale,
        originX: offset.x,
        originY: offset.y,
      };
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const active = [...pointers.current.values()];
    if (active.length >= 2 && gesture.current.startDistance > 0) {
      const ratio = distance(active[0], active[1]) / gesture.current.startDistance;
      changeScale(gesture.current.startScale * ratio);
      return;
    }
    if (active.length === 1 && scale > 1) {
      setOffset({
        x: gesture.current.originX + event.clientX - gesture.current.startX,
        y: gesture.current.originY + event.clientY - gesture.current.startY,
      });
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // The pointer may already have been released by the browser.
    }
    const remaining = [...pointers.current.values()];
    if (remaining.length === 1) {
      gesture.current = {
        ...gesture.current,
        startDistance: 0,
        startScale: scale,
        startX: remaining[0].x,
        startY: remaining[0].y,
        originX: offset.x,
        originY: offset.y,
      };
    } else if (remaining.length === 0) {
      gesture.current.startDistance = 0;
    }
  };

  return (
    <>
      <figure className={`figure ${compact ? 'figure-compact' : ''}`.trim()}>
        <button
          type="button"
          className={`figure-open ${compact ? 'figure-open-compact' : ''}`.trim()}
          onClick={() => {
            reset();
            setOpen(true);
          }}
          aria-label={`Ampliar figura: ${alt}`}
        >
          {compact ? (
            <>
              <Maximize2 size={16} aria-hidden="true" />
              <span>Ver figura</span>
            </>
          ) : (
            <>
              <img src={assetUrl(assetId)} alt={alt} loading="lazy" draggable={false} />
              <span className="figure-zoom-hint" aria-hidden="true">
                <Maximize2 size={16} />
                Ampliar
              </span>
            </>
          )}
        </button>
        {caption ? <figcaption>{caption}</figcaption> : null}
      </figure>

      {open ? (
        <div
          className="figure-modal"
          role="dialog"
          aria-modal="true"
          aria-label={caption ?? alt}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div className="figure-modal-bar">
            <span className="figure-modal-caption">{caption ?? 'Figura'}</span>
            <div className="figure-modal-controls">
              <button
                type="button"
                className="icon-btn icon-btn-light"
                onClick={() => changeScale(scale - 0.5)}
                aria-label="Diminuir zoom"
              >
                <Minus size={18} />
              </button>
              <span className="zoom-readout" aria-live="polite">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                className="icon-btn icon-btn-light"
                onClick={() => changeScale(scale + 0.5)}
                aria-label="Aumentar zoom"
              >
                <Plus size={18} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-light"
                onClick={reset}
                aria-label="Repor zoom"
              >
                <RotateCcw size={17} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-light"
                onClick={close}
                aria-label="Fechar figura"
              >
                <X size={19} />
              </button>
            </div>
          </div>
          <div
            className="figure-stage"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onWheel={(event) => {
              event.preventDefault();
              changeScale(scale * (event.deltaY < 0 ? 1.12 : 0.89));
            }}
          >
            <img
              src={assetUrl(assetId)}
              alt={alt}
              draggable={false}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              }}
            />
          </div>
          <p className="figure-modal-tip">Arrasta para mover · usa +/− ou o gesto de pinça para ampliar</p>
        </div>
      ) : null}
    </>
  );
}

function BlockView({
  block,
  zoomable,
  compactFigures,
}: {
  block: RichBlock;
  zoomable: boolean;
  compactFigures: boolean;
}): ReactNode {
  switch (block.type) {
    case 'paragraph':
      return (
        <p className="rich-p">
          <InlineText text={block.text} />
        </p>
      );
    case 'math':
      return <MathBlock tex={block.tex} />;
    case 'image':
      if (!zoomable) {
        return (
          <figure className="figure">
            <img
              className="figure-static"
              src={assetUrl(block.assetId)}
              alt={block.alt}
              loading="lazy"
              draggable={false}
            />
            {block.caption ? <figcaption>{block.caption}</figcaption> : null}
          </figure>
        );
      }
      return (
        <FigureViewer
          assetId={block.assetId}
          alt={block.alt}
          caption={block.caption}
          compact={compactFigures}
        />
      );
    case 'list':
      return block.ordered ? (
        <ol className="rich-list rich-list-ordered">
          {block.items.map((item, index) => (
            <li key={index}>
              <InlineText text={item} />
            </li>
          ))}
        </ol>
      ) : (
        <ul className="rich-list">
          {block.items.map((item, index) => (
            <li key={index}>
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      );
    case 'table':
      return (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabela">
          <table className="rich-table">
            <thead>
              <tr>
                {block.headers.map((header, index) => (
                  <th key={index} scope="col">
                    <InlineText text={header} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>
                      <InlineText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'quote':
      return (
        <blockquote className="rich-quote">
          <InlineText text={block.text} />
        </blockquote>
      );
    default:
      return null;
  }
}

export function RichContent({
  blocks,
  className = '',
  zoomable = true,
  compactFigures = false,
}: {
  blocks: RichBlock[];
  className?: string;
  zoomable?: boolean;
  compactFigures?: boolean;
}) {
  if (blocks.length === 0) return null;
  return (
    <div className={`rich-content ${className}`.trim()}>
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} zoomable={zoomable} compactFigures={compactFigures} />
      ))}
    </div>
  );
}
