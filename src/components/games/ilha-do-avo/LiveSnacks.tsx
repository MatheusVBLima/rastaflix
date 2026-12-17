import { formatSnacks, snackAmounts } from "@/lib/games/ilha-do-avo/collection";

function SnackIcon({ burger, large }: { burger: boolean; large: boolean }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={large ? "size-9" : "size-5"}
      stroke="#301828" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden
    >
      {burger ? (
        <>
          <path fill="#ec8936" d="M5 34h38v3q0 7-7 7H12q-7 0-7-7Z" />
          <rect fill="#854029" x="4" y="27" width="40" height="9" rx="4.5" />
          <path fill="#ffcf39" d="M4 26h40l-4 5H24l-6 5-8-5H4Z" />
          <rect fill="#9d4122" x="4" y="19" width="40" height="9" rx="4" />
          <path fill="#70d547" d="M5 14h38l3 6-6 3-6-2-7 3-7-3-7 3-5-3-6 1Z" />
          <path fill="#ffb335" d="M4 17Q5 3 24 3t20 14Z" />
          <path stroke="#fff6c9" d="m11 12 2-2m6-2 2 1m6-1 2-1m5 4 2 2m-12 0 2-1" />
        </>
      ) : (
        <>
          <rect fill="#fff9e9" x="5" y="17" width="38" height="22" rx="9" />
          <path fill="#ff6644" d="M2 26Q3 9 16 9h16q13 0 14 17l-7-2q-14 5-28 0Z" />
          <path stroke="#ffd4a9" strokeWidth="3" d="m8 21 7-10m1 11 6-11m7 10 5-9m3 9 3-5" />
          <path fill="#173c43" d="M20 9h9l1 30H19Z" />
          <path stroke="#dfcab7" d="m10 30 1 2m4 0-1 2m21-3 1-1m2 4 1-2" />
        </>
      )}
    </svg>
  );
}

export function SnackIllustration() {
  return (
    <span className="inline-flex gap-1">
      <SnackIcon burger={false} large />
      <SnackIcon burger large />
    </span>
  );
}

export function LiveSnacks({ amount, large = false }: { amount: number; large?: boolean }) {
  const { brutus, sushi } = snackAmounts(amount);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
      <span className="sr-only">{formatSnacks(amount)}</span>
      {(large || brutus > 0) && (
        <span aria-hidden className="inline-flex items-center gap-1 whitespace-nowrap">
          <SnackIcon burger large={large} /> {brutus.toLocaleString("pt-BR")} Brutus
        </span>
      )}
      {(large || sushi > 0 || !brutus) && (
        <span aria-hidden className="inline-flex items-center gap-1 whitespace-nowrap">
          <SnackIcon burger={false} large={large} /> {sushi} {sushi === 1 ? "Sushi" : "Sushis"}
        </span>
      )}
    </span>
  );
}
