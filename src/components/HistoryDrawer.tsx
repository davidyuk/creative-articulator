import { useEffect, useMemo } from 'react';
import { MESSAGES } from '../core/i18n';
import type { Locale, TrajectoryNode } from '../core/types';

interface HistoryDrawerProps {
  locale: Locale;
  open: boolean;
  nodes: Record<string, TrajectoryNode>;
  currentNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

export function HistoryDrawer({
  locale,
  open,
  nodes,
  currentNodeId,
  onSelectNode,
  onClose,
}: HistoryDrawerProps) {
  const t = MESSAGES[locale];
  const ordered = useMemo(
    () => Object.values(nodes).sort((a, b) => a.createdAt - b.createdAt),
    [nodes]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.historyAria}
    >
      <aside
        className="h-full w-full max-w-[440px] border-l border-white/[0.1] bg-[#12141a]/98 shadow-[-24px_0_70px_rgba(0,0,0,0.65)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 className="text-sm font-medium tracking-wide text-[#efede7]">{t.historyHeading}</h2>
            <p className="text-[11px] text-[#7c7970] mt-0.5">{t.historySubline(ordered.length)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeHistory}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] text-[#9c9990] transition-colors hover:bg-white/[0.06] hover:text-[#efede7] cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="cube-scroll flex-1 overflow-y-auto p-4 flex flex-col gap-2">
          {ordered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#6f6d65]">{t.historyEmpty}</div>
          ) : (
            ordered.map((node) => {
              const isCurrent = node.id === currentNodeId;
              const activeText = node.faces[node.activeFace] ?? node.faces[0] ?? '';

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    onSelectNode(node.id);
                    onClose();
                  }}
                  className={`w-full text-left rounded-xl border px-3.5 py-3 transition-all cursor-pointer ${
                    isCurrent
                      ? 'border-[#d6c39c]/55 bg-[#d6c39c]/[0.09] shadow-[0_0_24px_rgba(214,195,156,0.12)]'
                      : 'border-white/[0.07] bg-white/[0.02] hover:border-white/[0.18] hover:bg-white/[0.045]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isCurrent ? 'bg-[#d6c39c]' : 'bg-white/[0.25]'
                        }`}
                      />
                      {node.incomingPole ? (
                        <span className="truncate rounded-full border border-white/[0.1] bg-black/25 px-2 py-0.5 text-[10px] text-[#ded5c0]">
                          → {node.incomingPole}
                        </span>
                      ) : (
                        <span className="rounded-full border border-white/[0.08] bg-black/20 px-2 py-0.5 text-[10px] text-[#9c9990]">
                          {t.startBadge}
                        </span>
                      )}
                      {node.incomingAxis ? (
                        <span className="hidden sm:inline truncate text-[10px] text-[#6d6a62]">
                          ({node.incomingAxis.left} ↔ {node.incomingAxis.right})
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <p className="font-literary text-sm leading-relaxed text-[#eceae4]">
                    {activeText}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
