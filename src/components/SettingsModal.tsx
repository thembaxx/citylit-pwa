import { X } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { PRESS_SCALE } from '../lib/motion';
import { resolveTheme } from '../lib/theme';
import { detectNativeHost } from '../three/cinematic/nativeHost';
import type { PruneAssetCacheResult } from '../services/assetCacheService';
import type { RestoreBackupResult } from '../services/appStorage';
import type {
  CitylitSettings,
  FpsCapSetting,
  QualitySetting,
  RendererSetting,
  ResolvedTheme,
  ThemeSetting,
} from '../types/citylit';
import { AtmosphereSection } from './settings/AtmosphereSection';
import { BackupRestoreSection } from './settings/BackupRestoreSection';
import { OfflineCacheSection } from './settings/OfflineCacheSection';
import { AudioPreferencesSection, SceneLayersSection } from './settings/SettingsSections';
import { AdaptiveDialog } from './ui/AdaptiveDialog';
import { LiquidToggle } from './ui/LiquidToggle';
import { PillNavigation } from './ui/PillNavigation';

interface SettingsModalProps {
  open: boolean;
  settings: CitylitSettings;
  effectiveTheme?: ResolvedTheme;
  reducedMotion?: boolean;
  tourActive?: boolean;
  onToggleTour?: () => void;
  onUpdate: (next: Partial<CitylitSettings>) => void;
  onRequestTilt: () => Promise<boolean>;
  onCachePruned?: (result: PruneAssetCacheResult) => void;
  onBackupRestored?: (result: RestoreBackupResult) => void;
  onClose: () => void;
}

const QUALITY_OPTIONS = [
  { value: 'auto' as const, label: 'Auto' },
  { value: 'high' as const, label: 'High' },
  { value: 'balanced' as const, label: 'Medium' },
  { value: 'low' as const, label: 'Low' },
];

const FPS_OPTIONS = [
  { value: 'auto' as const, label: 'Auto' },
  { value: '60' as const, label: '60' },
  { value: '30' as const, label: '30' },
];

const RENDERER_OPTIONS = [
  { value: 'auto' as const, label: 'Auto' },
  { value: 'webgpu' as const, label: 'WebGPU' },
  { value: 'webgl' as const, label: 'WebGL' },
];

const THEME_OPTIONS = [
  { value: 'auto' as const, label: 'Auto' },
  { value: 'daylight' as const, label: 'Daylight' },
  { value: 'dark' as const, label: 'Dark' },
  { value: 'studio' as const, label: 'Studio' },
];

export function SettingsModal({
  open,
  settings,
  effectiveTheme,
  reducedMotion = false,
  tourActive = false,
  onToggleTour,
  onUpdate,
  onRequestTilt,
  onCachePruned,
  onBackupRestored,
  onClose,
}: SettingsModalProps) {
  const nativeHost = detectNativeHost();
  const resolvedTheme = effectiveTheme ?? resolveTheme(settings.theme);

  return (
    <AdaptiveDialog
      open={open}
      onClose={onClose}
      label="Settings"
      title="Settings"
      reducedMotion={reducedMotion}
      bottomHeightClass="h-[88%]"
      sheetClassName="px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] overflow-y-auto"
    >
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-serif-display italic text-[24px] text-[#f3efe6] m-0">Settings</h2>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={onClose}
          aria-label="Close settings"
          className="w-9 h-9 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
        >
          <X size={17} />
        </m.button>
      </div>

      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Scene backdrop</span>
            {settings.theme === 'auto' && (
              <p className="mt-0.5 m-0 text-[11.5px] text-[#a9a69e]/80">
                Follows local time ·{' '}
                {resolvedTheme === 'daylight' ? 'Daylight (06:00–19:00)' : 'Dark (19:00–06:00)'}
              </p>
            )}
          </div>
          <PillNavigation<ThemeSetting>
            layoutId="settings-theme"
            reducedMotion={reducedMotion}
            value={settings.theme ?? 'daylight'}
            onChange={(theme) => onUpdate({ theme })}
            options={THEME_OPTIONS}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Graphics quality</span>
          <PillNavigation<QualitySetting>
            layoutId="settings-quality"
            reducedMotion={reducedMotion}
            value={settings.quality}
            onChange={(quality) => onUpdate({ quality })}
            options={QUALITY_OPTIONS}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Frame rate</span>
            <p className="mt-0.5 m-0 text-[11.5px] text-[#a9a69e]/80">
              Cap continuous rendering · Auto adapts when idle
            </p>
          </div>
          <PillNavigation<FpsCapSetting>
            layoutId="settings-fps"
            reducedMotion={reducedMotion}
            value={settings.fpsCap ?? 'auto'}
            onChange={(fpsCap) => onUpdate({ fpsCap })}
            options={FPS_OPTIONS}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Renderer</span>
            <p className="mt-0.5 m-0 text-[11.5px] text-[#a9a69e]/80">
              Switching restarts the 3D scene
            </p>
          </div>
          <PillNavigation<RendererSetting>
            layoutId="settings-renderer"
            reducedMotion={reducedMotion}
            value={settings.renderer ?? 'auto'}
            onChange={(renderer) => {
              if (renderer === (settings.renderer ?? 'auto')) return;
              onUpdate({ renderer });
              window.setTimeout(() => window.location.reload(), 200);
            }}
            options={RENDERER_OPTIONS}
            compact
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Auto tour</span>
            <p className="mt-0.5 m-0 text-[11.5px] text-[#a9a69e]/80">
              Follow the active route, or roam all places · 18 sec per stop · Space
            </p>
          </div>
          <LiquidToggle
            label="Auto tour"
            value={!!tourActive}
            onChange={() => onToggleTour?.()}
            reducedMotion={reducedMotion}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <span className="text-[14px] whitespace-nowrap text-[#f3efe6]">Cinematic lighting</span>
            <p className="mt-0.5 text-[11.5px] text-[#a9a69e]/80 m-0">
              {nativeHost
                ? `Path-traced by the ${nativeHost.name} host`
                : 'Richer WebGL lighting and shadows'}
            </p>
          </div>
          <LiquidToggle
            label="Cinematic lighting"
            value={settings.cinematic ?? false}
            onChange={(cinematic) => {
              onUpdate({ cinematic });
              nativeHost?.setCinematic?.(cinematic);
            }}
            reducedMotion={reducedMotion}
          />
        </div>

        <SceneLayersSection settings={settings} onUpdate={onUpdate} reducedMotion={reducedMotion} />
        <AtmosphereSection
          mixer={settings.mixer}
          ambientWildlife={settings.ambientWildlife ?? true}
          ambientCoastalWind={settings.ambientCoastalWind ?? true}
          onUpdate={onUpdate}
          reducedMotion={reducedMotion}
        />
        <AudioPreferencesSection
          settings={settings}
          onUpdate={onUpdate}
          onRequestTilt={onRequestTilt}
          reducedMotion={reducedMotion}
        />
        <OfflineCacheSection
          open={open}
          activeTheme={settings.theme}
          reducedMotion={reducedMotion}
          onPruned={onCachePruned}
        />
        <BackupRestoreSection reducedMotion={reducedMotion} onBackupRestored={onBackupRestored} />
      </div>
    </AdaptiveDialog>
  );
}
