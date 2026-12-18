import { CheckCircle, DownloadSimple, UploadSimple, WarningCircle } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { useRef, useState, type ChangeEvent } from 'react';
import { ambientAudio } from '../../audio/ambientAudio';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import {
  restoreCitylitBackup,
  serializeCitylitBackup,
  type RestoreBackupResult,
} from '../../services/appStorage';

interface BackupRestoreSectionProps {
  reducedMotion: boolean;
  onBackupRestored?: (result: RestoreBackupResult) => void;
}

export function BackupRestoreSection({
  reducedMotion,
  onBackupRestored,
}: BackupRestoreSectionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const handleExport = () => {
    try {
      const json = serializeCitylitBackup();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `citylit-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      ambientAudio.playUi('success', { intensity: 0.7 });
      setStatus({
        kind: 'success',
        message: 'Backup file downloaded with your stamps, notes, trips & preferences.',
      });
    } catch {
      setStatus({ kind: 'error', message: 'Could not prepare the backup file on this browser.' });
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const restored = restoreCitylitBackup(raw);
      ambientAudio.playUi('success', { intensity: 0.8 });
      setStatus({
        kind: 'success',
        message: `Restored ${restored.summary.visitedCount} stamps, ${restored.summary.notesCount} notes & ${restored.summary.itineraryCount} stops.`,
      });
      onBackupRestored?.(restored);
    } catch (error) {
      setStatus({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Backup restore failed.',
      });
    }
  };

  return (
    <div className="pt-4 border-t border-white/10 space-y-2.5">
      <div>
        <div className="text-[14px] text-[#f3efe6]">Local backup & restore</div>
        <p className="mt-0.5 m-0 text-[11.5px] text-[#a9a69e]/80">
          Everything stays on this device · Export a portable JSON snapshot anytime
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={handleExport}
          className="h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 border border-white/15 bg-white/[0.06] text-[12px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer"
        >
          <DownloadSimple size={14} weight="bold" />
          <span>Export backup</span>
        </m.button>

        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={() => inputRef.current?.click()}
          className="h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 border border-white/15 bg-white/[0.06] text-[12px] text-[#f3efe6] hover:border-[#5cd6a9] hover:text-[#5cd6a9] cursor-pointer"
        >
          <UploadSimple size={14} weight="bold" />
          <span>Restore backup</span>
        </m.button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        aria-label="Choose a Citylit JSON backup file"
        onChange={handleFileChange}
        className="hidden"
      />

      {status && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11.5px] leading-snug ${
            status.kind === 'success'
              ? 'border-[#5cd6a9]/40 bg-[#5cd6a9]/10 text-[#aef2d8]'
              : 'border-[#ff7b7b]/40 bg-[#ff7b7b]/10 text-[#ffd0d0]'
          }`}
        >
          {status.kind === 'success' ? (
            <CheckCircle size={14} weight="fill" className="shrink-0 mt-0.5 text-[#5cd6a9]" />
          ) : (
            <WarningCircle size={14} weight="fill" className="shrink-0 mt-0.5 text-[#ff7b7b]" />
          )}
          <span>{status.message}</span>
        </div>
      )}
    </div>
  );
}
