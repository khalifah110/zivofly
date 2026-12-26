import React, { useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { OwnerWorkspace } from '../types';
import { uploadBusinessPicture } from '../lib/team';

interface BusinessPictureProps {
  workspace: OwnerWorkspace;
  /** The person's own photo and initials, shown until a business picture is uploaded. */
  personPhotoUrl?: string;
  initials: string;
  onChanged: (logoUrl: string) => void;
}

/** The business picture beside the owner's name. Click it to upload a new one. */
export const BusinessPicture: React.FC<BusinessPictureProps> = ({
  workspace,
  personPhotoUrl,
  initials,
  onChanged,
}) => {
  const pictureUrl = workspace.logoUrl || personPhotoUrl;
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploading(true);
    try {
      onChanged(await uploadBusinessPicture(workspace.id, file));
      toast.success('Business picture saved');
    } catch (err: any) {
      toast.error(err?.message || 'Could not upload the picture');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={isUploading}
        onClick={() => inputRef.current?.click()}
        aria-label="Upload business picture"
        title="Upload business picture"
        className="relative block size-16 rounded-2xl shadow-md cursor-pointer disabled:opacity-70"
      >
        {pictureUrl ? (
          <img
            src={pictureUrl}
            alt={workspace.name}
            className="size-16 rounded-2xl object-cover border border-border"
          />
        ) : (
          <span className="size-16 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center text-xl font-bold font-mono">
            {initials}
          </span>
        )}
        <span className="absolute -bottom-1.5 -right-1.5 size-7 rounded-full bg-card border border-border text-foreground flex items-center justify-center shadow-2xs">
          {isUploading ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
        </span>
      </button>
      <input
        ref={inputRef}
        id="business-picture-input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => void handleFile(e)}
      />
    </>
  );
};
