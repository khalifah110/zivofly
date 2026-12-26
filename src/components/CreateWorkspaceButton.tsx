import React, { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { createMyWorkspace } from '../lib/team';

interface CreateWorkspaceButtonProps {
  onCreated: (workspaceId: string) => void;
}

export const CreateWorkspaceButton: React.FC<CreateWorkspaceButtonProps> = ({ onCreated }) => {
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      const workspaceId = await createMyWorkspace();
      toast.success('Your workspace is ready');
      onCreated(workspaceId);
    } catch (err: any) {
      toast.error(err?.message || 'Could not create your workspace');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <button
      type="button"
      disabled={isCreating}
      onClick={() => void handleCreate()}
      className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
    >
      {isCreating ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
      <span>Create my own workspace</span>
    </button>
  );
};
