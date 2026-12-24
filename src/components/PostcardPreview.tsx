import { m } from 'motion/react';
import { SPRING } from '../lib/motion';

interface PostcardPreviewProps {
  dataUrl: string;
  landmarkName: string;
  vintageFrame: boolean;
  showRuleOfThirds?: boolean;
  reducedMotion: boolean;
}

export function PostcardPreview({
  dataUrl,
  landmarkName,
  vintageFrame,
  showRuleOfThirds = false,
  reducedMotion,
}: PostcardPreviewProps) {
  return (
    <m.div
      initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={SPRING.morph}
      className={`mt-3 overflow-hidden transition-all duration-300 ${
        vintageFrame
          ? 'rounded-sm p-2.5 pb-3 bg-[#efe8d8] border border-[#c7b999] shadow-[0_14px_34px_rgba(0,0,0,0.45)]'
          : 'rounded-2xl border border-white/10 bg-[#0e0f13]'
      }`}
    >
      {dataUrl && (
        <div
          className={`relative overflow-hidden ${vintageFrame ? 'border border-[#b9aa8b]/60' : ''}`}
        >
          <img src={dataUrl} alt={`${landmarkName} 3D postcard`} className="w-full h-auto block" />
          {showRuleOfThirds && (
            <div
              aria-hidden="true"
              data-rule-of-thirds=""
              className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
            >
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="border border-[#e8b04a]/35" />
              ))}
            </div>
          )}
          {vintageFrame && (
            <div className="pointer-events-none absolute top-2 right-2 px-1.5 py-0.5 rounded-[2px] border border-dashed border-[#5c4830]/60 bg-[#f6f1e5]/85 text-[8.5px] font-mono uppercase tracking-[0.14em] text-[#5c4830]">
              ZA · AIR
            </div>
          )}
        </div>
      )}
      {vintageFrame && (
        <div className="mt-2 flex items-center justify-between text-[10px] font-serif-display italic text-[#4a3e2d]">
          <span>Greetings from {landmarkName}</span>
          <span className="font-mono not-italic text-[9px] tracking-[0.12em] uppercase text-[#7b6a52]">
            South Africa
          </span>
        </div>
      )}
    </m.div>
  );
}
