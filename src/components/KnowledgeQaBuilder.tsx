import React, { useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';

interface QaPair {
  question: string;
  answer: string;
}

/** Turns question / answer pairs into plain text for the knowledge base. Exported for tests. */
export function buildQaText(pairs: QaPair[]): string {
  return pairs
    .map((p) => ({ q: p.question.trim(), a: p.answer.trim() }))
    .filter((p) => p.q && p.a)
    .map((p) => `Question: ${p.q}\nAnswer: ${p.a}`)
    .join('\n\n');
}

interface KnowledgeQaBuilderProps {
  isSaving: boolean;
  onAdd: (title: string, content: string) => Promise<boolean>;
}

const inputClass =
  'w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none shadow-2xs disabled:opacity-60';

/**
 * Lets the owner type the questions customers ask and the answers, instead of
 * writing a whole document. Saved as one text document in the knowledge base.
 */
export const KnowledgeQaBuilder: React.FC<KnowledgeQaBuilderProps> = ({ isSaving, onAdd }) => {
  const [title, setTitle] = useState('Questions and answers');
  const [pairs, setPairs] = useState<QaPair[]>([{ question: '', answer: '' }]);
  const content = buildQaText(pairs);

  const update = (index: number, key: keyof QaPair, value: string) =>
    setPairs((prev) => prev.map((p, i) => (i === index ? { ...p, [key]: value } : p)));

  const handleAdd = async () => {
    const ok = await onAdd(title.trim() || 'Questions and answers', content);
    if (ok) setPairs([{ question: '', answer: '' }]);
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="space-y-1">
        <label className="text-xs font-semibold text-foreground">Title</label>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} disabled={isSaving} className={inputClass} />
      </div>

      {pairs.map((pair, index) => (
        <div key={index} className="rounded-xl border border-border bg-background/50 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-muted-foreground">Question {index + 1}</span>
            {pairs.length > 1 && (
              <button
                type="button"
                onClick={() => setPairs((prev) => prev.filter((_, i) => i !== index))}
                disabled={isSaving}
                className="p-1 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                aria-label={`Remove question ${index + 1}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
          <input
            type="text"
            placeholder="e.g. Do you deliver to Kano?"
            value={pair.question}
            onChange={(e) => update(index, 'question', e.target.value)}
            disabled={isSaving}
            className={inputClass}
          />
          <textarea
            rows={2}
            placeholder="e.g. Yes. Delivery to Kano is ₦3,500 and takes 2 to 3 days."
            value={pair.answer}
            onChange={(e) => update(index, 'answer', e.target.value)}
            disabled={isSaving}
            className={`${inputClass} leading-relaxed`}
          />
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setPairs((prev) => [...prev, { question: '', answer: '' }])}
          disabled={isSaving}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
        >
          <Plus className="size-3.5" />
          <span>Add another question</span>
        </button>
        <button
          type="button"
          onClick={() => void handleAdd()}
          disabled={isSaving || !content}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity disabled:opacity-50 flex items-center gap-1.5 shadow-xs cursor-pointer"
        >
          {isSaving ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              <span>Saving to Database...</span>
            </>
          ) : (
            <>
              <Plus className="size-3.5" />
              <span>Add to Knowledge Base</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
