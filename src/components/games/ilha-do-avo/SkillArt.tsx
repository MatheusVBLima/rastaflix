import type { PassiveId, WeaponId } from "@/lib/games/ilha-do-avo/types";

// Figurinhas do arsenal, com a mesma silhueta nas cartas, na pausa e no HUD.
const illustrations = {
  pedra: <>
    <path fill="#ff823e" d="M75 48 95 6 51 21 57 10 26 30 30 44 63 74 83 49Z" />
    <path fill="#ffdc60" stroke="none" d="m48 30 33-13-21 35z" />
    <path fill="#9194b7" d="M9 59 23 34 49 27 69 40 74 66 57 83 28 85 9 74Z" />
    <path fill="#cdd6eb" d="m23 34 26-7 20 13-30 11-30 8z" />
    <path fill="#69668c" d="m39 51 30-11 5 26-17 17-29 2 15-15z" />
    <path stroke="white" d="m26 40 16-5" />
  </>,
  surto: <>
    <path fill="#fa5538" d="m45 8 11 25 26-17-11 26 21 8-25 9 14 24-24-14-14 23-6-25-29 7 17-22L5 37l27 2z" />
    <path fill="#ffce32" d="m47 29 5 16 16-6-9 13 9 11-15-3-9 13-3-15-14-3 12-7z" />
    <circle cx="48" cy="51" r="6" fill="white" stroke="none" />
  </>,
  engrossar_voz: <>
    <g transform="rotate(28 48 48)">
      <path fill="#8849cb" d="M38 44h21l-4 41H42Z" />
      <circle fill="#c0a3fc" cx="48" cy="32" r="23" />
      <path d="M28 25h40M28 37h40M40 15v31M54 14v32" stroke="#694c9f" strokeWidth="3" />
      <path d="M27 45h42v10H27z" fill="#fff2c6" />
      <path d="M48 65v4" />
    </g>
    <path fill="none" stroke="#fff2c6" d="m12 27 6 3m0-19 9 9M8 44h9" />
  </>,
  professor_maconha: <>
    <path fill="#57cd71" d="M41 75C11 82 0 55 17 43 5 26 25 12 41 22c13-23 44-7 37 16 19 7 14 36-8 34-2 18-25 19-29 3Z" />
    <path d="M23 49c-3-12 9-18 18-12m29 21c-14 12-30-10-12-13" stroke="#daff90" fill="none" strokeWidth="8" />
    <path fill="#fff8dc" d="M16 51h28l-3 14H24zm34 0h28l-5 14H53z" />
  </>,
  chuva_tempero: <>
    <g transform="rotate(-26 48 48)">
      <path fill="#f55439" d="M25 24h46v61H25Z" />
      <path fill="#ffde78" d="M23 37h50v34H23Z" />
      <path fill="#bccbe8" d="M22 11h52v15H22Z" />
      <path d="M33 13v7m14-7v7m14-7v7" />
      <path fill="#ee5236" d="m48 41 4 8 9 1-6 7 1 8-8-4-8 4 1-8-6-7 9-1z" strokeWidth="3" />
    </g>
  </>,
  esculacho: <>
    <path fill="#ff545a" d="M12 17h72v52H55L29 86l4-17H12z" />
    <path fill="#fff6d4" d="M41 26h15l-3 23h-9z" strokeWidth="3" />
    <circle cx="48" cy="58" r="5" fill="#fff6d4" strokeWidth="3" />
  </>,
  velocidade_rasta: <>
    <path fill="#ffe477" d="m10 28 25 7-5 16L7 49l12-8z" />
    <path fill="#453a57" d="M15 69 31 23l23-6 6 20 27 18 1 17H16Z" />
    <path fill="#e95144" d="m34 38 31 18-26 1-15-8z" />
    <path fill="#ffefcb" d="m12 59 42 5 34-4 2 14H12Z" />
    <path stroke="#fff" d="m49 39 9-5m-2 11 9-6m-2 11 9-5" />
  </>,
  estoque_redbull: <>
    <g transform="rotate(18 48 48)">
      <rect fill="#2c64e1" x="27" y="12" width="42" height="73" rx="8" />
      <path fill="#c8d9f6" d="M25 10h46v9H25zm0 68h46v9H25zM29 24h15v29H29zm23 24h15v29H52z" strokeWidth="3" />
      <path fill="#ffdf58" d="m50 26-18 28h12l-3 17 21-30H50z" strokeWidth="3" />
    </g>
  </>,
  ima_xp: <>
    <g transform="rotate(30 48 48)">
      <path fill="#fb5956" d="M14 17h22v37a12 12 0 0 0 24 0V17h22v37a34 34 0 0 1-68 0Z" />
      <path fill="#bfecf8" d="M14 15h22v19H14zm46 0h22v19H60z" />
    </g>
    <path stroke="#ffea78" d="m50 6 2 9M84 6l-8 10m6 33 8-3" />
  </>,
  hype_live: <>
    <path fill="#f64372" d="M48 84 12 48C-6 22 29 0 48 27 67 0 102 22 84 48Z" />
    <path fill="#ffeb70" d="M54 25 30 54h15l-2 15 23-29H51z" strokeWidth="3" />
  </>,
};

export function SkillArt({ id, className }: { id: WeaponId | PassiveId; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 96 96" className={className} stroke="#21192e" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round">
      {illustrations[id]}
    </svg>
  );
}
