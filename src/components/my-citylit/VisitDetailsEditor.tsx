import { Check } from '@phosphor-icons/react';
import { useState } from 'react';
import { LANDMARKS } from '../../data/landmarks';
import type { LandmarkVisitDetails } from '../../types/citylit';

export function VisitDetailsEditor({
  index,
  details,
  onSave,
}: {
  index: number;
  details: LandmarkVisitDetails;
  onSave: (index: number, details: LandmarkVisitDetails) => void;
}) {
  const [hours, setHours] = useState(details.openingHours ?? '');
  const [access, setAccess] = useState(details.accessNotes ?? '');
  const [officialUrl, setOfficialUrl] = useState(details.officialUrl ?? '');

  return (
    <form
      className="rounded-xl border border-white/10 p-3 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const url = officialUrl.trim();
        if (url && !/^https:\/\//i.test(url)) return;
        onSave(index, {
          openingHours: hours.trim() || undefined,
          accessNotes: access.trim() || undefined,
          officialUrl: url || undefined,
          verifiedAt: hours.trim() || access.trim() || url ? Date.now() : undefined,
        });
      }}
    >
      <div>
        <h3 className="m-0 text-[12px] font-semibold">Visit details · {LANDMARKS[index].k}</h3>
        <p className="m-0 mt-1 text-[10px] text-[#a9a69e]">
          Add details you verify with the venue. Citylit doesn’t supply current hours or
          accessibility status.
        </p>
      </div>
      <input
        value={hours}
        onChange={(event) => setHours(event.target.value)}
        maxLength={240}
        placeholder="Opening hours (verified by you)"
        aria-label="Verified opening hours"
        className="w-full rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px]"
      />
      <textarea
        value={access}
        onChange={(event) => setAccess(event.target.value)}
        maxLength={500}
        rows={2}
        placeholder="Access and accessibility notes"
        aria-label="Visit access notes"
        className="w-full resize-y rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px]"
      />
      <div className="flex gap-2">
        <input
          type="url"
          value={officialUrl}
          onChange={(event) => setOfficialUrl(event.target.value)}
          placeholder="Official venue URL (https://…)"
          aria-label="Official venue URL"
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px]"
        />
        <button
          type="submit"
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[#e8b04a]/35 px-3 text-[10px] text-[#e8b04a]"
        >
          <Check size={13} />
          Save
        </button>
      </div>
      {details.officialUrl && (
        <a
          href={details.officialUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[10px] text-[#e8b04a] underline underline-offset-2"
        >
          Open official venue site
        </a>
      )}
      {details.verifiedAt && (
        <p className="m-0 text-[9px] text-[#a9a69e]">
          Your details saved {new Date(details.verifiedAt).toLocaleDateString()}
        </p>
      )}
    </form>
  );
}
