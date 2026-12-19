"use client";

import { useMemo } from "react";
import { alertsForDay } from "@/lib/alerts";
import { dayKey, todayKey } from "@/lib/dates";
import {
  bmi,
  changeFromStart,
  current7DayAverage,
  dailyWeights,
  glucoseSummary,
  isSmallChange,
  movingAverage7,
  weeklyRate,
} from "@/lib/metrics";
import { daysUntilNext, phaseOn } from "@/lib/schedule";
import { useData } from "./data-provider";

/** Derived numbers shared by the home screen and trends. */
export function useStats() {
  const d = useData();
  const today = todayKey();
  return useMemo(() => {
    const daily = dailyWeights(d.weight_entries);
    const ma = movingAverage7(daily);
    const current = current7DayAverage(daily, today);
    const change = changeFromStart(current, d.profile?.start_weight_kg);
    const rate = weeklyRate(daily, today);
    const small = isSmallChange(ma, today);
    const fasting = d.glucose_entries
      .filter((g) => g.context === "fasting")
      .sort((a, b) => b.measured_at.localeCompare(a.measured_at));
    const g7 = glucoseSummary(d.glucose_entries, today, 7);
    const glp1 = d.medications.find((m) => m.is_active && m.is_glp1) ?? null;
    const phase = glp1 ? phaseOn(d.dose_phases, glp1.id, today) : null;
    const injectionInDays = glp1 ? daysUntilNext(glp1, today) : null;
    const alerts = alertsForDay(today, d.glucose_entries, d.symptom_entries);
    const latestWeight = [...d.weight_entries].sort((a, b) => b.measured_at.localeCompare(a.measured_at))[0] ?? null;
    return {
      today,
      daily,
      ma,
      current,
      change,
      rate,
      small,
      latestFasting: fasting[0] ?? null,
      latestFastingToday: fasting[0] && dayKey(fasting[0].measured_at) === today,
      g7,
      glp1,
      phase,
      injectionInDays,
      alerts,
      latestWeight,
      bmi: bmi(current ?? latestWeight?.weight_kg ?? null, d.profile?.height_cm),
    };
  }, [d, today]);
}
