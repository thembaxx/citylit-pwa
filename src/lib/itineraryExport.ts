import type { LandmarkNote, LandmarkVisitDetails } from '../types/citylit.ts';

export interface FieldTripStopInput {
  order: number;
  name: string;
  location: string;
  coordinates: readonly [number, number];
  biome: string;
  bestMonths: string;
  distanceFromPrevKm?: number;
  visitDetails?: LandmarkVisitDetails | null;
  notes?: readonly Pick<LandmarkNote, 'text' | 'category'>[];
}

/**
 * Formats an offline-ready printable Field Trip itinerary card in clean
 * Markdown with coordinates, viewing windows, leg distances, and saved notes.
 */
export function formatFieldTripMarkdown(
  title: string,
  stops: readonly FieldTripStopInput[],
  exportedAtIso: string
): string {
  const totalKm = stops.reduce((sum, s) => sum + (s.distanceFromPrevKm ?? 0), 0);
  const lines: string[] = [
    `# ${title}`,
    '',
    `> Exported ${exportedAtIso.slice(0, 10)} · ${stops.length} stop${stops.length === 1 ? '' : 's'} · ~${Math.round(totalKm)} km direct distance`,
    '',
  ];

  for (const stop of stops) {
    lines.push(`## ${String(stop.order).padStart(2, '0')}. ${stop.name}`);
    lines.push(`- **Region:** ${stop.location} (${stop.biome})`);
    lines.push(
      `- **Coordinates:** ${stop.coordinates[0].toFixed(4)}, ${stop.coordinates[1].toFixed(4)}`
    );
    lines.push(`- **Best viewing window:** ${stop.bestMonths}`);
    if (stop.distanceFromPrevKm && stop.distanceFromPrevKm > 0) {
      lines.push(`- **Direct leg from previous:** ${Math.round(stop.distanceFromPrevKm)} km`);
    }
    if (stop.visitDetails?.openingHours) {
      lines.push(`- **Hours:** ${stop.visitDetails.openingHours}`);
    }
    if (stop.visitDetails?.accessNotes) {
      lines.push(`- **Access note:** ${stop.visitDetails.accessNotes}`);
    }
    if (stop.notes && stop.notes.length > 0) {
      lines.push('- **Saved notes:**');
      for (const note of stop.notes) {
        lines.push(`  - [${note.category ?? 'memory'}] ${note.text}`);
      }
    }
    lines.push('');
  }

  lines.push(
    '---',
    '*Distances are straight-line estimates. Confirm access, tides, and weather locally before travel.*'
  );
  return lines.join('\n');
}
