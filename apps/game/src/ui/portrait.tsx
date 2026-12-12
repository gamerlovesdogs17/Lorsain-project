import type { KernelWorld, SimState } from "@lorsain/sim";
import { partyColor } from "../presentation.js";

/** Low-detail illustrated bust — modular slots, not photoreal / not blank-face. */
export type PortraitSpec = {
  seed: string;
  skin: string;
  hairColor: string;
  hairStyle: "short" | "side" | "wave" | "bun" | "bald" | "long";
  facialHair: "none" | "stubble" | "mustache" | "beard";
  attire: "civilian" | "assembly" | "executive" | "judicial" | "campaign";
  accent: string;
  accessory: "none" | "glasses" | "lapel";
  ageBand: "young" | "mid" | "elder";
};

export type PortraitLock = Partial<Omit<PortraitSpec, "seed" | "accent">> & { accent?: string };

/** Explicit locks for important Terena figures (stable across runs). */
export const PORTRAIT_LOCKS: Record<string, PortraitLock> = {
  // Filled at runtime via role locks when IDs vary; seed-stable content IDs may be added here.
};

const SKINS = ["#f0d5b8", "#e2b896", "#c9956c", "#a56f45", "#7a4a2e", "#5c3420"];
const HAIRS = ["#1a1a1a", "#2c241c", "#4a3728", "#6b4423", "#8a7a5a", "#c4b49a", "#d8d0c4", "#3d2a1a"];

function hash32(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick<T>(seed: number, options: readonly T[]): T {
  return options[seed % options.length]!;
}

function ageBandFromBirth(birthDate: string | null | undefined, currentDate: string): PortraitSpec["ageBand"] {
  if (!birthDate) return "mid";
  const birth = Number(birthDate.slice(0, 4));
  const now = Number(currentDate.slice(0, 4));
  if (!Number.isFinite(birth) || !Number.isFinite(now)) return "mid";
  const age = now - birth;
  if (age < 40) return "young";
  if (age >= 62) return "elder";
  return "mid";
}

function attireFromOffice(kind: string | null | undefined): PortraitSpec["attire"] {
  if (!kind) return "civilian";
  if (kind === "president" || kind === "minister" || kind === "governor") return "executive";
  if (kind === "assembly_member" || kind === "speaker" || kind === "provincial_legislator")
    return "assembly";
  if (kind === "constitutional_court_justice") return "judicial";
  return "civilian";
}

function activeOfficeKind(world: KernelWorld, snap: SimState, politicianId: string): string | null {
  for (const term of Object.values(snap.officeTerms)) {
    if (term.holderId !== politicianId) continue;
    if (term.status !== "active" && term.status !== "suspended") continue;
    return world.offices[term.officeId]?.kind ?? null;
  }
  return null;
}

/** Resolve portrait for any politician — deterministic; locks win over rolls. */
export function resolvePortraitSpec(args: {
  politicianId: string;
  world: KernelWorld;
  snap: SimState;
  lock?: PortraitLock | null;
  campaignActive?: boolean;
}): PortraitSpec {
  const { politicianId, world, snap } = args;
  const h = hash32(politicianId);
  const profile = world.agentProfiles[politicianId];
  const partyId = snap.politicians[politicianId]?.partyId ?? null;
  const accent = partyColor(world, partyId) || "#5eb8d2";
  const officeKind = activeOfficeKind(world, snap, politicianId);
  const ageBand = ageBandFromBirth(profile?.birthDate ?? null, snap.currentDate);

  const hairStyle = pick(h >>> 3, ["short", "side", "wave", "bun", "long", "bald"] as const);
  const facialHair =
    ageBand === "young"
      ? pick(h >>> 7, ["none", "none", "stubble", "mustache"] as const)
      : pick(h >>> 7, ["none", "stubble", "mustache", "beard"] as const);

  const base: PortraitSpec = {
    seed: politicianId,
    skin: pick(h, SKINS),
    hairColor: pick(h >>> 5, HAIRS),
    hairStyle: ageBand === "elder" && hairStyle === "long" ? "side" : hairStyle,
    facialHair,
    attire: args.campaignActive ? "campaign" : attireFromOffice(officeKind),
    accent,
    accessory: pick(h >>> 11, ["none", "none", "none", "glasses", "lapel"] as const),
    ageBand,
  };

  const roleLock = rolePortraitLock(world, snap, politicianId);
  const explicit = args.lock ?? PORTRAIT_LOCKS[politicianId] ?? roleLock;
  if (!explicit) return base;
  return {
    ...base,
    ...explicit,
    accent: explicit.accent ?? base.accent,
    seed: politicianId,
  };
}

/** Lock key institutional roles so Speaker / President / party leaders stay recognizable. */
function rolePortraitLock(
  world: KernelWorld,
  snap: SimState,
  politicianId: string,
): PortraitLock | null {
  const president = Object.values(snap.officeTerms).find(
    (t) =>
      (t.status === "active" || t.status === "suspended") &&
      world.offices[t.officeId]?.kind === "president" &&
      t.holderId === politicianId,
  );
  if (president) {
    return {
      attire: "executive",
      accessory: "lapel",
      hairStyle: "side",
    };
  }
  const speaker = Object.values(snap.officeTerms).find(
    (t) =>
      (t.status === "active" || t.status === "suspended") &&
      world.offices[t.officeId]?.kind === "speaker" &&
      t.holderId === politicianId,
  );
  if (speaker) {
    return {
      attire: "assembly",
      accessory: "glasses",
      facialHair: "none",
    };
  }
  for (const partyId of Object.keys(world.partyDefinitions)) {
    const leaderId = snap.partyStates[partyId]?.leaderId;
    if (leaderId === politicianId) {
      return {
        attire: "assembly",
        accessory: "lapel",
      };
    }
  }
  if (politicianId === snap.playerPoliticianId) {
    return { accessory: "lapel" };
  }
  return null;
}

export function ProceduralPortrait(props: {
  spec: PortraitSpec;
  size?: number;
  className?: string;
  label?: string;
}) {
  const size = props.size ?? 96;
  const { spec } = props;
  const suit =
    spec.attire === "executive"
      ? "#1a2740"
      : spec.attire === "judicial"
        ? "#2a2438"
        : spec.attire === "campaign"
          ? "#243528"
          : spec.attire === "assembly"
            ? "#1e2f28"
            : "#2a3340";
  const shirt =
    spec.attire === "judicial" ? "#f2eee6" : spec.attire === "campaign" ? "#f5f0e6" : "#e8eef4";
  const wrinkle = spec.ageBand === "elder" ? 0.35 : spec.ageBand === "mid" ? 0.15 : 0;

  return (
    <svg
      className={`procedural-portrait${props.className ? ` ${props.className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 96 96"
      role="img"
      aria-label={props.label ?? "Portrait"}
    >
      <defs>
        <linearGradient id={`pg-${spec.seed}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3a4a5c" />
          <stop offset="100%" stopColor="#1a2433" />
        </linearGradient>
        <clipPath id={`pc-${spec.seed}`}>
          <rect x="0" y="0" width="96" height="96" rx="8" />
        </clipPath>
      </defs>
      <g clipPath={`url(#pc-${spec.seed})`}>
        <rect width="96" height="96" fill={`url(#pg-${spec.seed})`} />
        <rect x="0" y="70" width="96" height="26" fill={suit} />
        <path d="M28 70 L48 88 L68 70 Z" fill={shirt} />
        <path d="M28 70 L18 96 L36 96 Z" fill={suit} />
        <path d="M68 70 L78 96 L60 96 Z" fill={suit} />
        <path
          d="M40 78 L48 92 L56 78"
          fill="none"
          stroke={spec.accent}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* neck */}
        <ellipse cx="48" cy="62" rx="10" ry="8" fill={spec.skin} />
        {/* head */}
        <ellipse cx="48" cy="40" rx="22" ry="26" fill={spec.skin} />
        {wrinkle > 0 ? (
          <>
            <path
              d="M36 46 Q48 49 60 46"
              fill="none"
              stroke="rgba(0,0,0,0.12)"
              strokeWidth={1.2 * wrinkle * 4}
            />
            <path
              d="M34 52 Q48 55 62 52"
              fill="none"
              stroke="rgba(0,0,0,0.1)"
              strokeWidth={wrinkle * 3}
            />
          </>
        ) : null}
        {/* simple features */}
        <ellipse cx="40" cy="38" rx="2.4" ry="2.8" fill="#1a1a1a" opacity="0.75" />
        <ellipse cx="56" cy="38" rx="2.4" ry="2.8" fill="#1a1a1a" opacity="0.75" />
        <path
          d="M48 40 L46 46 L50 46 Z"
          fill="rgba(0,0,0,0.12)"
        />
        <path
          d="M42 52 Q48 55 54 52"
          fill="none"
          stroke="rgba(0,0,0,0.35)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <HairLayer spec={spec} />
        <FacialHairLayer spec={spec} />
        {spec.accessory === "glasses" ? (
          <g fill="none" stroke="#c9b27a" strokeWidth="1.6">
            <circle cx="40" cy="38" r="6" />
            <circle cx="56" cy="38" r="6" />
            <path d="M46 38 H50" />
          </g>
        ) : null}
        {spec.accessory === "lapel" ? (
          <circle cx="36" cy="82" r="2.4" fill={spec.accent} />
        ) : null}
        {/* party piping on collar */}
        <path
          d="M28 70 L48 88"
          fill="none"
          stroke={spec.accent}
          strokeWidth="1.2"
          opacity="0.7"
        />
        <path
          d="M68 70 L48 88"
          fill="none"
          stroke={spec.accent}
          strokeWidth="1.2"
          opacity="0.7"
        />
      </g>
    </svg>
  );
}

function HairLayer(props: { spec: PortraitSpec }) {
  const { spec } = props;
  if (spec.hairStyle === "bald") {
    return spec.ageBand === "elder" ? (
      <path d="M30 28 Q48 18 66 28" fill="none" stroke={spec.hairColor} strokeWidth="3" opacity="0.35" />
    ) : null;
  }
  if (spec.hairStyle === "bun") {
    return (
      <>
        <ellipse cx="48" cy="22" rx="20" ry="14" fill={spec.hairColor} />
        <circle cx="48" cy="12" r="8" fill={spec.hairColor} />
      </>
    );
  }
  if (spec.hairStyle === "long") {
    return (
      <>
        <ellipse cx="48" cy="24" rx="22" ry="16" fill={spec.hairColor} />
        <path d="M26 36 Q22 58 28 72" fill={spec.hairColor} />
        <path d="M70 36 Q74 58 68 72" fill={spec.hairColor} />
      </>
    );
  }
  if (spec.hairStyle === "wave") {
    return (
      <path
        d="M26 40 Q28 16 48 14 Q68 16 70 40 Q62 22 48 22 Q34 22 26 40 Z"
        fill={spec.hairColor}
      />
    );
  }
  if (spec.hairStyle === "side") {
    return (
      <path
        d="M28 38 Q30 18 52 14 Q68 16 70 34 Q60 20 48 20 Q36 22 28 38 Z"
        fill={spec.hairColor}
      />
    );
  }
  return (
    <path
      d="M27 36 Q30 16 48 14 Q66 16 69 36 Q60 22 48 22 Q36 22 27 36 Z"
      fill={spec.hairColor}
    />
  );
}

function FacialHairLayer(props: { spec: PortraitSpec }) {
  const { spec } = props;
  if (spec.facialHair === "none") return null;
  if (spec.facialHair === "stubble") {
    return <ellipse cx="48" cy="54" rx="12" ry="7" fill={spec.hairColor} opacity="0.28" />;
  }
  if (spec.facialHair === "mustache") {
    return (
      <path
        d="M38 48 Q48 52 58 48"
        fill="none"
        stroke={spec.hairColor}
        strokeWidth="3"
        strokeLinecap="round"
      />
    );
  }
  return (
    <>
      <path
        d="M38 48 Q48 52 58 48"
        fill="none"
        stroke={spec.hairColor}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <ellipse cx="48" cy="56" rx="11" ry="8" fill={spec.hairColor} opacity="0.85" />
    </>
  );
}

/** Convenience: resolve + render. */
export function PoliticianPortrait(props: {
  politicianId: string;
  world: KernelWorld;
  snap: SimState;
  size?: number;
  className?: string;
  label?: string;
  campaignActive?: boolean;
}) {
  const spec = resolvePortraitSpec({
    politicianId: props.politicianId,
    world: props.world,
    snap: props.snap,
    ...(props.campaignActive != null ? { campaignActive: props.campaignActive } : {}),
  });
  return (
    <ProceduralPortrait
      spec={spec}
      {...(props.size != null ? { size: props.size } : {})}
      {...(props.className ? { className: props.className } : {})}
      {...(props.label ? { label: props.label } : {})}
    />
  );
}
