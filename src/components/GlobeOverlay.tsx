import { ArrowLeft, CloudLightning, Compass, MapTrifold } from '@phosphor-icons/react';
import { LANDMARKS } from '../data/landmarks';
import { GlobeProvinceBar, GlobeTopBar } from './globe/GlobeHudBars';
import { RouteFlythroughDock, type RouteFlythroughTelemetry } from './globe/RouteFlythroughDock';
import type { MenuItem } from './ui/Menu';

interface GlobeOverlayProps {
  open: boolean;
  activeProvince: string;
  stormFrontsVisible?: boolean;
  flythroughRouteId?: string;
  flythroughState?: RouteFlythroughTelemetry;
  reducedMotion?: boolean;
  onSelectProvince: (province: string) => void;
  onSelectLandmark: (index: number) => void;
  onToggleStormFronts?: () => void;
  onSelectFlythroughRouteId?: (routeId: string) => void;
  onStartFlythrough?: (routeId: string) => void;
  onToggleFlythroughPlay?: () => void;
  onSeekFlythrough?: (progress01: number) => void;
  onStopFlythrough?: () => void;
  onResetView: () => void;
  onOpenPlaces: () => void;
  onBackToLandmarks: () => void;
  onClose: () => void;
}

export function GlobeOverlay({
  open,
  activeProvince,
  stormFrontsVisible = false,
  flythroughRouteId = 'cape-peninsula',
  flythroughState,
  reducedMotion = false,
  onSelectProvince,
  onSelectLandmark,
  onToggleStormFronts,
  onSelectFlythroughRouteId,
  onStartFlythrough,
  onToggleFlythroughPlay,
  onSeekFlythrough,
  onStopFlythrough,
  onResetView,
  onOpenPlaces,
  onBackToLandmarks,
  onClose,
}: GlobeOverlayProps) {
  if (!open) return null;

  const menuItems: MenuItem[] = [
    { icon: ArrowLeft, label: 'Back to landmarks', onSelect: onBackToLandmarks },
    { icon: MapTrifold, label: 'Open 3D Places diorama', onSelect: onOpenPlaces },
    ...(onToggleStormFronts
      ? [
          {
            icon: CloudLightning,
            label: stormFrontsVisible ? 'Hide 3D storm fronts' : 'Show 3D storm fronts',
            onSelect: onToggleStormFronts,
          },
        ]
      : []),
    { icon: Compass, label: 'Reset globe view', onSelect: onResetView },
  ];

  const showFlythrough = Boolean(
    flythroughState &&
    onSelectFlythroughRouteId &&
    onStartFlythrough &&
    onToggleFlythroughPlay &&
    onSeekFlythrough &&
    onStopFlythrough
  );

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      <GlobeTopBar
        stormFrontsVisible={stormFrontsVisible}
        reducedMotion={reducedMotion}
        menuItems={menuItems}
        onToggleStormFronts={onToggleStormFronts}
        onResetView={onResetView}
        onOpenPlaces={onOpenPlaces}
        onBackToLandmarks={onBackToLandmarks}
        onClose={onClose}
      />

      {showFlythrough && flythroughState && (
        <RouteFlythroughDock
          selectedRouteId={flythroughRouteId}
          flythroughState={flythroughState}
          reducedMotion={reducedMotion}
          onSelectRouteId={onSelectFlythroughRouteId!}
          onStartFlythrough={onStartFlythrough!}
          onTogglePlay={onToggleFlythroughPlay!}
          onSeek={onSeekFlythrough!}
          onStop={onStopFlythrough!}
        />
      )}

      <GlobeProvinceBar
        activeProvince={activeProvince}
        reducedMotion={reducedMotion}
        onSelectProvince={onSelectProvince}
      />

      {/* The canvas pins aren't reachable by keyboard or screen readers, so
          expose the same destinations as a visually hidden landmark list. */}
      <ul className="sr-only" aria-label="Landmarks on the globe">
        {LANDMARKS.map((lm, i) => (
          <li key={lm.k}>
            <button type="button" onClick={() => onSelectLandmark(i)}>
              Visit {lm.k} — {lm.c}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
