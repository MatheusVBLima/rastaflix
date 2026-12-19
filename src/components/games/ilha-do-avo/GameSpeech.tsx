import { Bangers } from "next/font/google";
import type { HudSnapshot } from "@/lib/games/ilha-do-avo/types";
import styles from "./GameSpeech.module.css";

const comic = Bangers({ weight: "400", subsets: ["latin"], display: "swap" });

type Props = {
  speech: NonNullable<HudSnapshot["speech"]>;
  width: number;
  height: number;
  busyTop: boolean;
  reduced: boolean;
};

export function GameSpeech({ speech, width, height, busyTop, reduced }: Props) {
  const { speaker, line, kind, anchor } = speech;
  const hero = speaker === "Ovelhera";
  const small = width < 600;
  const short = height < 500;
  const maxWidth = Math.min(width - 24, kind === "dialogue" ? 350 : 290, short ? width * 0.52 : width * 0.8);
  const gap = Math.max(36, Math.min(78, height * 0.09));
  const topLimit = small ? (hero ? 166 : 206) : short ? 112 : 134;
  const textHeight = kind === "dialogue" ? (line.length > 65 ? 128 : 74) : 68;
  const below = busyTop && height / 2 - gap - textHeight < topLimit;
  // Quando o chefe sai do enquadramento, a fala vira uma legenda identificada.
  // Evita colar o rabicho no herói ou cobrir a barra de vida.
  const x = (anchor?.x ?? 50) * width / 100;
  const y = (anchor?.y ?? 50) * height / 100;
  const clampedX = Math.min(width - maxWidth / 2 - 10, Math.max(maxWidth / 2 + 10, x));
  const nearHero = Math.abs(clampedX - width / 2) < maxWidth / 2 + 35 && y >= height / 2 - gap && y < height / 2 + textHeight + gap;
  const feet = (anchor?.feetY ?? 50) * height / 100;
  const visible = anchor && x > 10 && x < width - 10 && feet > topLimit && y < height - 28;
  const aboveBoss = visible && y > topLimit + textHeight && !nearHero;
  const belowBoss = visible && !aboveBoss && feet + 22 + textHeight < height - (small ? 130 : 16)
    && (feet >= height / 2 + gap / 2 || feet + textHeight + 22 < height / 2 - gap);
  const track = aboveBoss || belowBoss;
  const center = track ? clampedX : width / 2;
  const under = belowBoss || (!track && (!hero || below));
  const top = aboveBoss ? y - 12 : belowBoss ? feet + 22 : height / 2 + (under ? gap : -gap);

  return (
    <div role="status" aria-live="polite" aria-atomic="true" data-reduced={reduced}
      className={styles.anchor}
      style={{ left: center, top, maxWidth, transform: under ? "translateX(-50%)" : "translate(-50%, -100%)" }}>
      <div key={speaker + line} className={styles.balloon} data-kind={kind} data-side={hero ? "hero" : "boss"}
        data-reduced={reduced} data-short={short || small} data-below-boss={Boolean(belowBoss)}>
        {hero ? <span className="sr-only">{speaker} </span> : <strong className={styles.tag}>{speaker}</strong>}
        <span className={comic.className}>{line}</span>
        {(hero || track) && (
          <svg aria-hidden="true" className={styles.tail} viewBox="0 0 32 22"
            style={{ left: track ? `clamp(13%, calc(50% + ${x - center}px), 87%)` : "44%", ...(under ? { bottom: "calc(100% - 2px)", transform: "scaleY(-1)" } : { top: "calc(100% - 2px)" }) }}>
            <path d="M3 0 Q7 12 1 20 Q18 16 29 0" fill="var(--paper)" stroke="#171120" strokeWidth="3" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    </div>
  );
}
