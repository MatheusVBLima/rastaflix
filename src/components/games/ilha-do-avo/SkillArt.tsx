import type { PassiveId, WeaponId } from "@/lib/games/ilha-do-avo/types";

// Figurinhas do arsenal, com a mesma silhueta nas cartas, na pausa e no HUD.
const illustrations = {
  cadeira: <g transform="rotate(-15 48 48)">
    <path fill="#dc793d" d="M19 11h50v46H19zm3 48h10v25H22zm43 0h10v25H65z"/>
    <path fill="#ffbe69" d="M15 48h65v16H15zm14-26h30v14H29z"/>
  </g>,
  bilu: <>
    <path fill="#63edbd" d="M13 39C13-3 83-3 83 39c0 17-24 48-35 48S13 56 13 39Z"/>
    <path fill="#171c43" d="M23 34q16 2 18 20-17 0-18-20Zm50 0Q57 36 55 54q17 0 18-20Z"/>
    <path d="M43 68h10"/>
  </>,
  raid: <>
    <path fill="#ed60ae" d="M9 15h78v52H52L29 85V67H9z"/>
    <path fill="#fff2cb" d="m47 21 7 12 15 2-11 11 2 13-13-6-12 6 2-13-10-11 14-2z"/>
  </>,
  muro: <>
    <path fill="#8794ff" d="M7 18h82v60H7z"/>
    <path fill="#b9cfff" d="M7 38h82v20H7z"/>
    <path d="M32 18v20m32-20v20M48 38v20M32 58v20m32-20v20"/>
  </>,
  capacete: <>
    <path fill="#ffa61b" d="M15 62v-9a33 33 0 0 1 66 0v9z"/>
    <path fill="#ffe576" d="M40 45V15h16v30M8 59h80v14H8Z"/>
    <path stroke="#fff" d="m27 44 4-8"/>
  </>,
  conhecimento: <>
    <path fill="#4cb8ae" d="M8 23h80v56H8z"/>
    <path fill="#fff2cb" d="M12 15q23-3 36 9 12-12 36-9v53q-23-3-36 6-13-9-36-6z"/>
    <path d="M48 24v49M23 33l13 3M23 46l13 3m22-13 14-3M58 49l14-3"/>
  </>,
  plateia: <>
    {[23,73,48].map((x) => <g key={x} fill={x === 48 ? "#ffdf82" : "#f472b6"} transform={x === 48 ? "translate(0 9)" : undefined}>
      <rect x={x-16} y="46" width="32" height="28" rx="10"/>
      <circle cx={x} cy="32" r="15"/>
    </g>)}
  </>,
  corte: <>
    <path fill="#9580ec" d="M11 37h74v44H11z"/>
    <path fill="#fcf6ff" d="m9 22 72-13 3 17-72 13zm29 22 24 14-24 15Z"/>
    <path d="m24 20 11 13m10-17 11 13M65 13l10 13"/>
  </>,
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
      <path fill="#c8d9f6" d="M25 10h46v9H25zm0 68h46v9H25z" strokeWidth="3" />
      <path fill="#ec2540" d="M29 28h38v20H29z" stroke="none" />
      <text x="48" y="44" textAnchor="middle" fontSize="16" fontWeight="900" fontStyle="italic" fill="#fff8e8" stroke="none">RED</text>
      <text x="48" y="64" textAnchor="middle" fontSize="16" fontWeight="900" fontStyle="italic" fill="#ffdf58" stroke="none">BOY</text>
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
  brasao: <>
    <path fill="#f5c542" d="M18 16h60v30c0 22-14 34-30 42-16-8-30-20-30-42Z" />
    <path fill="#1e3a5f" d="M27 25h42v21c0 15-9 24-21 31-12-7-21-16-21-31Z" />
    <path fill="#fde047" d="m48 31 4 10 11 1-8 7 2 11-9-5-9 5 2-11-8-7 11-1Z" strokeWidth="3" />
    <path fill="#f5c542" d="m32 16 6-9 10 6 10-6 6 9Z" />
  </>,
  bot_live: <>
    <path d="M48 11v12" />
    <circle cx="48" cy="10" r="5" fill="#22d3ee" />
    <rect fill="#1e293b" x="18" y="23" width="60" height="44" rx="14" />
    <rect fill="#0ea5e9" x="26" y="33" width="44" height="20" rx="8" />
    <circle cx="38" cy="43" r="4.5" fill="#fef08a" stroke="none" />
    <circle cx="58" cy="43" r="4.5" fill="#fef08a" stroke="none" />
    <path fill="#38bdf8" d="M10 38h8v14h-8zm68 0h8v14h-8z" />
    <path fill="#34d399" d="m38 67-6 15 16-9 16 9-6-15Z" />
  </>,
  pano: <>
    <path fill="#f59e0b" d="M14 26c16-10 34 8 52-4l16 32c-18 14-36-4-54 8Z" />
    <path fill="#fde68a" d="M22 33c12-6 26 6 42-2l9 18c-14 8-28-4-42 3Z" strokeWidth="3" />
    <path fill="none" stroke="#fff7ed" d="M29 44c9-2 17 4 27 1" strokeWidth="3.5" />
    <path stroke="#fde047" d="m14 70 12-6m48-44 10-6" />
  </>,
  teclado: <>
    <rect fill="#1e293b" x="8" y="24" width="80" height="48" rx="10" />
    <rect fill="#38bdf8" x="16" y="32" width="12" height="10" rx="2" strokeWidth="3" />
    <rect fill="#facc15" x="32" y="32" width="12" height="10" rx="2" strokeWidth="3" />
    <rect fill="#34d399" x="48" y="32" width="12" height="10" rx="2" strokeWidth="3" />
    <rect fill="#f472b6" x="64" y="32" width="16" height="10" rx="2" strokeWidth="3" />
    <rect fill="#e2e8f0" x="16" y="46" width="15" height="10" rx="2" strokeWidth="3" />
    <rect fill="#e2e8f0" x="35" y="46" width="15" height="10" rx="2" strokeWidth="3" />
    <rect fill="#e2e8f0" x="54" y="46" width="26" height="10" rx="2" strokeWidth="3" />
    <rect fill="#38bdf8" x="26" y="59" width="44" height="7" rx="2" strokeWidth="2.5" />
  </>,
};

export function SkillArt({ id, className }: { id: WeaponId | PassiveId; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 96 96" className={className} stroke="#21192e" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round">
      {illustrations[id]}
    </svg>
  );
}
