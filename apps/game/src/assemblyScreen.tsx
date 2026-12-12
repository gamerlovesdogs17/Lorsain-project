import { useEffect, useState } from "react";
import type { ContentBundle } from "@lorsain/content-loader";
import {
  activeCoalition,
  billPolicyFit,
  collectPlayerActionableDecisions,
  CONSTITUTIONAL_RULE_IDS,
  createRngService,
  currentAssemblyMemberIds,
  currentProvisionOption,
  currentLawSource,
  defaultProvisionOptionId,
  estimatedProvisionEffects,
  explainLegislativeVote,
  partyStance,
  factionStance,
  LEGISLATIVE_PROVISIONS,
  legislativeProvision,
  partyLegalStatus,
  policyItemForProvision,
  provisionHistory,
  restoreOptionForRepealedAct,
  whipEstimate,
  WHIP_STRENGTHS,
  WHIP_PERSUADE_APPROACHES,
  canShowExactInternals,
  formatWhipLean,
  formatWhipVoteOutlook,
  playerEffectiveInformationAccess,
  explainVoteQualitative,
  assemblyVotesRequired,
  formatConstitutionalAssemblyThreshold,
  amendmentArticleSummary,
  amendmentTouchesCore,
  provincesRequiredForRatification,
  amendmentRatificationStepsRemaining,
  type BillState,
  type ConstitutionalAmendment,
  type WhipStrength,
  type WhipPersuadeApproach,
  type CommandResult,
  type KernelWorld,
  type NationalEconomyIndices,
  type PolicyItem,
  type SimState,
  type Simulation,
} from "@lorsain/sim";
import { isMp, isSpeaker } from "./format.js";
import { useSettings } from "./settingsContext.js";
import { ConstitutionBrowser } from "./constitutionBrowser.js";
import { EntityLink } from "./ui/entityLink.js";
import { PoliticianPortrait } from "./ui/portrait.js";
import { WhyPanel } from "./ui/whyPanel.js";
import {
  billStatusLabel,
  committeeDisplayName,
  issueDisplayName,
  partyColor,
  partyDisplayName,
  partyLegalStatusLabel,
  policyItemDisplay,
  politicianDisplayName,
  stanceLabel,
  type PresentationCatalog,
} from "./presentation.js";
import {
  BillProgressTrack,
  BriefStrip,
  CommandHeader,
  DataTable,
  EmptyState,
  EntityRow,
  PolicyChoiceGroup,
  SectionDivider,
  StatusBadge,
  TabBar,
  WorkLayout,
  type PolicyChoiceOption,
} from "./ui/kit.js";
import { PoliticianProfile } from "./ui/politician.js";

type AssemblyTab = "overview" | "legislation" | "committees" | "delegation";
type ConstitutionalDetailTab = "overview" | "support" | "procedure" | "history";
type LegislationSubTab = "bills" | "introduce" | "votes" | "statutes";
type BillDetailTab = "overview" | "provisions" | "amendments" | "support" | "procedure" | "history";
type LawbookBrowseMode = "provisions" | "acts";
type MpBillLean = "likely_yes" | "likely_no" | "uncertain";

const POLICY_AREAS = [...new Set(LEGISLATIVE_PROVISIONS.map((row) => row.category))].sort();

const EFFECT_LABELS: Record<keyof NationalEconomyIndices, string> = {
  outputIndex: "Output",
  employmentIndex: "Jobs",
  priceIndex: "Prices",
  realWageIndex: "Wages",
  housingIndex: "Housing",
  confidenceIndex: "Confidence",
  fiscalPressure: "Pressure",
};

const ORIGINAL_CONSTITUTIONAL_VALUES: Record<(typeof CONSTITUTIONAL_RULE_IDS)[number], number> = {
  assembly_term_years: 4,
  presidential_term_limit: 2,
  court_term_years: 12,
  veto_override_fraction: 2 / 3,
};

function AssemblyHemicycle(props: {
  world: KernelWorld;
  snap: SimState;
  catalog: PresentationCatalog;
  memberIds: string[];
  selectedId: string | null;
  leadershipIds?: Set<string>;
  voteByMember?: Record<string, "yes" | "no" | "abstain" | "absent"> | null;
  onSelect: (id: string) => void;
  onHover?: (id: string | null) => void;
}) {
  const grouped = props.memberIds.slice().sort((a, b) => {
    const ap = props.snap.politicians[a]?.partyId ?? "";
    const bp = props.snap.politicians[b]?.partyId ?? "";
    return ap.localeCompare(bp) || a.localeCompare(b);
  });
  // Tighter packing: smaller ring step and denser seats for a chamber-like semicircle.
  const ringCounts = [24, 28, 32, 36, 40, 44, 48, 52, 56, 60] as const;
  let offset = 0;
  return (
    <svg
      className="assembly-hemicycle assembly-hemicycle-tight"
      viewBox="0 0 340 188"
      role="img"
      aria-label="420-seat National Assembly chamber"
    >
      {ringCounts.flatMap((count, ring) => {
        const radius = 48 + ring * 7.6;
        const start = offset;
        offset += count;
        return Array.from({ length: count }, (_, index) => {
          const memberId = grouped[start + index];
          if (!memberId) return null;
          const angle = Math.PI - (index / Math.max(1, count - 1)) * Math.PI;
          const x = 170 + Math.cos(angle) * radius;
          const y = 174 - Math.sin(angle) * radius;
          const partyId = props.snap.politicians[memberId]?.partyId ?? null;
          const isLeader = props.leadershipIds?.has(memberId) ?? false;
          const vote = props.voteByMember?.[memberId];
          const fill =
            vote === "yes"
              ? "#1f6b4a"
              : vote === "no"
                ? "#8b2e2e"
                : vote === "abstain"
                  ? "#9a6b16"
                  : vote === "absent"
                    ? "#9aa8b8"
                    : partyColor(props.world, partyId);
          return (
            <circle
              key={memberId}
              cx={x}
              cy={y}
              r={memberId === props.selectedId ? 3.4 : isLeader ? 2.7 : 2.05}
              fill={fill}
              stroke={isLeader ? "var(--navy, #0f2f45)" : "transparent"}
              strokeWidth={isLeader ? 1.1 : 0}
              className={memberId === props.selectedId ? "assembly-seat selected" : "assembly-seat"}
              tabIndex={0}
              role="button"
              aria-label={`${politicianDisplayName(props.catalog, memberId)}, ${partyDisplayName(props.world, partyId, props.snap)}${isLeader ? ", leadership" : ""}${vote ? `, vote ${vote}` : ""}`}
              onClick={() => props.onSelect(memberId)}
              onMouseEnter={() => props.onHover?.(memberId)}
              onMouseLeave={() => props.onHover?.(null)}
              onFocus={() => props.onHover?.(memberId)}
              onBlur={() => props.onHover?.(null)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") props.onSelect(memberId);
              }}
            />
          );
        });
      })}
    </svg>
  );
}

function oneLine(text: string): string {
  const sentence = text.split(/(?<=\.)\s/)[0] ?? text;
  return sentence.length > 110 ? `${sentence.slice(0, 107).trimEnd()}…` : sentence;
}

function formatFiscal(impact: number | null | undefined): string | undefined {
  if (impact == null) return undefined;
  if (Math.abs(impact) < 0.005) return "No fiscal change";
  if (Math.abs(impact) < 0.05) return "Minimal fiscal effect";
  const rounded = Math.round(impact * 10) / 10;
  return impact > 0 ? `Cost +${rounded.toFixed(1)}` : `Savings ${Math.abs(rounded).toFixed(1)}`;
}

function effectChips(effects: Partial<NationalEconomyIndices>): PolicyChoiceOption["effects"] {
  return Object.entries(effects)
    .filter((entry): entry is [keyof NationalEconomyIndices, number] => {
      const value = entry[1];
      return typeof value === "number" && Math.abs(value) >= 0.05;
    })
    .map(([key, value]) => {
      const rounded = Math.round(value * 10) / 10;
      const label = EFFECT_LABELS[key] ?? String(key);
      const signed = rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
      return {
        label: `${label} ${signed}`,
        tone: "flat" as const,
      };
    });
}

function statusTone(status: string): "ok" | "warn" | "idle" {
  if (status === "enacted" || status === "floor_passed" || status === "sent_to_president")
    return "ok";
  if (status === "failed" || status === "withdrawn" || status === "returned") return "warn";
  return "idle";
}

function provisionChoices(
  snap: SimState,
  definitionId: string,
): {
  definition: (typeof LEGISLATIVE_PROVISIONS)[number];
  options: PolicyChoiceOption[];
  currentLabel: string;
  controlHint: PolicyChoiceOption["controlHint"] | null;
} {
  const definition = legislativeProvision(definitionId) ?? LEGISLATIVE_PROVISIONS[0]!;
  const current = currentProvisionOption(snap, definition.id);
  const options: PolicyChoiceOption[] = definition.options
    .filter((opt) => !opt.founding && opt.id !== current?.id)
    .map((opt) => {
      const item = policyItemForProvision(definition.id, opt.id);
      const effects = item ? effectChips(estimatedProvisionEffects(item)) : [];
      const cost = formatFiscal(opt.fiscalImpact);
      const choice: PolicyChoiceOption = {
        id: opt.id,
        label: opt.label,
        summary: oneLine(opt.change),
        current: false,
        groups: opt.affectedGroups,
        ...(opt.parameterValue != null ? { parameterValue: opt.parameterValue } : {}),
        ...(opt.controlHint ? { controlHint: opt.controlHint } : {}),
      };
      if (cost) choice.cost = cost;
      if (effects?.length) choice.effects = effects;
      return choice;
    });
  const controlHint =
    options.find((opt) => opt.controlHint)?.controlHint ??
    definition.options.find((opt) => opt.controlHint && !opt.founding)?.controlHint ??
    null;
  const currentParam =
    current?.parameterValue != null
      ? current.controlHint === "percentage"
        ? ` (${current.parameterValue}%)`
        : ` (${current.parameterValue})`
      : "";
  return {
    definition,
    options,
    currentLabel: `${current?.label ?? definition.currentLawLabel}${currentParam}`,
    controlHint,
  };
}

function estimateMpBillLean(
  world: KernelWorld,
  snap: SimState,
  bill: BillState,
  politicianId: string,
): {
  lean: MpBillLean;
  factors: Array<{ label: string; direction: "support" | "oppose" | "neutral"; weight: number }>;
  fit: number;
} {
  // UI prediction uses the same scoring path as NPC floor votes (explainLegislativeVote),
  // with a forked deterministic RNG so the live simulation stream is not consumed.
  const rng = createRngService(`assembly-why:${bill.id}:${politicianId}`);
  if (politicianId === snap.playerPoliticianId) {
    const fit = billPolicyFit(world, snap, politicianId, bill);
    const party = partyStance(snap, snap.politicians[politicianId]?.partyId ?? null, bill.id);
    const factors: Array<{
      label: string;
      direction: "support" | "oppose" | "neutral";
      weight: number;
    }> = [
      {
        label:
          Math.abs(fit) < 0.06
            ? "Mixed fit with recorded positions"
            : fit > 0
              ? "Policy alignment with recorded positions"
              : "Policy divergence from recorded positions",
        direction: Math.abs(fit) < 0.06 ? "neutral" : fit > 0 ? "support" : "oppose",
        weight: fit,
      },
    ];
    if (party === "support") {
      factors.push({
        label: "Party leadership supports bill",
        direction: "support",
        weight: 0.25,
      });
    } else if (party === "oppose") {
      factors.push({
        label: "Party leadership opposes bill",
        direction: "oppose",
        weight: -0.25,
      });
    }
    const lean: MpBillLean = fit > 0.18 ? "likely_yes" : fit < -0.18 ? "likely_no" : "uncertain";
    return { lean, factors, fit };
  }
  const explanation = explainLegislativeVote(world, snap, politicianId, bill, rng);
  const lean: MpBillLean =
    explanation.choice === "yes"
      ? "likely_yes"
      : explanation.choice === "no"
        ? "likely_no"
        : "uncertain";
  return {
    lean,
    factors: explanation.factors,
    fit: explanation.score,
  };
}

function mpLeanLabel(lean: MpBillLean): string {
  if (lean === "likely_yes") return "Likely yes";
  if (lean === "likely_no") return "Likely no";
  return "Uncertain";
}

function constitutionalStatusLabel(status: ConstitutionalAmendment["status"]): string {
  return status.replace(/_/g, " ");
}

function amendmentThresholdFor(
  world: KernelWorld,
  snap: SimState,
  amendment: ConstitutionalAmendment,
): { required: number; seatCount: number; label: string } {
  const seatCount = world.legislativeConstitution.assemblySeatCount;
  const required = assemblyVotesRequired(snap, amendmentTouchesCore(amendment), seatCount);
  return {
    required,
    seatCount,
    label: formatConstitutionalAssemblyThreshold(required, seatCount),
  };
}

export function AssemblyPage(props: {
  world: KernelWorld;
  snap: SimState;
  sim: Simulation;
  bundle: ContentBundle;
  catalog: PresentationCatalog;
  selectedBill: string | null;
  setSelectedBill: (id: string | null) => void;
  onDone: () => void;
  report: (r: CommandResult) => boolean;
  debug?: boolean;
  setDebug?: (v: boolean) => void;
  onEntityNavigate?: (kind: import("./ui/entityLink.js").EntityLinkKind, id: string) => void;
  globalFocus?: { kind: string; id: string } | null;
}) {
  const { debugMode } = useSettings();
  const exactInternals = canShowExactInternals(props.debug ?? debugMode);
  const workspaceKey = "lorsain-assembly-workspace";
  const readWorkspace = (): {
    assemblyTab?: AssemblyTab;
    billTab?: BillDetailTab;
    legislationSubTab?: LegislationSubTab;
    committeeId?: string | null;
  } => {
    try {
      const raw = window.sessionStorage.getItem(workspaceKey);
      return raw ? (JSON.parse(raw) as ReturnType<typeof readWorkspace>) : {};
    } catch {
      return {};
    }
  };
  const initialWorkspace = readWorkspace();
  const [assemblyTab, setAssemblyTab] = useState<AssemblyTab>(() =>
    props.selectedBill ? "legislation" : (initialWorkspace.assemblyTab ?? "overview"),
  );
  const [legislationSubTab, setLegislationSubTab] = useState<LegislationSubTab>(
    () => initialWorkspace.legislationSubTab ?? "bills",
  );
  const [billTab, setBillTab] = useState<BillDetailTab>(
    () => initialWorkspace.billTab ?? "overview",
  );
  const [billFilter, setBillFilter] = useState<"all" | "active" | "passed" | "failed" | "mine">(
    "all",
  );
  const [billSearch, setBillSearch] = useState("");
  const [persuadeTargetId, setPersuadeTargetId] = useState("");
  const [persuadeApproach, setPersuadeApproach] = useState<WhipPersuadeApproach>("pressure");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [draftProvisions, setDraftProvisions] = useState<
    Array<{ provisionId: string; optionId: string }>
  >([
    {
      provisionId: LEGISLATIVE_PROVISIONS[0]?.id ?? "",
      optionId: defaultProvisionOptionId(LEGISLATIVE_PROVISIONS[0]?.id ?? ""),
    },
  ]);
  const [amendProvision, setAmendProvision] = useState("");
  const [amendOption, setAmendOption] = useState("");
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [selectedVoteId, setSelectedVoteId] = useState<string | null>(null);
  const [selectedCommitteeId, setSelectedCommitteeId] = useState<string | null>(
    () => initialWorkspace.committeeId ?? null,
  );
  const [rollCallFilter, setRollCallFilter] = useState<"all" | "yes" | "no" | "abstain">("all");
  const [lawQuery, setLawQuery] = useState("");
  const [lawbookMode, setLawbookMode] = useState<LawbookBrowseMode>("provisions");
  const [lawbookArea, setLawbookArea] = useState("");
  const [lawbookActId, setLawbookActId] = useState("");
  const [draftLawAction, setDraftLawAction] = useState<"amend" | "replace" | "repeal" | null>(null);
  const [draftTargetLawId, setDraftTargetLawId] = useState<string | null>(null);
  const [selectedConstitutionalId, setSelectedConstitutionalId] = useState<string | null>(null);
  const [constitutionalTab, setConstitutionalTab] = useState<ConstitutionalDetailTab>("overview");

  const mps = currentAssemblyMemberIds(props.world, props.snap);
  const seatCount = props.world.legislativeConstitution.assemblySeatCount;
  const majority = Math.floor(seatCount / 2) + 1;
  const counts = new Map<string, number>();
  for (const id of mps) {
    const party = props.snap.politicians[id]?.partyId ?? "none";
    counts.set(party, (counts.get(party) ?? 0) + 1);
  }
  const partyRanks = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const playerParty = props.snap.politicians[props.snap.playerPoliticianId]?.partyId ?? "none";
  const playerCaucusLeadership =
    playerParty !== "none" ? props.snap.legislatureRuntime.caucusLeadership[playerParty] : null;
  const playerIsWhip =
    !!playerCaucusLeadership && playerCaucusLeadership.whipId === props.snap.playerPoliticianId;
  const playerMaySetWhip =
    !!playerCaucusLeadership &&
    [playerCaucusLeadership.floorLeaderId, playerCaucusLeadership.whipId].includes(
      props.snap.playerPoliticianId,
    );

  const bill = props.selectedBill ? props.snap.legislatureRuntime.bills[props.selectedBill] : null;
  const constitutionalAmendment = selectedConstitutionalId
    ? (props.snap.provincialRuntime.constitutionalAmendments[selectedConstitutionalId] ?? null)
    : null;
  const whipSubjectId =
    bill?.id ??
    (constitutionalAmendment?.status === "proposed" ? constitutionalAmendment.id : null);
  const mp = isMp(props.world, props.snap, props.snap.playerPoliticianId);
  const speaker = isSpeaker(props.world, props.snap, props.snap.playerPoliticianId);
  const whip = whipSubjectId ? whipEstimate(props.world, props.snap, whipSubjectId) : null;
  const votes = Object.values(props.snap.legislatureRuntime.legislativeVotes).sort((a, b) =>
    a.id < b.id ? 1 : -1,
  );
  const allBills = Object.values(props.snap.legislatureRuntime.bills).slice().reverse();
  const pendingConstitutional = Object.values(props.snap.provincialRuntime.constitutionalAmendments)
    .filter((a) => a.status === "proposed" || a.status === "ratifying")
    .sort((a, b) => b.proposedDate.localeCompare(a.proposedDate) || a.id.localeCompare(b.id));
  const enactedLaws = Object.values(props.snap.legislatureRuntime.enactedLaws)
    .filter((law) => {
      const query = lawQuery.trim().toLowerCase();
      if (!query) return true;
      return `${law.title} ${law.policyItems.map((item) => policyItemDisplay(props.catalog, item)).join(" ")}`
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) => b.enactedDate.localeCompare(a.enactedDate) || b.id.localeCompare(a.id));
  const currentBusiness = allBills.filter((b) =>
    ["floor_scheduled", "repassage_scheduled", "committee"].includes(b.status),
  );
  const committeeIds = Object.keys(props.snap.legislatureRuntime.committees).sort();
  const activeCommitteeId = selectedCommitteeId ?? committeeIds[0] ?? null;
  const selectedCommittee = activeCommitteeId
    ? props.snap.legislatureRuntime.committees[activeCommitteeId]
    : null;
  const floorQueue = allBills.filter(
    (b) => b.status === "floor_scheduled" || b.status === "repassage_scheduled",
  );
  const draftItems = draftProvisions.flatMap((draft) => {
    const item = policyItemForProvision(draft.provisionId, draft.optionId);
    return item ? [item] : [];
  });

  const actionable = collectPlayerActionableDecisions(props.world, props.snap);
  const votesDue = actionable.filter((d) =>
    [
      "committee_vote",
      "floor_vote",
      "repassage_vote",
      "amendment_vote",
      "constitutional_amendment_vote",
      "motion_vote",
    ].includes(d.kind),
  );

  const run = (command: Parameters<Simulation["executeCommand"]>[0]) => {
    props.report(props.sim.executeCommand(command));
    props.onDone();
  };

  const selectBill = (id: string) => {
    setSelectedConstitutionalId(null);
    props.setSelectedBill(id);
    setBillTab("overview");
    setAssemblyTab("legislation");
    setLegislationSubTab("bills");
  };

  const selectConstitutionalAmendment = (id: string) => {
    props.setSelectedBill(null);
    setSelectedConstitutionalId(id);
    setConstitutionalTab("overview");
    setAssemblyTab("legislation");
    setLegislationSubTab("bills");
  };

  useEffect(() => {
    if (props.selectedBill && !props.snap.legislatureRuntime.bills[props.selectedBill]) {
      props.setSelectedBill(null);
    }
  }, [props.selectedBill, props.snap.legislatureRuntime.bills, props.setSelectedBill]);

  useEffect(() => {
    if (
      selectedConstitutionalId &&
      !props.snap.provincialRuntime.constitutionalAmendments[selectedConstitutionalId]
    ) {
      setSelectedConstitutionalId(null);
    }
  }, [selectedConstitutionalId, props.snap.provincialRuntime.constitutionalAmendments]);

  useEffect(() => {
    if (props.globalFocus?.kind === "Amendment") {
      selectConstitutionalAmendment(props.globalFocus.id);
    }
  }, [props.globalFocus?.kind, props.globalFocus?.id]);

  useEffect(() => {
    if ((props.selectedBill || selectedConstitutionalId) && assemblyTab !== "legislation") {
      setAssemblyTab("legislation");
      setLegislationSubTab("bills");
    }
  }, [props.selectedBill, selectedConstitutionalId, assemblyTab]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        workspaceKey,
        JSON.stringify({
          assemblyTab,
          billTab,
          legislationSubTab,
          committeeId: selectedCommitteeId,
        }),
      );
    } catch {
      /* ignore quota */
    }
  }, [assemblyTab, billTab, legislationSubTab, selectedCommitteeId]);

  const preloadLawDraft = (
    law: (typeof enactedLaws)[number],
    action: "amend" | "replace" | "repeal",
  ) => {
    const rows = law.policyItems.flatMap((item) => {
      if (!item.provisionId) return [];
      const definition = legislativeProvision(item.provisionId);
      if (!definition) return [];
      if (action === "repeal") {
        const restoreId = restoreOptionForRepealedAct(props.snap, item.provisionId, law.id);
        return [
          {
            provisionId: item.provisionId,
            optionId: restoreId ?? item.optionId ?? defaultProvisionOptionId(item.provisionId),
          },
        ];
      }
      return [
        {
          provisionId: item.provisionId,
          optionId: item.optionId ?? defaultProvisionOptionId(item.provisionId),
        },
      ];
    });
    if (!rows.length) return;
    setDraftProvisions(rows);
    setDraftLawAction(action);
    setDraftTargetLawId(law.id);
    setTitle(
      action === "amend"
        ? `Amendment to ${law.title}`
        : action === "replace"
          ? `Replacement of ${law.title}`
          : `Repeal of ${law.title}`,
    );
    setSummary(
      action === "repeal"
        ? `Restores prior enacted rules superseded by ${law.title} (not founding baselines unless that Act was the first change).`
        : action === "replace"
          ? `Replaces operative provisions in ${law.title} (${law.enactedDate}).`
          : `Builds on provisions enacted in ${law.title} (${law.enactedDate}).`,
    );
    setAssemblyTab("legislation");
    setLegislationSubTab("introduce");
  };

  const assemblyTabs: Array<{ id: AssemblyTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "legislation", label: "Legislation" },
    { id: "committees", label: "Committees" },
    { id: "delegation", label: "Whip" },
  ];
  const coalitionBloc = activeCoalition(props.snap);
  /** Parties that support the executive government (coalition / governing record). Never plurality fallback. */
  const governmentAlignedPartyIds = new Set<string>();
  if (coalitionBloc) {
    for (const id of coalitionBloc.partyIds) governmentAlignedPartyIds.add(id);
  } else if (props.snap.governingRuntime?.record?.governingPartyId) {
    governmentAlignedPartyIds.add(props.snap.governingRuntime.record.governingPartyId);
  }
  const governmentAlignedSeats = partyRanks
    .filter(([party]) => governmentAlignedPartyIds.has(party))
    .reduce((sum, [, n]) => sum + n, 0);
  /** Chamber control: only when a known aligned bloc holds an absolute majority. */
  const hasAssemblyMajority =
    governmentAlignedPartyIds.size > 0 && governmentAlignedSeats >= majority;
  const assemblyControlPartyIds = hasAssemblyMajority
    ? governmentAlignedPartyIds
    : new Set<string>();
  const assemblyControlSeats = hasAssemblyMajority ? governmentAlignedSeats : 0;
  const pluralityPartyId = partyRanks.find(([party]) => party !== "none")?.[0] ?? null;
  const pluralitySeats = pluralityPartyId
    ? (partyRanks.find(([party]) => party === pluralityPartyId)?.[1] ?? 0)
    : 0;
  const controlBlocParties = partyRanks.filter(([party]) => assemblyControlPartyIds.has(party));
  const nonControlParties = partyRanks.filter(
    ([party]) => party !== "none" && !assemblyControlPartyIds.has(party),
  );
  const nonControlSeats = Math.max(0, mps.length - assemblyControlSeats);
  const filteredBills = allBills.filter((b) => {
    const q = billSearch.trim().toLowerCase();
    if (q && !`${b.title} ${b.summary}`.toLowerCase().includes(q)) return false;
    if (billFilter === "active") {
      return [
        "introduced",
        "committee",
        "committee_passed",
        "floor_scheduled",
        "sent_to_president",
        "returned_by_president",
        "repassage_scheduled",
      ].includes(b.status);
    }
    if (billFilter === "passed")
      return ["enacted", "signed", "repassed", "floor_passed"].includes(b.status);
    if (billFilter === "failed") {
      return ["committee_failed", "floor_failed", "repassage_failed", "withdrawn"].includes(
        b.status,
      );
    }
    if (billFilter === "mine") {
      return (
        b.sponsorId === props.snap.playerPoliticianId ||
        b.cosponsorIds.includes(props.snap.playerPoliticianId)
      );
    }
    return true;
  });
  const whipInfoAccess = playerEffectiveInformationAccess(
    props.world,
    props.snap,
    props.snap.playerPoliticianId,
    "whip_votes",
    props.debug ?? debugMode,
  );
  const supportOutlook = formatWhipVoteOutlook(whip, whipInfoAccess);

  const speakerHolderId =
    Object.values(props.snap.officeTerms).find(
      (term) =>
        (term.status === "active" || term.status === "suspended") &&
        props.world.offices[term.officeId]?.kind === "speaker",
    )?.holderId ?? null;
  const delegationLeaders = partyRanks.slice(0, 6).flatMap(([party]) => {
    if (party === "none") return [];
    const leadership = props.snap.legislatureRuntime.caucusLeadership[party];
    return leadership?.floorLeaderId
      ? [{ partyId: party, leaderId: leadership.floorLeaderId, whipId: leadership.whipId }]
      : [];
  });

  const compositionHeader = (
    <>
      <section className="assembly-bloc-strip" aria-label="Assembly control and other parties">
        <div className="assembly-bloc government">
          <span className="kicker">Assembly Control</span>
          <strong>
            {hasAssemblyMajority
              ? `${assemblyControlSeats} seat${assemblyControlSeats === 1 ? "" : "s"}`
              : "No majority"}
          </strong>
          <div className="assembly-bloc-parties">
            {!hasAssemblyMajority ? (
              <span className="muted">
                Hung Assembly
                {pluralityPartyId
                  ? ` · plurality: ${partyDisplayName(props.world, pluralityPartyId, props.snap)} (${pluralitySeats})`
                  : ""}
              </span>
            ) : (
              controlBlocParties.map(([party, n]) => (
                <span key={party}>
                  <span
                    className="seat"
                    style={{ background: partyColor(props.world, party === "none" ? null : party) }}
                  />
                  {partyDisplayName(props.world, party === "none" ? null : party, props.snap)} · {n}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="assembly-bloc opposition">
          <span className="kicker">{hasAssemblyMajority ? "Other parties" : "Seat holders"}</span>
          <strong>
            {nonControlSeats} seat{nonControlSeats === 1 ? "" : "s"}
          </strong>
          <div className="assembly-bloc-parties">
            {nonControlParties.length === 0 ? (
              <span className="muted">No other parties seated</span>
            ) : (
              nonControlParties.slice(0, 5).map(([party, n]) => (
                <span key={party}>
                  <span className="seat" style={{ background: partyColor(props.world, party) }} />
                  {partyDisplayName(props.world, party, props.snap)} · {n}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="assembly-bloc majority-mark">
          <span className="kicker">Assembly Majority</span>
          <strong>{majority}</strong>
          <span className="muted">
            {hasAssemblyMajority
              ? "Majority controls the chamber"
              : governmentAlignedPartyIds.size > 0
                ? `Government-aligned seats: ${governmentAlignedSeats} (short of majority)`
                : "No executive government majority in the chamber"}
          </span>
        </div>
      </section>
      <section className="assembly-chamber-stage assembly-diegetic-stage" aria-label="Chamber and leadership">
        <div className="assembly-chamber-main chamber-hemicycle-overlay">
          <div className="assembly-chamber-caption">
            <strong>The Assembly</strong>
            <span className="muted">
              {mps.length} sitting of {seatCount} · majority at {majority} · outlined seats are
              leadership
            </span>
          </div>
          <AssemblyHemicycle
            world={props.world}
            snap={props.snap}
            catalog={props.catalog}
            memberIds={mps}
            selectedId={selectedMember}
            leadershipIds={
              new Set(
                [
                  speakerHolderId,
                  ...delegationLeaders.flatMap((row) => [row.leaderId, row.whipId].filter(Boolean)),
                ].filter((id): id is string => Boolean(id)),
              )
            }
            onSelect={setSelectedMember}
          />
          <div className="composition-bar" aria-label="Party composition">
            {partyRanks.map(([party, n]) => (
              <div
                key={party}
                className="composition-seg"
                style={{
                  width: `${(n / seatCount) * 100}%`,
                  background: partyColor(props.world, party === "none" ? null : party),
                }}
                title={`${partyDisplayName(props.world, party === "none" ? null : party, props.snap)} ${n}`}
              />
            ))}
          </div>
          <div className="composition-legend">
            {partyRanks.map(([party, n]) => (
              <span key={party} className={party === playerParty ? "player-party" : undefined}>
                <span
                  className="seat"
                  style={{ background: partyColor(props.world, party === "none" ? null : party) }}
                />
                {partyDisplayName(props.world, party === "none" ? null : party, props.snap)} · {n}
                {party !== "none" ? (
                  <small className="party-legal-hint">
                    {" "}
                    · {partyLegalStatusLabel(partyLegalStatus(props.snap, party))}
                  </small>
                ) : null}
              </span>
            ))}
          </div>
        </div>
        <aside className="major-figures-rail" aria-label="Major figures">
          <span className="kicker">Major figures</span>
          {speakerHolderId ? (
            <button
              type="button"
              className="major-figure-card"
              onClick={() => setSelectedMember(speakerHolderId)}
            >
              <PoliticianPortrait
                politicianId={speakerHolderId}
                world={props.world}
                snap={props.snap}
                size={88}
                label={politicianDisplayName(props.catalog, speakerHolderId)}
              />
              <div>
                <strong>{politicianDisplayName(props.catalog, speakerHolderId)}</strong>
                <small>Assembly Speaker</small>
              </div>
            </button>
          ) : (
            <div className="major-figure-card vacant">
              <strong>Speaker vacant</strong>
            </div>
          )}
          {delegationLeaders.slice(0, 3).map((row, index) => (
            <button
              type="button"
              key={row.partyId}
              className="major-figure-card"
              onClick={() => setSelectedMember(row.leaderId)}
            >
              <PoliticianPortrait
                politicianId={row.leaderId}
                world={props.world}
                snap={props.snap}
                size={88}
                label={politicianDisplayName(props.catalog, row.leaderId)}
              />
              <div>
                <strong>{politicianDisplayName(props.catalog, row.leaderId)}</strong>
                <small>
                  {index === 0 && row.partyId === playerParty
                    ? "Your floor leader"
                    : index === 0
                      ? "Party leader"
                      : "Leader of the opposition bloc"}
                  {" · "}
                  {partyDisplayName(props.world, row.partyId, props.snap)}
                </small>
              </div>
            </button>
          ))}
        </aside>
        <div className="assembly-diegetic-bottom">
          <div className="hud-panel assembly-relationships" aria-label="Key relationships">
            <header className="hud-panel-head">
              <span className="kicker">Key relationships</span>
            </header>
            <ul>
              {delegationLeaders.slice(0, 4).map((row) => {
                const ally = row.partyId === playerParty;
                const gov = governmentAlignedPartyIds.has(row.partyId);
                return (
                  <li key={`rel-${row.partyId}`}>
                    <PoliticianPortrait
                      politicianId={row.leaderId}
                      world={props.world}
                      snap={props.snap}
                      size={36}
                    />
                    <div>
                      <strong>{politicianDisplayName(props.catalog, row.leaderId)}</strong>
                      <small>{partyDisplayName(props.world, row.partyId, props.snap)}</small>
                    </div>
                    <span className={`rel-tag ${ally ? "ally" : gov ? "potential" : "rival"}`}>
                      {ally ? "Ally" : gov ? "Potential ally" : "Rival"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="hud-panel assembly-agenda-hud" aria-label="Legislative agenda">
            <header className="hud-panel-head">
              <span className="kicker">Legislative agenda</span>
            </header>
            <ul>
              {Object.values(props.snap.legislatureRuntime.bills)
                .filter((b) =>
                  ["committee", "floor_scheduled", "repassage_scheduled", "sent_to_president"].includes(
                    b.status,
                  ),
                )
                .slice(0, 4)
                .map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => props.setSelectedBill(b.id)}>
                      <strong>{b.title}</strong>
                      <small>{billStatusLabel(b.status)}</small>
                    </button>
                  </li>
                ))}
              {Object.values(props.snap.legislatureRuntime.bills).filter((b) =>
                ["committee", "floor_scheduled", "repassage_scheduled", "sent_to_president"].includes(
                  b.status,
                ),
              ).length === 0 ? (
                <li className="muted">No active floor business.</li>
              ) : null}
            </ul>
          </div>
          {Object.values(props.snap.legislatureRuntime.bills).find((b) =>
            ["floor_scheduled", "repassage_scheduled"].includes(b.status),
          ) ? (
            <button
              type="button"
              className="parchment-bill-card"
              onClick={() => {
                const active = Object.values(props.snap.legislatureRuntime.bills).find((b) =>
                  ["floor_scheduled", "repassage_scheduled"].includes(b.status),
                );
                if (active) props.setSelectedBill(active.id);
              }}
            >
              <span className="kicker">Assembly Bill</span>
              <strong>
                {
                  Object.values(props.snap.legislatureRuntime.bills).find((b) =>
                    ["floor_scheduled", "repassage_scheduled"].includes(b.status),
                  )?.title
                }
              </strong>
              <small>Tied for the floor — open dossier</small>
            </button>
          ) : null}
        </div>
      </section>
      {selectedMember ? (
        <div className="assembly-member-inspector">
          <PoliticianProfile
            catalog={props.catalog}
            world={props.world}
            state={props.snap}
            politicianId={selectedMember}
            office="Assembly member"
            party={partyDisplayName(
              props.world,
              props.snap.politicians[selectedMember]?.partyId ?? null,
              props.snap,
            )}
            {...(props.snap.politicians[selectedMember]?.description
              ? { biography: props.snap.politicians[selectedMember]!.description! }
              : {})}
          />
          <button type="button" className="btn ghost" onClick={() => setSelectedMember(null)}>
            Close member detail
          </button>
        </div>
      ) : null}
    </>
  );

  const rail =
    mp || speaker ? (
      <>
        <div data-tutorial="assembly-votes-due">
          <SectionDivider
            title="Votes due"
            hint={votesDue.length ? "Cast before month close" : "None pending"}
          />
          {votesDue.length === 0 ? (
            <p className="muted">No legislative votes waiting on you.</p>
          ) : (
            votesDue.map((d) => (
              <div key={d.key} className="rail-vote">
                <div className="entity-row-title">{d.label}</div>
                <div className="row" style={{ marginTop: "0.35rem" }}>
                  {d.kind === "motion_vote" ? (
                    <>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          run({ type: "CAST_MOTION_VOTE", motionId: d.motionId!, choice: "yes" })
                        }
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          run({ type: "CAST_MOTION_VOTE", motionId: d.motionId!, choice: "no" })
                        }
                      >
                        No
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          run({
                            type: "CAST_MOTION_VOTE",
                            motionId: d.motionId!,
                            choice: "abstain",
                          })
                        }
                      >
                        Abstain
                      </button>
                    </>
                  ) : d.kind === "constitutional_amendment_vote" ? (
                    <>
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => selectConstitutionalAmendment(d.amendmentId!)}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          run({
                            type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                            amendmentId: d.amendmentId!,
                            choice: "yes",
                          })
                        }
                      >
                        Aye
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          run({
                            type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                            amendmentId: d.amendmentId!,
                            choice: "no",
                          })
                        }
                      >
                        Nay
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          run({
                            type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                            amendmentId: d.amendmentId!,
                            choice: "abstain",
                          })
                        }
                      >
                        Abstain
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          run({
                            type: "CAST_LEGISLATIVE_VOTE",
                            billId: d.billId!,
                            stage: d.stage!,
                            choice: "yes",
                            ...(d.amendmentId ? { amendmentId: d.amendmentId } : {}),
                          })
                        }
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          run({
                            type: "CAST_LEGISLATIVE_VOTE",
                            billId: d.billId!,
                            stage: d.stage!,
                            choice: "no",
                            ...(d.amendmentId ? { amendmentId: d.amendmentId } : {}),
                          })
                        }
                      >
                        No
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() =>
                          run({
                            type: "CAST_LEGISLATIVE_VOTE",
                            billId: d.billId!,
                            stage: d.stage!,
                            choice: "abstain",
                            ...(d.amendmentId ? { amendmentId: d.amendmentId } : {}),
                          })
                        }
                      >
                        Abstain
                      </button>
                    </>
                  )}
                </div>
                {d.billId ? (
                  <button type="button" className="btn ghost" onClick={() => selectBill(d.billId!)}>
                    Open bill
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
        {speaker ? (
          <>
            <SectionDivider title="Speaker" hint="Floor schedule" />
            {floorQueue.length === 0 ? (
              <p className="muted">No bills on the floor calendar.</p>
            ) : (
              floorQueue.map((b) => (
                <div key={b.id} className="rail-vote">
                  <div className="entity-row-title">{b.title}</div>
                  <div className="muted">{billStatusLabel(b.status)}</div>
                  <div className="row" style={{ marginTop: "0.35rem" }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => run({ type: "SCHEDULE_BILL", billId: b.id })}
                    >
                      Schedule
                    </button>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => run({ type: "DELAY_BILL", billId: b.id })}
                    >
                      Delay
                    </button>
                  </div>
                </div>
              ))
            )}
          </>
        ) : null}
      </>
    ) : undefined;

  return (
    <div
      className="assembly-page assembly-chamber-v7 procedural-workspace page-tone-assembly assembly-chamber-final"
      data-tutorial="assembly-workspace"
    >
      <WorkLayout
        className="procedural-workspace"
        header={
          <div className="object-first-lead assembly-object-lead">
            <CommandHeader
              kicker="Legislature"
              title="National Assembly"
              subtitle={`${mps.length} sitting of ${seatCount} authorized seats · chamber composition, current business, and votes.`}
              status={
                <BriefStrip
                  data-qa="assembly-summary-strip"
                  items={[
                    { label: "Sitting", value: `${mps.length}/${seatCount}` },
                    {
                      label: "Assembly Control",
                      value: hasAssemblyMajority ? assemblyControlSeats : "Hung",
                    },
                    {
                      label: "Gov-aligned",
                      value: governmentAlignedPartyIds.size > 0 ? governmentAlignedSeats : "—",
                    },
                    { label: "On floor", value: floorQueue.length },
                    { label: "Votes due", value: votesDue.length },
                  ]}
                />
              }
            />
          </div>
        }
        rail={rail}
        main={
          <>
            <TabBar tabs={assemblyTabs} value={assemblyTab} onChange={setAssemblyTab} />

            {assemblyTab === "overview" ? (
              <div data-qa="assembly-overview" className="assembly-overview-final">
                {compositionHeader}

                <SectionDivider
                  title="Votes due"
                  hint={
                    votesDue.length
                      ? "Cast before month close — shared path for bills and constitutional amendments"
                      : "None pending on your desk"
                  }
                />
                {!mp && !speaker ? (
                  <p className="muted">
                    You are not sitting; votes due appear for Assembly members.
                  </p>
                ) : votesDue.length === 0 ? (
                  <p className="muted">No legislative votes waiting on you.</p>
                ) : (
                  <div className="assembly-votes-due-grid" data-tutorial="assembly-votes-due">
                    {votesDue.map((d) => (
                      <div key={d.key} className="assembly-vote-due-card">
                        <div className="entity-row-title">{d.label}</div>
                        <div className="muted">
                          {d.kind === "constitutional_amendment_vote"
                            ? "Constitutional amendment · Assembly vote"
                            : d.kind === "motion_vote"
                              ? "Motion"
                              : "Legislative vote"}
                        </div>
                        <div className="row" style={{ marginTop: "0.35rem", flexWrap: "wrap" }}>
                          {d.kind === "motion_vote" ? (
                            <>
                              <button
                                type="button"
                                className="btn"
                                onClick={() =>
                                  run({
                                    type: "CAST_MOTION_VOTE",
                                    motionId: d.motionId!,
                                    choice: "yes",
                                  })
                                }
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() =>
                                  run({
                                    type: "CAST_MOTION_VOTE",
                                    motionId: d.motionId!,
                                    choice: "no",
                                  })
                                }
                              >
                                No
                              </button>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() =>
                                  run({
                                    type: "CAST_MOTION_VOTE",
                                    motionId: d.motionId!,
                                    choice: "abstain",
                                  })
                                }
                              >
                                Abstain
                              </button>
                            </>
                          ) : d.kind === "constitutional_amendment_vote" ? (
                            <>
                              <button
                                type="button"
                                className="btn ghost"
                                onClick={() => selectConstitutionalAmendment(d.amendmentId!)}
                              >
                                Open
                              </button>
                              <button
                                type="button"
                                className="btn"
                                onClick={() =>
                                  run({
                                    type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                                    amendmentId: d.amendmentId!,
                                    choice: "yes",
                                  })
                                }
                              >
                                Aye
                              </button>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() =>
                                  run({
                                    type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                                    amendmentId: d.amendmentId!,
                                    choice: "no",
                                  })
                                }
                              >
                                Nay
                              </button>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() =>
                                  run({
                                    type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                                    amendmentId: d.amendmentId!,
                                    choice: "abstain",
                                  })
                                }
                              >
                                Abstain
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn"
                                onClick={() =>
                                  run({
                                    type: "CAST_LEGISLATIVE_VOTE",
                                    billId: d.billId!,
                                    stage: d.stage!,
                                    choice: "yes",
                                    ...(d.amendmentId ? { amendmentId: d.amendmentId } : {}),
                                  })
                                }
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() =>
                                  run({
                                    type: "CAST_LEGISLATIVE_VOTE",
                                    billId: d.billId!,
                                    stage: d.stage!,
                                    choice: "no",
                                    ...(d.amendmentId ? { amendmentId: d.amendmentId } : {}),
                                  })
                                }
                              >
                                No
                              </button>
                              <button
                                type="button"
                                className="btn secondary"
                                onClick={() =>
                                  run({
                                    type: "CAST_LEGISLATIVE_VOTE",
                                    billId: d.billId!,
                                    stage: d.stage!,
                                    choice: "abstain",
                                    ...(d.amendmentId ? { amendmentId: d.amendmentId } : {}),
                                  })
                                }
                              >
                                Abstain
                              </button>
                              {d.billId ? (
                                <button
                                  type="button"
                                  className="btn ghost"
                                  onClick={() => selectBill(d.billId!)}
                                >
                                  Open bill
                                </button>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <SectionDivider
                  title="Current business"
                  hint="Floor-scheduled bills and constitutional amendments before the chamber"
                />
                {currentBusiness.length === 0 &&
                pendingConstitutional.filter((a) => a.status === "proposed").length === 0 ? (
                  <p className="muted">No bills or amendments on the active calendar.</p>
                ) : (
                  <>
                    {pendingConstitutional
                      .filter((a) => a.status === "proposed")
                      .map((amendment) => {
                        const threshold = amendmentThresholdFor(props.world, props.snap, amendment);
                        return (
                          <EntityRow
                            key={amendment.id}
                            title={amendment.title}
                            meta={`Constitutional amendment · ${politicianDisplayName(props.catalog, amendment.sponsorId)} · ${threshold.label}`}
                            status={<StatusBadge tone="idle">Assembly vote</StatusBadge>}
                            selected={selectedConstitutionalId === amendment.id}
                            onClick={() => selectConstitutionalAmendment(amendment.id)}
                          />
                        );
                      })}
                    {currentBusiness.map((b) => (
                      <EntityRow
                        key={b.id}
                        title={b.title}
                        meta={`${committeeDisplayName(b.assignedCommitteeId)} · ${politicianDisplayName(props.catalog, b.sponsorId)}`}
                        status={
                          <StatusBadge tone={statusTone(b.status)}>
                            {billStatusLabel(b.status)}
                          </StatusBadge>
                        }
                        selected={props.selectedBill === b.id}
                        onClick={() => selectBill(b.id)}
                      />
                    ))}
                  </>
                )}

                <SectionDivider
                  title="Constitutional amendments"
                  hint="Shared Assembly vote and whip desk · special ratification afterward"
                />
                {Object.values(props.snap.provincialRuntime.constitutionalAmendments).length ===
                0 ? (
                  <p className="muted">No amendment is currently before the institutions.</p>
                ) : null}
                {Object.values(props.snap.provincialRuntime.constitutionalAmendments)
                  .sort((a, b) => b.proposedDate.localeCompare(a.proposedDate))
                  .slice(0, 8)
                  .map((amendment) => {
                    const threshold = amendmentThresholdFor(props.world, props.snap, amendment);
                    return (
                      <EntityRow
                        key={amendment.id}
                        title={amendment.title}
                        meta={`${amendmentArticleSummary(amendment)} · ${politicianDisplayName(props.catalog, amendment.sponsorId)} · ${threshold.label}`}
                        status={
                          <StatusBadge
                            tone={
                              amendment.status === "ratified"
                                ? "ok"
                                : amendment.status.includes("failed")
                                  ? "warn"
                                  : "idle"
                            }
                          >
                            {constitutionalStatusLabel(amendment.status)}
                          </StatusBadge>
                        }
                        selected={selectedConstitutionalId === amendment.id}
                        onClick={() => selectConstitutionalAmendment(amendment.id)}
                      />
                    );
                  })}
                <div className="constitutional-proposal constitution-proposal-redirect">
                  <p>
                    Constitutional text is amended from{" "}
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setAssemblyTab("legislation");
                        setLegislationSubTab("statutes");
                      }}
                    >
                      Law &amp; Constitution
                    </button>
                    . Open a provision, compare alternatives in the document, then introduce the
                    measure. Pending amendments open in the shared Assembly vote and whip workspace.
                  </p>
                </div>

                <SectionDivider title="Important bills" hint="Open in Legislation workspace" />
                {allBills.length === 0 ? (
                  <EmptyState>No bills are on the Assembly record yet.</EmptyState>
                ) : (
                  allBills
                    .slice(0, 8)
                    .map((b) => (
                      <EntityRow
                        key={b.id}
                        title={b.title}
                        meta={`${committeeDisplayName(b.assignedCommitteeId)} · ${politicianDisplayName(props.catalog, b.sponsorId)}`}
                        status={
                          <StatusBadge tone={statusTone(b.status)}>
                            {billStatusLabel(b.status)}
                          </StatusBadge>
                        }
                        onClick={() => selectBill(b.id)}
                      />
                    ))
                )}
              </div>
            ) : null}

            {assemblyTab === "legislation" ? (
              <div
                className={`legislation-workspace${bill ? " assembly-mobile-bill" : " assembly-mobile-list-only"}`}
                data-qa="legislation-workspace"
              >
                <TabBar
                  tabs={[
                    { id: "bills", label: "Bills" },
                    ...(mp ? [{ id: "introduce" as const, label: "Introduce" }] : []),
                    { id: "votes", label: "Votes" },
                    { id: "statutes", label: "Statutes" },
                  ]}
                  value={legislationSubTab}
                  onChange={setLegislationSubTab}
                />

                {legislationSubTab === "bills" ? (
                  <div
                    className={`master-detail master-detail-wide${bill || constitutionalAmendment ? " has-selection" : ""}`}
                  >
                    <div className="master-detail-list">
                      <div
                        className="row"
                        style={{ gap: "0.4rem", flexWrap: "wrap", marginBottom: "0.55rem" }}
                      >
                        <select
                          value={billFilter}
                          onChange={(e) => setBillFilter(e.target.value as typeof billFilter)}
                        >
                          <option value="all">All stages</option>
                          <option value="active">Active</option>
                          <option value="passed">Passed / enacted</option>
                          <option value="failed">Failed / withdrawn</option>
                          <option value="mine">My bills</option>
                        </select>
                        <input
                          type="search"
                          placeholder="Search bills"
                          value={billSearch}
                          onChange={(e) => setBillSearch(e.target.value)}
                          aria-label="Search bills"
                        />
                      </div>
                      {pendingConstitutional.length > 0 ? (
                        <>
                          <SectionDivider
                            title="Constitutional business"
                            hint="Uses the shared Assembly vote and whip desk"
                          />
                          {pendingConstitutional.map((amendment) => {
                            const threshold = amendmentThresholdFor(
                              props.world,
                              props.snap,
                              amendment,
                            );
                            return (
                              <EntityRow
                                key={amendment.id}
                                title={amendment.title}
                                meta={`${constitutionalStatusLabel(amendment.status)} · ${threshold.label}`}
                                selected={selectedConstitutionalId === amendment.id}
                                onClick={() => selectConstitutionalAmendment(amendment.id)}
                              />
                            );
                          })}
                        </>
                      ) : null}
                      {filteredBills.length === 0 ? (
                        <EmptyState>No bills match these filters.</EmptyState>
                      ) : (
                        filteredBills.map((b) => (
                          <EntityRow
                            key={b.id}
                            title={b.title}
                            meta={`${billStatusLabel(b.status)} · ${politicianDisplayName(props.catalog, b.sponsorId)}`}
                            selected={props.selectedBill === b.id}
                            onClick={() => selectBill(b.id)}
                          />
                        ))
                      )}
                    </div>
                    <div
                      className="master-detail-inspector"
                      data-qa={
                        constitutionalAmendment
                          ? "selected-constitutional-amendment"
                          : "selected-bill"
                      }
                      data-tutorial="selected-bill"
                    >
                      {bill ? (
                        <>
                          <div className="row" style={{ marginBottom: "0.5rem" }}>
                            <button
                              type="button"
                              className="btn ghost"
                              onClick={() => props.setSelectedBill(null)}
                            >
                              Back to legislation
                            </button>
                          </div>
                          <div className="bill-inspector">
                            <SectionDivider
                              title={bill.title}
                              hint={billStatusLabel(bill.status)}
                              actions={
                                <button
                                  type="button"
                                  className="btn ghost"
                                  onClick={() => props.setSelectedBill(null)}
                                >
                                  Close
                                </button>
                              }
                            />
                            <BillProgressTrack status={bill.status} />
                            <div data-tutorial="bill-tabs">
                              <TabBar
                                tabs={[
                                  { id: "overview", label: "Overview" },
                                  { id: "provisions", label: "Provisions" },
                                  { id: "amendments", label: "Amendments" },
                                  { id: "support", label: "Support" },
                                  { id: "procedure", label: "Procedure" },
                                  { id: "history", label: "History" },
                                ]}
                                value={billTab}
                                onChange={setBillTab}
                              />
                            </div>

                            {billTab === "overview" ? (
                              <div className="bill-tab-body">
                                <BriefStrip
                                  items={[
                                    { label: "Status", value: billStatusLabel(bill.status) },
                                    { label: "Version", value: `Version ${bill.version}` },
                                    {
                                      label: "Committee",
                                      value: committeeDisplayName(bill.assignedCommitteeId),
                                    },
                                    {
                                      label: "Sponsor",
                                      value: politicianDisplayName(props.catalog, bill.sponsorId),
                                    },
                                    { label: "Cosponsors", value: bill.cosponsorIds.length },
                                  ]}
                                />
                                {bill.summary ? <p>{oneLine(bill.summary)}</p> : null}
                                {mp ? (
                                  <div className="row" style={{ marginTop: "0.6rem" }}>
                                    <button
                                      type="button"
                                      className="btn secondary"
                                      onClick={() =>
                                        run({ type: "COSPONSOR_BILL", billId: bill.id })
                                      }
                                    >
                                      Cosponsor
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {billTab === "provisions" ? (
                              <div className="bill-tab-body">
                                {bill.policyItems.map((p: PolicyItem, i: number) => (
                                  <EntityRow
                                    key={`${p.issueId}-${i}`}
                                    title={policyItemDisplay(props.catalog, p)}
                                    meta={issueDisplayName(props.catalog, p.issueId)}
                                  />
                                ))}
                                {mp &&
                                ["committee", "floor_scheduled", "repassage_scheduled"].includes(
                                  bill.status,
                                ) ? (
                                  <div style={{ marginTop: "0.8rem" }}>
                                    <SectionDivider
                                      title="Propose amendment"
                                      hint="Replace one concrete provision"
                                    />
                                    {(() => {
                                      const amendable = bill.policyItems.filter(
                                        (item) => item.provisionId,
                                      );
                                      const targetId =
                                        amendProvision || amendable[0]?.provisionId || "";
                                      const target = targetId
                                        ? provisionChoices(props.snap, targetId)
                                        : null;
                                      const currentItem = amendable.find(
                                        (item) => item.provisionId === targetId,
                                      );
                                      const selectedOption =
                                        amendOption ||
                                        target?.options[0]?.id ||
                                        target?.definition.options.find(
                                          (option) => !option.founding,
                                        )?.id ||
                                        target?.definition.options[0]?.id ||
                                        "";
                                      return amendable.length === 0 || !target ? (
                                        <p className="muted">
                                          This legacy bill has no concrete provision that can be
                                          amended.
                                        </p>
                                      ) : (
                                        <>
                                          <label className="field-label">
                                            Provision
                                            <select
                                              value={targetId}
                                              onChange={(event) => {
                                                setAmendProvision(event.target.value);
                                                setAmendOption("");
                                              }}
                                            >
                                              {amendable.map((item) => (
                                                <option
                                                  key={item.provisionId}
                                                  value={item.provisionId}
                                                >
                                                  {legislativeProvision(item.provisionId!)
                                                    ?.category ??
                                                    issueDisplayName(props.catalog, item.issueId)}
                                                </option>
                                              ))}
                                            </select>
                                          </label>
                                          <PolicyChoiceGroup
                                            title={target.definition.category}
                                            currentLabel={target.currentLabel}
                                            selectedId={selectedOption}
                                            onSelect={setAmendOption}
                                            options={target.options}
                                            controlHint={target.controlHint ?? null}
                                          />
                                          <button
                                            type="button"
                                            className="btn"
                                            disabled={selectedOption === currentItem?.optionId}
                                            onClick={() => {
                                              const replacement = policyItemForProvision(
                                                targetId,
                                                selectedOption,
                                              );
                                              if (!replacement) return;
                                              run({
                                                type: "PROPOSE_AMENDMENT",
                                                billId: bill.id,
                                                policyItems: [replacement],
                                              });
                                            }}
                                          >
                                            Submit provision amendment
                                          </button>
                                        </>
                                      );
                                    })()}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {billTab === "amendments" ? (
                              <div className="bill-tab-body" data-qa="bill-amendments">
                                {bill.amendmentIds.length === 0 ? (
                                  <EmptyState>
                                    No amendments have been proposed on this bill.
                                  </EmptyState>
                                ) : (
                                  bill.amendmentIds.map((amendmentId) => {
                                    const amendment =
                                      props.snap.legislatureRuntime.amendments[amendmentId];
                                    if (!amendment) return null;
                                    return (
                                      <EntityRow
                                        key={amendmentId}
                                        title={`Amendment · ${amendment.status.replace(/_/g, " ")}`}
                                        meta={`${politicianDisplayName(props.catalog, amendment.sponsorId)} · ${amendment.date}${
                                          amendment.targetProvisionIds.length
                                            ? ` · ${amendment.targetProvisionIds.join(", ")}`
                                            : ""
                                        }`}
                                      />
                                    );
                                  })
                                )}
                              </div>
                            ) : null}

                            {billTab === "support" ? (
                              <div className="bill-tab-body">
                                <BriefStrip
                                  items={[
                                    {
                                      label: "Party",
                                      value: stanceLabel(
                                        partyStance(
                                          props.snap,
                                          props.snap.politicians[props.snap.playerPoliticianId]
                                            ?.partyId ?? null,
                                          bill.id,
                                        ),
                                      ),
                                    },
                                    {
                                      label: "Caucus",
                                      value: stanceLabel(
                                        factionStance(
                                          props.snap,
                                          props.snap.politicians[props.snap.playerPoliticianId]
                                            ?.factionId ?? null,
                                          bill.id,
                                        ),
                                      ),
                                    },
                                    ...(whip
                                      ? exactInternals
                                        ? [
                                            {
                                              label: "Whip yes",
                                              value: `${whip.likelyYes} (${whip.yesRange[0]}–${whip.yesRange[1]})`,
                                            },
                                            { label: "Uncertain", value: whip.uncertain },
                                          ]
                                        : [
                                            { label: "Outlook", value: supportOutlook },
                                            {
                                              label: "Chamber lean",
                                              value: formatWhipLean(
                                                (whip.likelyYes - whip.likelyNo) /
                                                  Math.max(
                                                    1,
                                                    whip.likelyYes + whip.likelyNo + whip.uncertain,
                                                  ),
                                              ),
                                            },
                                          ]
                                      : []),
                                    {
                                      label: "Next stage",
                                      value:
                                        bill.status === "committee"
                                          ? "Committee vote"
                                          : bill.status === "floor_scheduled"
                                            ? "Floor vote"
                                            : bill.status === "repassage_scheduled"
                                              ? "Repassage vote"
                                              : billStatusLabel(bill.status),
                                    },
                                  ]}
                                />
                                {whip && exactInternals ? (
                                  <p className="muted">
                                    Likely no {whip.likelyNo} · estimate only, not a recorded whip.
                                  </p>
                                ) : whip ? (
                                  <p className="muted">
                                    Support outlook is a political assessment, not a probability.
                                  </p>
                                ) : null}
                                {bill ? (
                                  <>
                                    <SectionDivider
                                      title="Delegation lean"
                                      hint="Predicted from the same vote engine NPCs use on the floor"
                                    />
                                    {(() => {
                                      const focusParty =
                                        props.snap.politicians[props.snap.playerPoliticianId]
                                          ?.partyId ??
                                        partyRanks[0]?.[0] ??
                                        null;
                                      const caucusIds = focusParty
                                        ? mps.filter(
                                            (memberId) =>
                                              props.snap.politicians[memberId]?.partyId ===
                                              focusParty,
                                          )
                                        : mps.slice(0, 18);
                                      const sample = caucusIds
                                        .slice()
                                        .sort((a, b) => a.localeCompare(b))
                                        .slice(0, 18)
                                        .map((memberId) => ({
                                          memberId,
                                          ...estimateMpBillLean(
                                            props.world,
                                            props.snap,
                                            bill,
                                            memberId,
                                          ),
                                        }));
                                      const playerLean = estimateMpBillLean(
                                        props.world,
                                        props.snap,
                                        bill,
                                        props.snap.playerPoliticianId,
                                      );
                                      return (
                                        <>
                                          <WhyPanel
                                            title="Why this bill for you?"
                                            summary={
                                              playerLean.lean === "likely_yes"
                                                ? "Your recorded positions and party signals lean toward support."
                                                : playerLean.lean === "likely_no"
                                                  ? "Your recorded positions and party signals lean against."
                                                  : "Signals are mixed; your vote remains yours to cast."
                                            }
                                            factors={playerLean.factors}
                                          />
                                          <p className="muted">
                                            {explainVoteQualitative({
                                              labels: playerLean.factors.map((f) =>
                                                typeof f === "string" ? f : (f.label ?? String(f)),
                                              ),
                                            })}
                                          </p>
                                          <DataTable dense headers={["Member", "Lean", "Why"]}>
                                            {sample.map((row) => (
                                              <tr key={row.memberId}>
                                                <td>
                                                  {props.onEntityNavigate ? (
                                                    <EntityLink
                                                      kind="Politician"
                                                      id={row.memberId}
                                                      label={politicianDisplayName(
                                                        props.catalog,
                                                        row.memberId,
                                                      )}
                                                      onNavigate={props.onEntityNavigate}
                                                    />
                                                  ) : (
                                                    politicianDisplayName(
                                                      props.catalog,
                                                      row.memberId,
                                                    )
                                                  )}
                                                </td>
                                                <td>
                                                  <StatusBadge
                                                    tone={
                                                      row.lean === "likely_yes"
                                                        ? "ok"
                                                        : row.lean === "likely_no"
                                                          ? "warn"
                                                          : "idle"
                                                    }
                                                  >
                                                    {mpLeanLabel(row.lean)}
                                                  </StatusBadge>
                                                </td>
                                                <td>
                                                  <WhyPanel title="Why?" factors={row.factors} />
                                                </td>
                                              </tr>
                                            ))}
                                          </DataTable>
                                        </>
                                      );
                                    })()}
                                  </>
                                ) : null}
                                <SectionDivider
                                  title="Party positions"
                                  hint="Public recommendations; members retain their own vote"
                                />
                                <DataTable dense headers={["Party", "Seats", "Position"]}>
                                  {partyRanks.map(([partyId, seats]) => (
                                    <tr key={partyId}>
                                      <td>
                                        {partyDisplayName(
                                          props.world,
                                          partyId === "none" ? null : partyId,
                                          props.snap,
                                        )}
                                      </td>
                                      <td>{seats}</td>
                                      <td>
                                        {stanceLabel(
                                          partyStance(
                                            props.snap,
                                            partyId === "none" ? null : partyId,
                                            bill.id,
                                          ),
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </DataTable>
                                <SectionDivider title="Caucus positions" />
                                <div className="bill-caucus-positions">
                                  {Object.values(props.world.factionDefinitions)
                                    .filter((definition) => counts.has(definition.partyId))
                                    .sort((a, b) => a.name.localeCompare(b.name))
                                    .map((definition) => (
                                      <EntityRow
                                        key={definition.factionId}
                                        title={definition.name}
                                        meta={partyDisplayName(
                                          props.world,
                                          definition.partyId,
                                          props.snap,
                                        )}
                                        status={
                                          <StatusBadge>
                                            {stanceLabel(
                                              factionStance(
                                                props.snap,
                                                definition.factionId,
                                                bill.id,
                                              ),
                                            )}
                                          </StatusBadge>
                                        }
                                      />
                                    ))}
                                </div>
                                <SectionDivider title="Organization positions" />
                                {Object.entries(props.snap.organizationRuntime.actors).flatMap(
                                  ([organizationId, actor]) =>
                                    actor.billPressure
                                      .filter((pressure) => pressure.billId === bill.id)
                                      .map((pressure) => ({ organizationId, pressure })),
                                ).length === 0 ? (
                                  <p className="muted">
                                    No organization has announced a position on this bill.
                                  </p>
                                ) : (
                                  Object.entries(props.snap.organizationRuntime.actors)
                                    .flatMap(([organizationId, actor]) =>
                                      actor.billPressure
                                        .filter((pressure) => pressure.billId === bill.id)
                                        .map((pressure) => ({ organizationId, pressure })),
                                    )
                                    .map(({ organizationId, pressure }) => (
                                      <EntityRow
                                        key={`${organizationId}:${pressure.billId}`}
                                        title={
                                          props.world.interestOrganizations[organizationId]?.name ??
                                          "Public organization"
                                        }
                                        status={
                                          <StatusBadge
                                            tone={pressure.stance === "support" ? "ok" : "warn"}
                                          >
                                            {pressure.stance === "support" ? "Support" : "Oppose"}
                                          </StatusBadge>
                                        }
                                      />
                                    ))
                                )}
                              </div>
                            ) : null}

                            {billTab === "procedure" ? (
                              <div className="bill-tab-body">
                                {bill.committeeVoteId ||
                                bill.floorVoteId ||
                                bill.repassageVoteId ? (
                                  <>
                                    <SectionDivider title="Recorded votes" />
                                    {[bill.committeeVoteId, bill.floorVoteId, bill.repassageVoteId]
                                      .filter((id): id is string => !!id)
                                      .map((id) => {
                                        const v =
                                          props.snap.legislatureRuntime.legislativeVotes[id];
                                        if (!v) return null;
                                        return (
                                          <EntityRow
                                            key={id}
                                            title={v.stage}
                                            meta={`Yes ${v.yes} / No ${v.no} / Abstain ${v.abstain}`}
                                            status={
                                              <StatusBadge tone={v.passed ? "ok" : "warn"}>
                                                {v.passed ? "Passed" : "Failed"}
                                              </StatusBadge>
                                            }
                                          />
                                        );
                                      })}
                                  </>
                                ) : (
                                  <p className="muted">No recorded votes yet.</p>
                                )}
                                {playerMaySetWhip ? (
                                  <div className="whip-position-controls">
                                    <SectionDivider
                                      title="Set Assembly Delegation position"
                                      hint="Party members retain their own vote; ideological caucuses are separate"
                                    />
                                    <div className="row">
                                      <button
                                        type="button"
                                        className="btn"
                                        onClick={() =>
                                          run({
                                            type: "SET_CAUCUS_BILL_POSITION",
                                            billId: bill.id,
                                            stance: "support",
                                          })
                                        }
                                      >
                                        Support
                                      </button>
                                      <button
                                        type="button"
                                        className="btn danger"
                                        onClick={() =>
                                          run({
                                            type: "SET_CAUCUS_BILL_POSITION",
                                            billId: bill.id,
                                            stance: "oppose",
                                          })
                                        }
                                      >
                                        Oppose
                                      </button>
                                      <button
                                        type="button"
                                        className="btn secondary"
                                        onClick={() =>
                                          run({
                                            type: "SET_CAUCUS_BILL_POSITION",
                                            billId: bill.id,
                                            stance: "free_vote",
                                          })
                                        }
                                      >
                                        Free vote
                                      </button>
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {billTab === "history" ? (
                              <div className="bill-tab-body">
                                <SectionDivider
                                  title="Version history"
                                  hint={`Current version ${bill.version}`}
                                />
                                <div className="bill-version-history">
                                  {bill.versionHistory
                                    .slice()
                                    .reverse()
                                    .map((version) => {
                                      const previous = bill.versionHistory.find(
                                        (candidate) => candidate.version === version.version - 1,
                                      );
                                      const beforeByProvision = new Map(
                                        (previous?.policyItems ?? []).map((item) => [
                                          item.provisionId ?? item.issueId,
                                          item,
                                        ]),
                                      );
                                      const afterByProvision = new Map(
                                        version.policyItems.map((item) => [
                                          item.provisionId ?? item.issueId,
                                          item,
                                        ]),
                                      );
                                      const changed = [
                                        ...new Set([
                                          ...beforeByProvision.keys(),
                                          ...afterByProvision.keys(),
                                        ]),
                                      ].flatMap((key) => {
                                        const before = beforeByProvision.get(key);
                                        const after = afterByProvision.get(key);
                                        const beforeLabel = before
                                          ? policyItemDisplay(props.catalog, before)
                                          : "Not included";
                                        const afterLabel = after
                                          ? policyItemDisplay(props.catalog, after)
                                          : "Removed";
                                        return beforeLabel === afterLabel
                                          ? []
                                          : [{ key, beforeLabel, afterLabel }];
                                      });
                                      return (
                                        <div
                                          key={`${bill.id}:v${version.version}`}
                                          className="bill-version-entry"
                                        >
                                          <EntityRow
                                            title={`Version ${version.version}`}
                                            meta={`${version.date} · ${version.reason === "introduced" ? "Introduced" : "Adopted amendment"}`}
                                          />
                                          {changed.length ? (
                                            <div
                                              className="bill-version-diff"
                                              aria-label={`Changes in version ${version.version}`}
                                            >
                                              {changed.map((change) => (
                                                <div
                                                  key={change.key}
                                                  className="bill-version-diff-row"
                                                >
                                                  <span>{change.beforeLabel}</span>
                                                  <strong aria-hidden="true">→</strong>
                                                  <span>{change.afterLabel}</span>
                                                </div>
                                              ))}
                                            </div>
                                          ) : version.version > 1 ? (
                                            <p className="muted">No operative provision changed.</p>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                </div>
                                {bill.cosponsorIds.length > 0 ? (
                                  <p className="muted" style={{ marginTop: "0.6rem" }}>
                                    Cosponsors:{" "}
                                    {bill.cosponsorIds
                                      .map((id) => politicianDisplayName(props.catalog, id))
                                      .join(", ")}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </>
                      ) : constitutionalAmendment ? (
                        (() => {
                          const amendment = constitutionalAmendment;
                          const threshold = amendmentThresholdFor(
                            props.world,
                            props.snap,
                            amendment,
                          );
                          const provincesNeeded = provincesRequiredForRatification(props.snap);
                          const steps = amendmentRatificationStepsRemaining(
                            amendment,
                            provincesNeeded,
                            false,
                          );
                          const recordedVote = amendment.assemblyVoteId
                            ? props.snap.legislatureRuntime.legislativeVotes[
                                amendment.assemblyVoteId
                              ]
                            : null;
                          const playerChoice =
                            amendment.assemblyVotes[props.snap.playerPoliticianId] ?? null;
                          return (
                            <>
                              <div className="row" style={{ marginBottom: "0.5rem" }}>
                                <button
                                  type="button"
                                  className="btn ghost"
                                  onClick={() => setSelectedConstitutionalId(null)}
                                >
                                  Back to legislation
                                </button>
                              </div>
                              <div
                                className="bill-inspector"
                                data-qa="constitutional-amendment-inspector"
                              >
                                <SectionDivider
                                  title={amendment.title}
                                  hint={constitutionalStatusLabel(amendment.status)}
                                  actions={
                                    <button
                                      type="button"
                                      className="btn ghost"
                                      onClick={() => setSelectedConstitutionalId(null)}
                                    >
                                      Close
                                    </button>
                                  }
                                />
                                <TabBar
                                  tabs={[
                                    { id: "overview", label: "Overview" },
                                    { id: "support", label: "Support" },
                                    { id: "procedure", label: "Procedure" },
                                    { id: "history", label: "History" },
                                  ]}
                                  value={constitutionalTab}
                                  onChange={setConstitutionalTab}
                                />

                                {constitutionalTab === "overview" ? (
                                  <div className="bill-tab-body">
                                    <BriefStrip
                                      items={[
                                        {
                                          label: "Status",
                                          value: constitutionalStatusLabel(amendment.status),
                                        },
                                        {
                                          label: "Sponsor",
                                          value: politicianDisplayName(
                                            props.catalog,
                                            amendment.sponsorId,
                                          ),
                                        },
                                        {
                                          label: "Article",
                                          value: amendmentArticleSummary(amendment),
                                        },
                                        {
                                          label: "Threshold",
                                          value: threshold.label,
                                        },
                                      ]}
                                    />
                                    <p>{amendment.summary}</p>
                                    {amendment.currentText || amendment.proposedText ? (
                                      <div className="constitutional-redline">
                                        <div>
                                          <span>Current</span>
                                          <del>{amendment.currentText ?? "—"}</del>
                                        </div>
                                        <div>
                                          <span>Proposed</span>
                                          <ins>{amendment.proposedText ?? "—"}</ins>
                                        </div>
                                      </div>
                                    ) : null}
                                    <SectionDivider
                                      title="Remaining steps"
                                      hint="Special constitutional procedure after the Assembly vote"
                                    />
                                    {steps.length === 0 ? (
                                      <p className="muted">No further steps.</p>
                                    ) : (
                                      <ul className="muted">
                                        {steps.map((step) => (
                                          <li key={step}>{step}</li>
                                        ))}
                                      </ul>
                                    )}
                                    {mp && amendment.status === "proposed" && !playerChoice ? (
                                      <div className="row" style={{ marginTop: "0.75rem" }}>
                                        <button
                                          type="button"
                                          className="btn"
                                          onClick={() =>
                                            run({
                                              type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                                              amendmentId: amendment.id,
                                              choice: "yes",
                                            })
                                          }
                                        >
                                          Aye
                                        </button>
                                        <button
                                          type="button"
                                          className="btn secondary"
                                          onClick={() =>
                                            run({
                                              type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                                              amendmentId: amendment.id,
                                              choice: "no",
                                            })
                                          }
                                        >
                                          Nay
                                        </button>
                                        <button
                                          type="button"
                                          className="btn quiet"
                                          onClick={() =>
                                            run({
                                              type: "CAST_CONSTITUTIONAL_AMENDMENT_VOTE",
                                              amendmentId: amendment.id,
                                              choice: "abstain",
                                            })
                                          }
                                        >
                                          Abstain
                                        </button>
                                      </div>
                                    ) : playerChoice ? (
                                      <p className="muted">
                                        Your recorded vote:{" "}
                                        {playerChoice === "yes"
                                          ? "Aye"
                                          : playerChoice === "no"
                                            ? "Nay"
                                            : "Abstain"}
                                      </p>
                                    ) : null}
                                  </div>
                                ) : null}

                                {constitutionalTab === "support" ? (
                                  <div className="bill-tab-body">
                                    <BriefStrip
                                      items={[
                                        {
                                          label: "Party",
                                          value: stanceLabel(
                                            partyStance(
                                              props.snap,
                                              props.snap.politicians[props.snap.playerPoliticianId]
                                                ?.partyId ?? null,
                                              amendment.id,
                                            ),
                                          ),
                                        },
                                        ...(whip
                                          ? exactInternals
                                            ? [
                                                {
                                                  label: "Whip yes",
                                                  value: `${whip.likelyYes} (${whip.yesRange[0]}–${whip.yesRange[1]})`,
                                                },
                                                { label: "Uncertain", value: whip.uncertain },
                                              ]
                                            : [
                                                { label: "Outlook", value: supportOutlook },
                                                {
                                                  label: "Chamber lean",
                                                  value: formatWhipLean(
                                                    (whip.likelyYes - whip.likelyNo) /
                                                      Math.max(
                                                        1,
                                                        whip.likelyYes +
                                                          whip.likelyNo +
                                                          whip.uncertain,
                                                      ),
                                                  ),
                                                },
                                              ]
                                          : []),
                                        {
                                          label: "Threshold",
                                          value: threshold.label,
                                        },
                                      ]}
                                    />
                                    <SectionDivider
                                      title="Party positions"
                                      hint="Public recommendations; members retain their own vote"
                                    />
                                    <DataTable dense headers={["Party", "Seats", "Position"]}>
                                      {partyRanks.map(([partyId, seats]) => (
                                        <tr key={partyId}>
                                          <td>
                                            {partyDisplayName(
                                              props.world,
                                              partyId === "none" ? null : partyId,
                                              props.snap,
                                            )}
                                          </td>
                                          <td>{seats}</td>
                                          <td>
                                            {stanceLabel(
                                              partyStance(
                                                props.snap,
                                                partyId === "none" ? null : partyId,
                                                amendment.id,
                                              ),
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </DataTable>
                                  </div>
                                ) : null}

                                {constitutionalTab === "procedure" ? (
                                  <div className="bill-tab-body">
                                    {recordedVote ? (
                                      <EntityRow
                                        title="Assembly roll call"
                                        meta={`Yes ${recordedVote.yes} / No ${recordedVote.no} / Abstain ${recordedVote.abstain} · need ${threshold.label}`}
                                        status={
                                          <StatusBadge tone={recordedVote.passed ? "ok" : "warn"}>
                                            {recordedVote.passed ? "Passed" : "Failed"}
                                          </StatusBadge>
                                        }
                                        onClick={() => {
                                          setSelectedVoteId(recordedVote.id);
                                          setLegislationSubTab("votes");
                                        }}
                                      />
                                    ) : (
                                      <p className="muted">
                                        Assembly roll call has not been taken yet. Threshold{" "}
                                        {threshold.label}.
                                      </p>
                                    )}
                                    {playerMaySetWhip && amendment.status === "proposed" ? (
                                      <div className="whip-position-controls">
                                        <SectionDivider
                                          title="Set Assembly Delegation position"
                                          hint="Same whip desk as ordinary bills; members retain their own vote"
                                        />
                                        <div className="row">
                                          <button
                                            type="button"
                                            className="btn"
                                            onClick={() =>
                                              run({
                                                type: "SET_CAUCUS_BILL_POSITION",
                                                billId: amendment.id,
                                                stance: "support",
                                              })
                                            }
                                          >
                                            Support
                                          </button>
                                          <button
                                            type="button"
                                            className="btn danger"
                                            onClick={() =>
                                              run({
                                                type: "SET_CAUCUS_BILL_POSITION",
                                                billId: amendment.id,
                                                stance: "oppose",
                                              })
                                            }
                                          >
                                            Oppose
                                          </button>
                                          <button
                                            type="button"
                                            className="btn secondary"
                                            onClick={() =>
                                              run({
                                                type: "SET_CAUCUS_BILL_POSITION",
                                                billId: amendment.id,
                                                stance: "free_vote",
                                              })
                                            }
                                          >
                                            Free vote
                                          </button>
                                        </div>
                                      </div>
                                    ) : null}
                                    {(amendment.status === "ratifying" ||
                                      amendment.status === "ratified") && (
                                      <>
                                        <SectionDivider title="Provincial ratification" />
                                        <p className="muted">
                                          {amendment.ratifiedProvinceIds.length} ratified ·{" "}
                                          {amendment.rejectedProvinceIds.length} rejected · need{" "}
                                          {provincesNeeded} of 21
                                        </p>
                                      </>
                                    )}
                                  </div>
                                ) : null}

                                {constitutionalTab === "history" ? (
                                  <div className="bill-tab-body">
                                    <BriefStrip
                                      items={[
                                        {
                                          label: "Proposed",
                                          value: amendment.proposedDate,
                                        },
                                        {
                                          label: "Assembly yes",
                                          value: amendment.assemblyYes || "—",
                                        },
                                        {
                                          label: "Enacted",
                                          value: amendment.enactedDate ?? "—",
                                        },
                                      ]}
                                    />
                                    {recordedVote ? (
                                      <p className="muted">
                                        Roll call {recordedVote.id} on {recordedVote.date}: Yes{" "}
                                        {recordedVote.yes} / No {recordedVote.no} / Abstain{" "}
                                        {recordedVote.abstain}.
                                      </p>
                                    ) : (
                                      <p className="muted">No Assembly roll call archived yet.</p>
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            </>
                          );
                        })()
                      ) : (
                        <EmptyState>
                          Select a bill or constitutional amendment to open the chamber workspace.
                        </EmptyState>
                      )}
                    </div>
                  </div>
                ) : null}

                {legislationSubTab === "introduce" && mp && assemblyTab === "legislation" ? (
                  <>
                    <SectionDivider
                      title="Draft legislation"
                      hint="Add concrete proposals that change current law"
                      actions={<StatusBadge>{draftProvisions.length}/8 provisions</StatusBadge>}
                    />
                    {draftProvisions.map((draft, index) => {
                      const { definition, options, currentLabel, controlHint } = provisionChoices(
                        props.snap,
                        draft.provisionId,
                      );
                      const selected =
                        definition.options.find((o) => o.id === draft.optionId) ??
                        definition.options.find((o) => !o.founding) ??
                        definition.options[0]!;
                      return (
                        <div key={`${index}-${draft.provisionId}`}>
                          <label className="draft-category">
                            Policy category
                            <select
                              value={definition.id}
                              onChange={(event) => {
                                const nextId = event.target.value;
                                setDraftProvisions((rows) =>
                                  rows.map((row, rowIndex) =>
                                    rowIndex === index
                                      ? {
                                          provisionId: nextId,
                                          optionId: defaultProvisionOptionId(nextId),
                                        }
                                      : row,
                                  ),
                                );
                                setDraftLawAction(null);
                                setDraftTargetLawId(null);
                              }}
                            >
                              {LEGISLATIVE_PROVISIONS.map((candidate) => (
                                <option
                                  key={candidate.id}
                                  value={candidate.id}
                                  disabled={draftProvisions.some(
                                    (row, rowIndex) =>
                                      rowIndex !== index && row.provisionId === candidate.id,
                                  )}
                                >
                                  {candidate.category}
                                </option>
                              ))}
                            </select>
                          </label>
                          <PolicyChoiceGroup
                            title={definition.category}
                            currentLabel={currentLabel}
                            options={options}
                            selectedId={draft.optionId}
                            controlHint={controlHint ?? null}
                            onSelect={(optionId) =>
                              setDraftProvisions((rows) =>
                                rows.map((row, rowIndex) =>
                                  rowIndex === index ? { ...row, optionId } : row,
                                ),
                              )
                            }
                            details={
                              <>
                                <p>{selected.change}</p>
                                {draftProvisions.length > 1 ? (
                                  <button
                                    className="btn ghost"
                                    type="button"
                                    onClick={() =>
                                      setDraftProvisions((rows) =>
                                        rows.filter((_, rowIndex) => rowIndex !== index),
                                      )
                                    }
                                  >
                                    Remove provision
                                  </button>
                                ) : null}
                              </>
                            }
                          />
                        </div>
                      );
                    })}
                    {draftProvisions.length < 8 ? (
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => {
                          const next = LEGISLATIVE_PROVISIONS.find(
                            (definition) =>
                              !draftProvisions.some((row) => row.provisionId === definition.id),
                          );
                          if (next) {
                            setDraftProvisions((rows) => [
                              ...rows,
                              { provisionId: next.id, optionId: defaultProvisionOptionId(next.id) },
                            ]);
                          }
                        }}
                      >
                        Add provision
                      </button>
                    ) : null}
                    <div className="bill-copy-fields">
                      <input
                        className="search"
                        placeholder="Optional title — a formal title will be generated"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                      <input
                        className="search"
                        placeholder="Optional sponsor statement"
                        value={summary}
                        onChange={(e) => setSummary(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn"
                      style={{ marginTop: "0.5rem" }}
                      disabled={
                        draftItems.length < 1 ||
                        new Set(draftProvisions.map((row) => row.provisionId)).size !==
                          draftProvisions.length
                      }
                      onClick={() => {
                        const r = props.sim.executeCommand({
                          type: "INTRODUCE_BILL",
                          title: title.trim(),
                          summary: summary.trim(),
                          policyItems: draftItems,
                          ...(draftLawAction ? { lawAction: draftLawAction } : {}),
                          ...(draftTargetLawId ? { targetLawId: draftTargetLawId } : {}),
                        });
                        if (props.report(r) && r.ok) {
                          setTitle("");
                          setSummary("");
                          setDraftLawAction(null);
                          setDraftTargetLawId(null);
                        }
                        props.onDone();
                      }}
                    >
                      Introduce
                    </button>
                  </>
                ) : null}

                {legislationSubTab === "votes" && assemblyTab === "legislation" ? (
                  <>
                    <SectionDivider title="Completed votes" />
                    <DataTable headers={["Bill", "Stage", "Result"]} dense>
                      {votes.slice(0, 30).map((v) => {
                        const parent = props.snap.legislatureRuntime.bills[v.billId];
                        const metaTitle =
                          typeof v.metadata?.displayTitle === "string"
                            ? v.metadata.displayTitle
                            : typeof v.metadata?.title === "string" &&
                                v.metadata?.kind === "treaty_ratification"
                              ? `Treaty ratification: ${v.metadata.title}`
                              : null;
                        const stageLabel =
                          v.metadata?.kind === "treaty_ratification"
                            ? "Treaty ratification"
                            : v.metadata?.kind === "constitutional_amendment"
                              ? "Constitutional amendment"
                              : v.stage;
                        return (
                          <tr
                            key={v.id}
                            className={selectedVoteId === v.id ? "selected" : undefined}
                            onClick={() => setSelectedVoteId(v.id)}
                          >
                            <td>{parent?.title ?? metaTitle ?? v.billId}</td>
                            <td>{stageLabel}</td>
                            <td>
                              {v.passed ? "Passed" : "Failed"} · Yes {v.yes} / No {v.no} / Abstain{" "}
                              {v.abstain}
                            </td>
                          </tr>
                        );
                      })}
                    </DataTable>
                    {selectedVoteId &&
                    props.snap.legislatureRuntime.legislativeVotes[selectedVoteId]
                      ? (() => {
                          const selectedVote =
                            props.snap.legislatureRuntime.legislativeVotes[selectedVoteId]!;
                          const rows = Object.entries(selectedVote.votes)
                            .filter(
                              ([, choice]) => rollCallFilter === "all" || choice === rollCallFilter,
                            )
                            .sort((a, b) =>
                              politicianDisplayName(props.catalog, a[0]).localeCompare(
                                politicianDisplayName(props.catalog, b[0]),
                              ),
                            );
                          const breakdown = new Map<
                            string,
                            { yes: number; no: number; abstain: number }
                          >();
                          for (const [memberId, choice] of Object.entries(selectedVote.votes)) {
                            const partyId = selectedVote.partyIdsAtVote?.[memberId] ?? "unrecorded";
                            const count = breakdown.get(partyId) ?? { yes: 0, no: 0, abstain: 0 };
                            count[choice] += 1;
                            breakdown.set(partyId, count);
                          }
                          return (
                            <div className="roll-call-panel">
                              <SectionDivider
                                title="Roll Call"
                                hint={`${selectedVote.yes} Aye · ${selectedVote.no} Nay · ${selectedVote.abstain} Abstain`}
                              />
                              <div className="roll-call-breakdown">
                                {[...breakdown.entries()]
                                  .sort(
                                    (a, b) =>
                                      b[1].yes +
                                      b[1].no +
                                      b[1].abstain -
                                      (a[1].yes + a[1].no + a[1].abstain),
                                  )
                                  .map(([partyId, count]) => (
                                    <span key={partyId}>
                                      <strong>
                                        {partyId === "unrecorded"
                                          ? "Affiliation not archived"
                                          : partyDisplayName(
                                              props.world,
                                              partyId === "none" ? null : partyId,
                                              props.snap,
                                            )}
                                      </strong>{" "}
                                      {count.yes} Aye · {count.no} Nay · {count.abstain} Abstain
                                    </span>
                                  ))}
                              </div>
                              <div className="map-scale-switch" aria-label="Filter roll call">
                                {(["all", "yes", "no", "abstain"] as const).map((choice) => (
                                  <button
                                    type="button"
                                    key={choice}
                                    className={rollCallFilter === choice ? "active" : ""}
                                    onClick={() => setRollCallFilter(choice)}
                                  >
                                    {choice === "yes"
                                      ? "Aye"
                                      : choice === "no"
                                        ? "Nay"
                                        : choice[0]!.toUpperCase() + choice.slice(1)}
                                  </button>
                                ))}
                              </div>
                              <div className="roll-call-scroll">
                                <DataTable dense headers={["Member", "Party", "Caucus", "Vote"]}>
                                  {rows.map(([memberId, choice]) => {
                                    const historicalParty = selectedVote.partyIdsAtVote?.[memberId];
                                    const historicalFaction =
                                      selectedVote.factionIdsAtVote?.[memberId];
                                    return (
                                      <tr
                                        key={memberId}
                                        onClick={() => setSelectedMember(memberId)}
                                      >
                                        <td>
                                          <button type="button" className="link-button">
                                            {politicianDisplayName(props.catalog, memberId)}
                                          </button>
                                        </td>
                                        <td>
                                          {historicalParty === undefined
                                            ? "Not archived"
                                            : partyDisplayName(
                                                props.world,
                                                historicalParty,
                                                props.snap,
                                              )}
                                        </td>
                                        <td>
                                          {historicalFaction === undefined
                                            ? "Not archived"
                                            : historicalFaction
                                              ? (props.world.factionDefinitions[historicalFaction]
                                                  ?.name ?? "Former caucus")
                                              : "—"}
                                        </td>
                                        <td>
                                          {choice === "yes"
                                            ? "Aye"
                                            : choice === "no"
                                              ? "Nay"
                                              : "Abstain"}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </DataTable>
                              </div>
                            </div>
                          );
                        })()
                      : null}
                  </>
                ) : null}
                {legislationSubTab === "statutes" && assemblyTab === "legislation" ? (
                  <>
                    <ConstitutionBrowser
                      world={props.world}
                      snap={props.snap}
                      sim={props.sim}
                      mp={Boolean(mp)}
                      report={props.report}
                    />

                    <SectionDivider
                      title="Constitutional rule history"
                      hint="Founding values and adopted operational amendments"
                    />
                    <div className="constitution-history-list">
                      {Object.values(props.snap.provincialRuntime.constitutionalRules)
                        .sort((a, b) => a.label.localeCompare(b.label))
                        .map((rule) => {
                          const original = ORIGINAL_CONSTITUTIONAL_VALUES[rule.id];
                          const amendments = Object.values(
                            props.snap.provincialRuntime.constitutionalAmendments,
                          )
                            .filter(
                              (amendment) =>
                                amendment.ruleId === rule.id && amendment.status === "ratified",
                            )
                            .sort(
                              (a, b) =>
                                a.proposedDate.localeCompare(b.proposedDate) ||
                                a.id.localeCompare(b.id),
                            );
                          const formatValue = (value: number) =>
                            rule.unit === "fraction"
                              ? `${Math.round(value * 100)}%`
                              : `${value} ${rule.unit}`;
                          return (
                            <article
                              key={`${rule.id}:history`}
                              className="constitution-history-row"
                            >
                              <strong>{rule.label}</strong>
                              <div className="constitution-history-chain">
                                <span>Founding: {formatValue(original)}</span>
                                {amendments.map((amendment) => (
                                  <span key={amendment.id}>
                                    → {amendment.title}:{" "}
                                    {amendment.proposedValue == null
                                      ? "text amended"
                                      : formatValue(amendment.proposedValue)}{" "}
                                    ({amendment.enactedDate ?? amendment.proposedDate})
                                  </span>
                                ))}
                                {amendments.length === 0 ? (
                                  <span>→ Current rule unchanged</span>
                                ) : (
                                  <span>→ Current: {formatValue(rule.value)}</span>
                                )}
                              </div>
                            </article>
                          );
                        })}
                    </div>

                    <SectionDivider
                      title="Current statutory position"
                      hint="Browse by policy area or review enacted Acts"
                    />
                    <div className="lawbook-browse-toolbar">
                      <div
                        className="map-scale-switch"
                        role="tablist"
                        aria-label="Lawbook browse mode"
                      >
                        <button
                          type="button"
                          className={lawbookMode === "provisions" ? "active" : ""}
                          onClick={() => setLawbookMode("provisions")}
                        >
                          Policy areas
                        </button>
                        <button
                          type="button"
                          className={lawbookMode === "acts" ? "active" : ""}
                          onClick={() => setLawbookMode("acts")}
                        >
                          Acts
                        </button>
                      </div>
                      <input
                        className="search lawbook-search"
                        value={lawQuery}
                        onChange={(event) => setLawQuery(event.target.value)}
                        placeholder={
                          lawbookMode === "provisions"
                            ? "Search policy category or operative rule"
                            : "Search enacted Act title or provisions"
                        }
                      />
                    </div>
                    {lawbookMode === "provisions" ? (
                      <>
                        <div
                          className="lawbook-area-chips"
                          role="group"
                          aria-label="Policy area filters"
                        >
                          <button
                            type="button"
                            className={!lawbookArea ? "active" : ""}
                            onClick={() => setLawbookArea("")}
                          >
                            All areas
                          </button>
                          {POLICY_AREAS.map((area) => (
                            <button
                              type="button"
                              key={area}
                              className={lawbookArea === area ? "active" : ""}
                              onClick={() => setLawbookArea(area)}
                            >
                              {area}
                            </button>
                          ))}
                        </div>
                        <div className="current-law-grid">
                          {LEGISLATIVE_PROVISIONS.filter((definition) => {
                            const option = currentProvisionOption(props.snap, definition.id);
                            const query = lawQuery.trim().toLowerCase();
                            if (lawbookArea && definition.category !== lawbookArea) return false;
                            return (
                              !query ||
                              `${definition.category} ${option?.label ?? ""} ${option?.change ?? ""}`
                                .toLowerCase()
                                .includes(query)
                            );
                          })
                            .slice(0, 50)
                            .map((definition) => {
                              const option = currentProvisionOption(props.snap, definition.id);
                              const source = currentLawSource(props.snap, definition.id);
                              const history = provisionHistory(props.snap, definition.id);
                              const sourceLaw = source.lawId
                                ? props.snap.legislatureRuntime.enactedLaws[source.lawId]
                                : null;
                              return (
                                <article key={definition.id} className="current-law-row">
                                  <div className="kicker">{definition.category}</div>
                                  <strong>{option?.label ?? "No operative rule recorded"}</strong>
                                  {option?.change ? <p className="muted">{option.change}</p> : null}
                                  <div className="current-law-source">
                                    {source.founding || !sourceLaw ? (
                                      <span>Source Act: Founding statutory position</span>
                                    ) : (
                                      <span>
                                        Source Act: {source.lawTitle} · {source.enactedDate}
                                      </span>
                                    )}
                                    {source.previousOptionLabel ? (
                                      <span className="muted">
                                        Prior rule: {source.previousOptionLabel}
                                      </span>
                                    ) : null}
                                    {history.length > 0 ? (
                                      <span className="muted">
                                        History:{" "}
                                        {history
                                          .map((entry) => {
                                            const law =
                                              props.snap.legislatureRuntime.enactedLaws[
                                                entry.lawId
                                              ];
                                            const opt = legislativeProvision(
                                              definition.id,
                                            )?.options.find((row) => row.id === entry.optionId);
                                            return `${law?.title ?? entry.lawId} → ${opt?.label ?? entry.optionId}`;
                                          })
                                          .join(" · ")}
                                      </span>
                                    ) : (
                                      <span className="muted">History: founding baseline only</span>
                                    )}
                                    {sourceLaw ? (
                                      <button
                                        type="button"
                                        className="link-button"
                                        onClick={() => {
                                          setAssemblyTab("overview");
                                          selectBill(sourceLaw.billId);
                                          setBillTab("procedure");
                                        }}
                                      >
                                        Open act history
                                      </button>
                                    ) : null}
                                  </div>
                                  {mp && sourceLaw?.operative ? (
                                    <div className="lawbook-row-actions row">
                                      <button
                                        type="button"
                                        className="btn ghost"
                                        onClick={() => preloadLawDraft(sourceLaw, "amend")}
                                      >
                                        Amend
                                      </button>
                                      <button
                                        type="button"
                                        className="btn ghost"
                                        onClick={() => preloadLawDraft(sourceLaw, "replace")}
                                      >
                                        Replace
                                      </button>
                                      <button
                                        type="button"
                                        className="btn ghost"
                                        onClick={() => preloadLawDraft(sourceLaw, "repeal")}
                                      >
                                        Repeal
                                      </button>
                                    </div>
                                  ) : null}
                                </article>
                              );
                            })}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="lawbook-act-list">
                          {enactedLaws
                            .filter((law) => !lawbookActId || law.id === lawbookActId)
                            .slice(0, 40)
                            .map((law) => (
                              <button
                                type="button"
                                key={law.id}
                                className={`lawbook-act-pick${lawbookActId === law.id ? " active" : ""}`}
                                onClick={() =>
                                  setLawbookActId((current) => (current === law.id ? "" : law.id))
                                }
                              >
                                <strong>{law.title}</strong>
                                <span>
                                  {law.enactedDate} · {law.policyItems.length} provision
                                  {law.policyItems.length === 1 ? "" : "s"}
                                </span>
                              </button>
                            ))}
                        </div>
                        {(lawbookActId
                          ? enactedLaws.filter((law) => law.id === lawbookActId)
                          : enactedLaws.slice(0, 30)
                        ).map((law) => (
                          <article key={`act:${law.id}`} className="statute-row lawbook-act-detail">
                            <div>
                              <strong>{law.title}</strong>
                              <div className="muted">
                                Enacted {law.enactedDate} · Sponsor{" "}
                                {politicianDisplayName(props.catalog, law.sponsorId)}
                              </div>
                              {(() => {
                                const impl = props.snap.governingRuntime?.implementations?.[law.id];
                                if (!impl) return null;
                                const statusLabel = impl.status.replaceAll("_", " ");
                                return (
                                  <div className="muted">
                                    Implementation: {statusLabel}
                                    {` · ${impl.departmentId}`}
                                    {" · "}
                                    {Math.round(impl.progress * 100)}%
                                    {impl.posture !== "standard" ? ` · ${impl.posture}` : ""}
                                  </div>
                                );
                              })()}
                              <div className="muted">
                                {law.policyItems
                                  .map((item) => policyItemDisplay(props.catalog, item))
                                  .join("; ")}
                              </div>
                              {/* Cross-link: court cases challenging this act */}
                              {Object.values(props.snap.constitutionalRuntime.courtCases).filter(
                                (cc) => cc.challengedId === law.id && cc.challengedKind === "law",
                              ).length > 0 ? (
                                <div className="cross-link-row muted">
                                  <span className="cross-link-icon">Ã¢Å¡â€“</span>
                                  {
                                    Object.values(
                                      props.snap.constitutionalRuntime.courtCases,
                                    ).filter(
                                      (cc) =>
                                        cc.challengedId === law.id && cc.challengedKind === "law",
                                    ).length
                                  }{" "}
                                  court case(s) reference this Act
                                </div>
                              ) : null}
                            </div>
                            <div className="lawbook-act-side">
                              <StatusBadge tone={law.operative ? "ok" : "warn"}>
                                {law.operative ? "Operative" : "Invalidated"}
                              </StatusBadge>
                              {mp && law.operative ? (
                                <div className="lawbook-row-actions row">
                                  <button
                                    type="button"
                                    className="btn ghost"
                                    onClick={() => preloadLawDraft(law, "amend")}
                                  >
                                    Amend
                                  </button>
                                  <button
                                    type="button"
                                    className="btn ghost"
                                    onClick={() => preloadLawDraft(law, "replace")}
                                  >
                                    Replace
                                  </button>
                                  <button
                                    type="button"
                                    className="btn ghost"
                                    onClick={() => preloadLawDraft(law, "repeal")}
                                  >
                                    Repeal
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </article>
                        ))}
                      </>
                    )}

                    <SectionDivider
                      title="Statute book archive"
                      hint={`${Object.keys(props.snap.legislatureRuntime.enactedLaws).length} enacted laws`}
                    />
                    {enactedLaws.length === 0 ? (
                      <p className="muted">No enacted law matches this search.</p>
                    ) : null}
                    {lawbookMode === "provisions"
                      ? enactedLaws.slice(0, 15).map((law) => (
                          <article key={law.id} className="statute-row">
                            <div>
                              <strong>{law.title}</strong>
                              <div className="muted">
                                Enacted {law.enactedDate} · Sponsor{" "}
                                {politicianDisplayName(props.catalog, law.sponsorId)}
                              </div>
                              <div className="muted">
                                {law.policyItems
                                  .map((item) => policyItemDisplay(props.catalog, item))
                                  .join("; ")}
                              </div>
                            </div>
                            <StatusBadge tone={law.operative ? "ok" : "warn"}>
                              {law.operative ? "Operative" : "Invalidated"}
                            </StatusBadge>
                          </article>
                        ))
                      : null}
                    {lawbookMode === "provisions" && enactedLaws.length > 15 ? (
                      <p className="muted">
                        Switch to Acts browse for amend / replace / repeal shortcuts on full
                        measures.
                      </p>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}

            {assemblyTab === "committees" ? (
              <div data-qa="committees-panel">
                <>
                  <SectionDivider title="Committees" />
                  {Object.values(props.snap.legislatureRuntime.committees).length === 0 ? (
                    <EmptyState>No Assembly committees are constituted in this save.</EmptyState>
                  ) : (
                    Object.values(props.snap.legislatureRuntime.committees).map((c) => (
                      <EntityRow
                        key={c.id}
                        title={committeeDisplayName(c.id)}
                        meta={`${c.memberIds.length} members · Chair ${c.chairId ? politicianDisplayName(props.catalog, c.chairId) : "vacant"}`}
                        selected={c.id === activeCommitteeId}
                        onClick={() => setSelectedCommitteeId(c.id)}
                      />
                    ))
                  )}
                  {selectedCommittee ? (
                    <>
                      <SectionDivider
                        title={committeeDisplayName(selectedCommittee.id)}
                        hint={`Chair · ${selectedCommittee.chairId ? politicianDisplayName(props.catalog, selectedCommittee.chairId) : "Vacant"}`}
                      />
                      <div className="committee-composition-strip">
                        {[
                          ...selectedCommittee.memberIds
                            .reduce((map, memberId) => {
                              const partyId = props.snap.politicians[memberId]?.partyId ?? "none";
                              map.set(partyId, (map.get(partyId) ?? 0) + 1);
                              return map;
                            }, new Map<string, number>())
                            .entries(),
                        ]
                          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                          .map(([partyId, seats]) => (
                            <span key={partyId}>
                              <i
                                className="party-dot"
                                style={{
                                  background: partyColor(
                                    props.world,
                                    partyId === "none" ? null : partyId,
                                  ),
                                }}
                              />
                              {partyDisplayName(
                                props.world,
                                partyId === "none" ? null : partyId,
                                props.snap,
                              )}{" "}
                              {seats}
                            </span>
                          ))}
                      </div>
                      <div className="roll-call-scroll">
                        <DataTable dense headers={["Member", "Party", "Caucus"]}>
                          {selectedCommittee.memberIds.map((memberId) => (
                            <tr key={memberId} onClick={() => setSelectedMember(memberId)}>
                              <td>
                                <button type="button" className="link-button">
                                  {politicianDisplayName(props.catalog, memberId)}
                                </button>
                                {memberId === selectedCommittee.chairId ? " · Chair" : ""}
                              </td>
                              <td>
                                {partyDisplayName(
                                  props.world,
                                  props.snap.politicians[memberId]?.partyId ?? null,
                                  props.snap,
                                )}
                              </td>
                              <td>
                                {props.snap.politicians[memberId]?.factionId
                                  ? (props.world.factionDefinitions[
                                      props.snap.politicians[memberId]!.factionId!
                                    ]?.name ?? "—")
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </DataTable>
                      </div>
                      <SectionDivider title="Pending bills" />
                      {allBills.filter(
                        (candidate) =>
                          candidate.assignedCommitteeId === selectedCommittee.id &&
                          ["introduced", "committee"].includes(candidate.status),
                      ).length === 0 ? (
                        <p className="muted">No bill is presently pending.</p>
                      ) : (
                        allBills
                          .filter(
                            (candidate) =>
                              candidate.assignedCommitteeId === selectedCommittee.id &&
                              ["introduced", "committee"].includes(candidate.status),
                          )
                          .map((candidate) => (
                            <EntityRow
                              key={candidate.id}
                              title={candidate.title}
                              meta={billStatusLabel(candidate.status)}
                              onClick={() => selectBill(candidate.id)}
                            />
                          ))
                      )}
                      <SectionDivider title="Recent committee votes" />
                      {votes.filter((vote) => vote.committeeId === selectedCommittee.id).length ===
                      0 ? (
                        <p className="muted">No committee roll call has been recorded.</p>
                      ) : (
                        <DataTable dense headers={["Date", "Measure", "Result"]}>
                          {votes
                            .filter((vote) => vote.committeeId === selectedCommittee.id)
                            .slice(0, 12)
                            .map((vote) => (
                              <tr
                                key={vote.id}
                                onClick={() => {
                                  setSelectedVoteId(vote.id);
                                  setAssemblyTab("legislation");
                                  setLegislationSubTab("votes");
                                }}
                              >
                                <td>{vote.date}</td>
                                <td>
                                  {props.snap.legislatureRuntime.bills[vote.billId]?.title ??
                                    "Assembly matter"}
                                </td>
                                <td>
                                  {vote.yes}–{vote.no} · {vote.abstain} abstain
                                </td>
                              </tr>
                            ))}
                        </DataTable>
                      )}
                    </>
                  ) : null}
                </>
              </div>
            ) : null}

            {assemblyTab === "delegation" ? (
              <div
                data-qa="whip-desk"
                data-tutorial="whip-desk"
                className="whip-desk-final negotiation-workspace"
              >
                <SectionDivider
                  title="Whip desk"
                  hint="Political vote management — caucus position, strength, and persuasion"
                />
                {!playerMaySetWhip && !playerIsWhip ? (
                  <EmptyState>
                    Floor leader or whip authority is required for whip controls.
                  </EmptyState>
                ) : null}
                <BriefStrip
                  items={[
                    {
                      label: "Floor leader",
                      value: playerCaucusLeadership?.floorLeaderId
                        ? politicianDisplayName(props.catalog, playerCaucusLeadership.floorLeaderId)
                        : "—",
                    },
                    {
                      label: "Whip",
                      value: playerCaucusLeadership?.whipId
                        ? politicianDisplayName(props.catalog, playerCaucusLeadership.whipId)
                        : "—",
                    },
                    {
                      label: "Selected matter",
                      value: bill
                        ? bill.title
                        : constitutionalAmendment
                          ? constitutionalAmendment.title
                          : "None selected",
                    },
                  ]}
                />
                {!whipSubjectId ? (
                  <p className="muted">
                    Select a bill or constitutional amendment in Legislation to set whip strength
                    and persuasion targets. Constitutional amendments use this same Assembly vote
                    path.
                  </p>
                ) : (
                  <>
                    <dl className="dossier-facts compact">
                      <div>
                        <dt>Party position</dt>
                        <dd>
                          {stanceLabel(
                            partyStance(
                              props.snap,
                              playerParty === "none" ? null : playerParty,
                              whipSubjectId,
                            ),
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>Whip strength</dt>
                        <dd>
                          {(
                            playerCaucusLeadership?.whipStrengths?.[whipSubjectId] ?? "free"
                          ).replaceAll("_", " ")}
                        </dd>
                      </div>
                      <div>
                        <dt>Support outlook</dt>
                        <dd>
                          {exactInternals && whip
                            ? `Yes ${whip.likelyYes} · No ${whip.likelyNo} · Unc ${whip.uncertain}`
                            : supportOutlook}
                        </dd>
                      </div>
                    </dl>
                    {playerMaySetWhip ? (
                      <>
                        <SectionDivider title="Set caucus position" />
                        <div className="row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn"
                            onClick={() =>
                              run({
                                type: "SET_CAUCUS_BILL_POSITION",
                                billId: whipSubjectId,
                                stance: "support",
                              })
                            }
                          >
                            Support
                          </button>
                          <button
                            type="button"
                            className="btn danger"
                            onClick={() =>
                              run({
                                type: "SET_CAUCUS_BILL_POSITION",
                                billId: whipSubjectId,
                                stance: "oppose",
                              })
                            }
                          >
                            Oppose
                          </button>
                          <button
                            type="button"
                            className="btn secondary"
                            onClick={() =>
                              run({
                                type: "SET_CAUCUS_BILL_POSITION",
                                billId: whipSubjectId,
                                stance: "free_vote",
                              })
                            }
                          >
                            Free vote
                          </button>
                        </div>
                        <SectionDivider title="Whip strength" />
                        <div className="row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
                          {WHIP_STRENGTHS.map((strength: WhipStrength) => (
                            <button
                              key={strength}
                              type="button"
                              className="btn secondary"
                              onClick={() =>
                                run({
                                  type: "SET_WHIP_STRENGTH",
                                  partyId: playerParty,
                                  billId: whipSubjectId,
                                  strength,
                                })
                              }
                            >
                              {strength.replaceAll("_", " ")}
                            </button>
                          ))}
                        </div>
                        <SectionDivider title="Persuade member" />
                        <div className="row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
                          <select
                            value={
                              persuadeTargetId ||
                              mps.find(
                                (id) =>
                                  props.snap.politicians[id]?.partyId === playerParty &&
                                  id !== props.snap.playerPoliticianId,
                              ) ||
                              ""
                            }
                            onChange={(e) => setPersuadeTargetId(e.target.value)}
                          >
                            {mps
                              .filter(
                                (id) =>
                                  props.snap.politicians[id]?.partyId === playerParty &&
                                  id !== props.snap.playerPoliticianId,
                              )
                              .map((id) => (
                                <option key={id} value={id}>
                                  {politicianDisplayName(props.catalog, id)}
                                </option>
                              ))}
                          </select>
                          <select
                            value={persuadeApproach}
                            onChange={(e) =>
                              setPersuadeApproach(e.target.value as WhipPersuadeApproach)
                            }
                          >
                            {WHIP_PERSUADE_APPROACHES.map((approach: WhipPersuadeApproach) => (
                              <option key={approach} value={approach}>
                                {approach}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => {
                              const target =
                                persuadeTargetId ||
                                mps.find(
                                  (id) =>
                                    props.snap.politicians[id]?.partyId === playerParty &&
                                    id !== props.snap.playerPoliticianId,
                                );
                              if (!target || playerParty === "none") return;
                              run({
                                type: "WHIP_PERSUADE_MEMBER",
                                billId: whipSubjectId,
                                targetPoliticianId: target,
                                approach: persuadeApproach,
                              });
                            }}
                          >
                            Persuade
                          </button>
                        </div>
                      </>
                    ) : null}
                  </>
                )}
                <SectionDivider title="Delegation leaders" />
                {delegationLeaders.map((row) => (
                  <EntityRow
                    key={row.partyId}
                    title={partyDisplayName(props.world, row.partyId, props.snap)}
                    meta={`Floor ${politicianDisplayName(props.catalog, row.leaderId)}${
                      row.whipId
                        ? ` · Whip ${politicianDisplayName(props.catalog, row.whipId)}`
                        : ""
                    }`}
                    onClick={() => setSelectedMember(row.leaderId)}
                  />
                ))}
              </div>
            ) : null}
          </>
        }
      />
    </div>
  );
}
