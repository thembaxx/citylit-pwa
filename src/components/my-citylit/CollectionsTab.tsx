import { Check, MapPin, Path, ShareNetwork, Trash } from '@phosphor-icons/react';
import { LANDMARKS } from '../../data/landmarks';
import type { LandmarkCollection } from '../../lib/tripPlanning';

export function CollectionsTab({
  collectionName,
  collectionSearch,
  collectionChoices,
  collectionSelection,
  collectionSelectionSet,
  collections,
  visited,
  visitedAt,
  onChangeName,
  onChangeSearch,
  onToggleIndex,
  onSaveCollection,
  onDeleteCollection,
  onUseCollection,
  onShareCollection,
  onClose,
  onSelectLandmark,
}: {
  collectionName: string;
  collectionSearch: string;
  collectionChoices: Array<{ landmark: (typeof LANDMARKS)[number]; index: number }>;
  collectionSelection: number[];
  collectionSelectionSet: Set<number>;
  collections: readonly LandmarkCollection[];
  visited: ReadonlySet<number>;
  visitedAt: Readonly<Record<number, number>>;
  onChangeName: (name: string) => void;
  onChangeSearch: (query: string) => void;
  onToggleIndex: (index: number) => void;
  onSaveCollection: (name: string, indices: number[]) => void;
  onDeleteCollection: (id: string) => void;
  onUseCollection: (indices: number[]) => void;
  onShareCollection: (name: string, indices: readonly number[]) => void;
  onClose: () => void;
  onSelectLandmark: (index: number) => void;
}) {
  return (
    <>
      <section className="rounded-2xl border border-white/10 p-4">
        <h3 className="m-0 text-[14px] font-semibold">Make a collection</h3>
        <p className="mb-2 mt-1 text-[11px] text-[#a9a69e]">
          Choose places for a themed list, then share it as a link.
        </p>
        <input
          value={collectionName}
          onChange={(event) => onChangeName(event.target.value)}
          maxLength={80}
          placeholder="e.g. Art Deco & civic landmarks"
          aria-label="Collection name"
          className="mb-2 w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-[12px]"
        />
        <input
          value={collectionSearch}
          onChange={(event) => onChangeSearch(event.target.value)}
          placeholder="Find places to add"
          aria-label="Search places for your collection"
          className="mb-2 w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-[11px]"
        />
        <div className="mb-3 max-h-44 overflow-y-auto rounded-lg border border-white/10 p-1">
          {collectionChoices
            .slice(0, collectionSearch ? 50 : 12)
            .map(({ landmark, index }) => {
              const selected = collectionSelectionSet.has(index);
              return (
                <button
                  key={index}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onToggleIndex(index)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-white/[0.06]"
                >
                  <span
                    className={`grid h-4 w-4 place-items-center rounded border ${selected ? 'border-[#e8b04a] bg-[#e8b04a] text-[#1a1405]' : 'border-white/25'}`}
                  >
                    {selected && <Check size={11} weight="bold" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[11px]">{landmark.k}</span>
                  <span className="text-[9px] text-[#a9a69e]">{landmark.tags[0]}</span>
                </button>
              );
            })}
        </div>
        <button
          type="button"
          disabled={!collectionName.trim() || collectionSelection.length === 0}
          onClick={() => {
            onSaveCollection(collectionName.trim(), collectionSelection);
            onChangeName('');
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#e8b04a] px-3 text-[11px] font-medium text-[#1a1405] disabled:opacity-40"
        >
          <Check size={14} /> Save {collectionSelection.length} place
          {collectionSelection.length === 1 ? '' : 's'}
        </button>
      </section>
      {collections.length === 0 ? (
        <p className="text-[12px] text-[#a9a69e]">Your saved collections will appear here.</p>
      ) : (
        collections.map((collection) => (
          <article
            key={collection.id}
            className="rounded-xl border border-white/10 bg-white/[0.025] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="m-0 truncate text-[13px] font-semibold">{collection.name}</h3>
                <p className="m-0 mt-1 text-[10px] text-[#a9a69e]">
                  {collection.indices.length} places · saved{' '}
                  {new Date(collection.createdAt).toLocaleDateString()}
                </p>
                <p className="mb-0 mt-1 line-clamp-2 text-[10px] text-[#a9a69e]">
                  {collection.indices
                    .map((index) => LANDMARKS[index]?.k)
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDeleteCollection(collection.id)}
                aria-label={`Delete ${collection.name}`}
                className="w-8 h-8 text-[#ff9aa5]"
              >
                <Trash size={14} />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onUseCollection(collection.indices)}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[10px]"
              >
                <Path size={13} />
                Use as plan
              </button>
              <button
                type="button"
                onClick={() => onShareCollection(collection.name, collection.indices)}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[10px]"
              >
                <ShareNetwork size={13} />
                Share link
              </button>
            </div>
          </article>
        ))
      )}
      <section className="rounded-xl border border-white/10 p-3">
        <h3 className="m-0 text-[12px] font-semibold">Visited places</h3>
        <p className="mb-2 mt-1 text-[10px] text-[#a9a69e]">
          {visited.size} of {LANDMARKS.length} landmarks explored
        </p>
        <div className="space-y-1">
          {[...visited]
            .sort((a, b) => (visitedAt[b] ?? 0) - (visitedAt[a] ?? 0))
            .slice(0, 8)
            .map((index) => (
              <button
                key={index}
                type="button"
                onClick={() => {
                  onClose();
                  onSelectLandmark(index);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-white/[0.05]"
              >
                <MapPin size={13} className="text-[#5cd6a9]" />
                <span className="flex-1">{LANDMARKS[index].k}</span>
                <span className="text-[9px] text-[#a9a69e]">
                  {visitedAt[index]
                    ? new Date(visitedAt[index]).toLocaleDateString()
                    : 'Date not recorded'}
                </span>
              </button>
            ))}
        </div>
      </section>
    </>
  );
}
