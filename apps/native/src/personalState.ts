export interface NativePersonalState {
  saved: ReadonlySet<string>;
  visited: ReadonlySet<string>;
  notes: Readonly<Record<string, string>>;
}

interface SerializedNativePersonalState {
  saved?: unknown;
  visited?: unknown;
  notes?: unknown;
}

function stringSet(value: unknown): Set<string> {
  if (!Array.isArray(value)) return new Set();
  return new Set(value.filter((item): item is string => typeof item === 'string'));
}

export function parseNativePersonalState(value: string | undefined): NativePersonalState {
  if (!value) return { saved: new Set(), visited: new Set(), notes: {} };

  try {
    const parsed: SerializedNativePersonalState = JSON.parse(value);
    const notes =
      parsed.notes && typeof parsed.notes === 'object' && !Array.isArray(parsed.notes)
        ? Object.fromEntries(
            Object.entries(parsed.notes).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string'
            )
          )
        : {};
    return {
      saved: stringSet(parsed.saved),
      visited: stringSet(parsed.visited),
      notes,
    };
  } catch {
    return { saved: new Set(), visited: new Set(), notes: {} };
  }
}

export function serializeNativePersonalState(state: NativePersonalState): string {
  return JSON.stringify({
    saved: [...state.saved],
    visited: [...state.visited],
    notes: state.notes,
  });
}
