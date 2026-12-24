import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; description: string }>;
}> = [
  {
    title: 'Global',
    items: [
      { keys: ['c'], description: 'Create issue (in current project if open)' },
      { keys: ['/'], description: 'Focus Issues search' },
      { keys: ['?'], description: 'Open keyboard shortcuts help' },
      { keys: ['Esc'], description: 'Close this dialog' },
    ],
  },
  {
    title: 'Issue lists & board',
    items: [
      { keys: ['j'], description: 'Select next issue' },
      { keys: ['k'], description: 'Select previous issue' },
      { keys: ['Enter', 'o'], description: 'Open selected issue' },
      { keys: ['a'], description: 'Assign selected issue to me' },
    ],
  },
  {
    title: 'Issue view',
    items: [
      { keys: ['a'], description: 'Assign open issue to me' },
      { keys: ['m'], description: 'Jump to comment box and focus it' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(9,30,66,0.54)] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="w-full max-w-xl rounded-[3px] bg-white shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]"
      >
        <div className="flex items-center justify-between border-b border-[#DFE1E6] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#0052CC]" />
            <h2 className="text-[16px] font-semibold text-[#172B4D]">Keyboard shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[#F4F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-5 p-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#5E6C84]">
                {group.title}
              </h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.description}
                    className="flex items-center justify-between gap-2 text-[13px] text-[#172B4D]"
                  >
                    <span>{item.description}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && <span className="text-[11px] text-[#7A869A]">/</span>}
                          <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#172B4D]">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-[#DFE1E6] bg-[#FAFBFC] px-5 py-2.5 text-[12px] text-[#5E6C84]">
          <span>Shortcuts are ignored while typing in inputs.</span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[3px] bg-[#0052CC] px-3 py-1 font-medium text-white hover:bg-[#0747A6]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
