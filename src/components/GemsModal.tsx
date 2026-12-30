import React, { useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Code2,
  Globe,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { GemPersona } from '../lib/types';

export function GemIcon({ iconKey, className = 'h-5 w-5' }: { iconKey: GemPersona['iconKey']; className?: string }) {
  switch (iconKey) {
    case 'code':
      return <Code2 className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'pen':
      return <PenLine className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'briefcase':
      return <Briefcase className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

interface GemsModalProps {
  open: boolean;
  onClose: () => void;
  gems: GemPersona[];
  activeGemId: string;
  onSelectGem: (gemId: string) => void;
  onCreateGem: (gem: GemPersona) => void;
  onDeleteGem: (gemId: string) => void;
}

export const GemsModal: React.FC<GemsModalProps> = ({
  open,
  onClose,
  gems,
  activeGemId,
  onSelectGem,
  onCreateGem,
  onDeleteGem,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [instruction, setInstruction] = useState('');

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !instruction.trim()) return;
    const newGem: GemPersona = {
      id: `custom-${Date.now()}`,
      name: name.trim(),
      shortDesc: shortDesc.trim() || 'Custom AI assistant',
      systemInstruction: instruction.trim(),
      iconKey: 'spark',
      accentClass: 'text-[#1a73e8] dark:text-[#f4f4f5]',
      isCustom: true,
      starters: [
        `Help me get started using ${name.trim()}`,
        'Give me your top 3 recommendations',
      ],
    };
    onCreateGem(newGem);
    onSelectGem(newGem.id);
    setName('');
    setShortDesc('');
    setInstruction('');
    setCreating(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gems and assistants"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              {creating ? 'Create a custom Gem' : 'Gems & assistants'}
            </h2>
            <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
              {creating
                ? 'Give your assistant a focused role and instructions'
                : 'Specialized AI personas tuned for different workflows'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gems"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 overflow-y-auto p-6">
          {creating ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Fitness Coach, YouTube Script Writer"
                  className="w-full rounded-xl bg-[#f0f4f9] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:ring-2 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  Short description
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={shortDesc}
                  onChange={(e) => setShortDesc(e.target.value)}
                  placeholder="What does this assistant help with?"
                  className="w-full rounded-xl bg-[#f0f4f9] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:ring-2 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  Instructions
                </label>
                <textarea
                  required
                  rows={5}
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="Example: You are an expert YouTube Shorts strategist. Write punchy 30-second scripts in Hinglish with a strong 2-second hook..."
                  className="w-full resize-none rounded-xl bg-[#f0f4f9] px-3.5 py-2.5 text-sm leading-relaxed text-[#1f1f1f] outline-none focus:ring-2 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="rounded-full px-5 py-2.5 text-sm font-medium text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#1a73e8] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                >
                  Save Gem
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {gems.map((gem) => {
                  const selected = gem.id === activeGemId;
                  return (
                    <div
                      key={gem.id}
                      className={`group relative flex flex-col justify-between rounded-2xl p-4 transition-colors ${
                        selected
                          ? 'bg-[#d3e3fd]/65 ring-1 ring-[#1a73e8]/40 dark:bg-[#27272a]/45 dark:ring-white/[0.25]/40'
                          : 'bg-[#f8fafd] hover:bg-[#eef2f8] dark:bg-[#1c1c1f] dark:hover:bg-[#27272a]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectGem(gem.id);
                          onClose();
                        }}
                        className="text-left"
                      >
                        <div className={`mb-2.5 ${gem.accentClass}`}>
                          <GemIcon iconKey={gem.iconKey} className="h-5 w-5" />
                        </div>
                        <div className="font-display text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                          {gem.name}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                          {gem.shortDesc}
                        </p>
                      </button>

                      {gem.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteGem(gem.id)}
                          aria-label={`Delete ${gem.name}`}
                          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-[#5f6368] opacity-70 hover:bg-[#fce8e6] hover:text-[#b3261e] hover:opacity-100 dark:text-[#a1a1aa] dark:hover:bg-[#3c2322] dark:hover:text-[#f28b82]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-black/20 px-4 py-3 text-sm font-medium text-[#1a73e8] transition-colors hover:bg-[#f0f4f9] dark:border-white/20 dark:text-[#f4f4f5] dark:hover:bg-[#222225]"
              >
                <Plus className="h-4.5 w-4.5" />
                <span>Create custom Gem</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
