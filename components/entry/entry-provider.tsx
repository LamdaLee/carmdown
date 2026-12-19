"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { GlucoseContext } from "@/lib/types";
import { GlucoseSheet, MemoSheet, SymptomSheet, WeightSheet } from "./sheets";

export type EntryKind = "weight" | "glucose" | "symptom" | "memo";
export interface GlucoseInit {
  context?: GlucoseContext;
  linkedSymptomId?: string | null;
  /** memo sheet: which journal day to edit (default today) */
  date?: string;
}

interface EntryState {
  kind: EntryKind | null;
  glucose?: GlucoseInit;
  /** bumps on each open so sheet forms reset */
  nonce: number;
}

const EntryContext = createContext<{ open: (kind: EntryKind, glucose?: GlucoseInit) => void } | null>(null);

export function useEntry() {
  const v = useContext(EntryContext);
  if (!v) throw new Error("useEntry outside EntryProvider");
  return v;
}

export function EntryProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<EntryState>({ kind: null, nonce: 0 });
  const open = useCallback((kind: EntryKind, glucose?: GlucoseInit) => setState((s) => ({ kind, glucose, nonce: s.nonce + 1 })), []);
  const close = useCallback(() => setState((s) => ({ ...s, kind: null })), []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <EntryContext.Provider value={value}>
      {children}
      <WeightSheet key={`w${state.nonce}`} open={state.kind === "weight"} onClose={close} />
      <GlucoseSheet key={`g${state.nonce}`} open={state.kind === "glucose"} onClose={close} init={state.glucose} />
      <SymptomSheet key={`s${state.nonce}`} open={state.kind === "symptom"} onClose={close} onMeasureGlucose={(id) => open("glucose", { context: "symptom", linkedSymptomId: id })} />
      <MemoSheet key={`m${state.nonce}`} open={state.kind === "memo"} onClose={close} date={state.glucose?.date} />
    </EntryContext.Provider>
  );
}
