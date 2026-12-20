"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader } from "@/components/app-shell";
import { useData } from "@/components/data-provider";
import { Banner, Button, Card, Empty, Field, Input, SectionTitle, Segmented } from "@/components/ui";
import { useStats } from "@/components/use-stats";
import { addDays, dayKey, dayNumber, formatDateTime, formatShortDay, keyFromDayNumber } from "@/lib/dates";
import { dailyWeights, fatMassKg, movingAverage7, muscleMassKg, phaseChanges, symptomsByInjectionDay } from "@/lib/metrics";
import { symptomLabel, type GlucoseContext } from "@/lib/types";
import { firstError, hba1cSchema } from "@/lib/validation";

type Tab = "weight" | "glucose" | "symptom";
type Range = 28 | 84 | 0;

const BAND = ["var(--chart-band-a)", "var(--chart-band-b)"];
const tickDay = (n: number) => formatShortDay(keyFromDayNumber(n));

export default function TrendsPage() {
  const [tab, setTab] = useState<Tab>("weight");
  const [range, setRange] = useState<Range>(28);
  return (
    <>
      <PageHeader title="추세" sub="하루 숫자보다 흐름을 봐요" />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "weight", label: "체중" },
            { value: "glucose", label: "혈당" },
            { value: "symptom", label: "증상" },
          ]}
        />
        {tab !== "symptom" && (
          <Segmented
            value={range}
            onChange={setRange}
            options={[
              { value: 28, label: "4주" },
              { value: 84, label: "12주" },
              { value: 0, label: "전체" },
            ]}
          />
        )}
      </div>
      {tab === "weight" && <WeightTrend range={range} />}
      {tab === "glucose" && <GlucoseTrend range={range} />}
      {tab === "symptom" && <SymptomTrend />}
    </>
  );
}

function fromKey(range: Range, today: string, earliest: string | undefined) {
  return range ? addDays(today, -(range - 1)) : (earliest ?? today);
}

// ------------------------------------------------------------------ weight
function WeightTrend({ range }: { range: Range }) {
  const { weight_entries, dose_phases, medications } = useData();
  const { today } = useStats();
  const [morningOnly, setMorningOnly] = useState(true);

  const glp1 = medications.find((m) => m.is_glp1);
  const phases = useMemo(() => dose_phases.filter((p) => p.medication_id === glp1?.id), [dose_phases, glp1]);

  const data = useMemo(() => {
    const daily = dailyWeights(weight_entries, { morningOnly });
    const ma = movingAverage7(daily);
    const earliest = [...weight_entries].sort((a, b) => a.measured_at.localeCompare(b.measured_at))[0];
    const from = fromKey(range, today, earliest && dayKey(earliest.measured_at));
    const inRange = weight_entries.filter((e) => dayKey(e.measured_at) >= from);
    const points = inRange.map((e) => ({
      x: dayNumber(dayKey(e.measured_at)),
      kg: Number(e.weight_kg),
      counted: !morningOnly || e.condition === "morning_fasting",
      at: e.measured_at,
    }));
    const maLine = ma.filter((d) => d.date >= from).map((d) => ({ x: dayNumber(d.date), avg: d.value }));
    return { daily, from, points, maLine };
  }, [weight_entries, morningOnly, range, today]);

  const rows = phaseChanges(dailyWeights(weight_entries), phases, today);
  const [x0, x1] = [dayNumber(data.from), dayNumber(today)];
  const ys = data.points.map((p) => p.kg);
  const yDomain = ys.length ? [Math.floor(Math.min(...ys) - 1), Math.ceil(Math.max(...ys) + 1)] : [0, 100];

  const comp = [...weight_entries]
    .filter((e) => e.body_fat_pct != null || e.muscle_pct != null)
    .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
    .filter((e) => dayKey(e.measured_at) >= data.from);
  const firstC = comp[0];
  const lastC = comp[comp.length - 1];

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle
          right={
            <label className="flex items-center gap-2 min-h-12 font-semibold">
              <input type="checkbox" className="size-5" checked={morningOnly} onChange={(e) => setMorningOnly(e.target.checked)} />
              아침 공복만 보기
            </label>
          }
        >
          체중
        </SectionTitle>
        {data.points.length === 0 ? (
          <Empty>이 기간에 체중 기록이 없어요.</Empty>
        ) : (
          <div className="h-72 sm:h-96 -ml-3" role="img" aria-label="체중 추세 그래프: 점은 실측값, 굵은 선은 7일 평균">
            <ResponsiveContainer>
              <ComposedChart margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                {phases.map((p, i) => {
                  const a = Math.max(dayNumber(p.started_on), x0);
                  const b = Math.min(dayNumber(p.ended_on ?? today), x1);
                  return b >= a ? (
                    <ReferenceArea
                      key={p.id}
                      x1={a}
                      x2={b + 0.99}
                      fill={BAND[i % 2]}
                      fillOpacity={1}
                      ifOverflow="hidden"
                      label={{ value: `${p.dose_mg.toFixed(1)}mg`, position: "insideTopLeft", fill: "var(--muted)", fontSize: 13 }}
                    />
                  ) : null;
                })}
                <XAxis dataKey="x" type="number" domain={[x0, x1 + 1]} tickFormatter={tickDay} stroke="var(--muted)" tick={{ fontSize: 13 }} allowDuplicatedCategory={false} />
                <YAxis domain={yDomain} width={44} stroke="var(--muted)" tick={{ fontSize: 13 }} />
                <Tooltip
                  labelFormatter={(v) => tickDay(Number(v))}
                  formatter={(v, name) => [`${Number(v).toFixed(1)}kg`, name === "avg" ? "7일 평균" : "실측"]}
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12 }}
                />
                <Scatter data={data.points.filter((p) => !p.counted)} dataKey="kg" fill="var(--muted)" fillOpacity={0.35} isAnimationActive={false} />
                <Scatter data={data.points.filter((p) => p.counted)} dataKey="kg" fill="var(--chart-1)" fillOpacity={0.55} isAnimationActive={false} />
                <Line data={data.maLine} dataKey="avg" stroke="var(--chart-1)" strokeWidth={3.5} dot={false} type="monotone" isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="text-sm text-muted mt-2">
          점 = 실측, 굵은 선 = 7일 평균(아침 공복 기준){morningOnly ? ", 회색 점 = 다른 조건에서 잰 값" : ""}. 배경색 = 마운자로 용량 구간.
        </p>
      </Card>

      <Card>
        <SectionTitle>용량 구간별 변화</SectionTitle>
        {rows.length === 0 ? (
          <Empty>약 화면에서 GLP-1 주사의 용량 이력을 추가하면 구간별 변화가 보여요.</Empty>
        ) : (
          <div>
            <ul className="divide-y divide-line num">
              {rows.map((r) => {
                const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
                return (
                  <li key={r.phaseId} className="py-3 grid gap-1 sm:grid-cols-[8rem_1fr_auto] sm:items-baseline sm:gap-4">
                    <p>
                      <b className="text-lg">{r.doseMg.toFixed(1)}mg</b>{" "}
                      <span className="text-muted text-sm sm:block">
                        {formatShortDay(r.startedOn)}~{r.endedOn ? formatShortDay(r.endedOn) : "현재"} ({r.days}일)
                      </span>
                    </p>
                    <p>
                      {r.startWeight != null && r.endWeight != null ? (
                        <>
                          {r.startWeight.toFixed(1)} → {r.endWeight.toFixed(1)}kg
                        </>
                      ) : (
                        <span className="text-muted">아침 공복 기록이 2일 이상 필요해요</span>
                      )}
                    </p>
                    {r.changeKg != null && (
                      <p className="font-bold">
                        {sign(r.changeKg)}
                        {Math.abs(r.changeKg).toFixed(1)}kg
                        {r.weeklyRate != null && (
                          <span className="font-normal text-muted">
                            {" "}
                            · 주당 {sign(r.weeklyRate)}
                            {Math.abs(r.weeklyRate).toFixed(2)}kg
                          </span>
                        )}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-muted mt-2">시작·끝 = 구간의 처음 3일·마지막 3일 아침 공복 평균</p>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>체성분</SectionTitle>
        {!firstC || firstC === lastC ? (
          <Empty>체성분(체지방률·근육률)이 들어간 기록이 2개 이상 필요해요.</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3 num">
            <CompStat label="체지방률" a={firstC.body_fat_pct} b={lastC.body_fat_pct} unit="%" />
            <CompStat label="근육률" a={firstC.muscle_pct} b={lastC.muscle_pct} unit="%" />
            <CompStat label="지방량" a={fatMassKg(firstC.weight_kg, firstC.body_fat_pct)} b={fatMassKg(lastC.weight_kg, lastC.body_fat_pct)} unit="kg" />
            <CompStat label="근육량" a={muscleMassKg(firstC.weight_kg, firstC.muscle_pct)} b={muscleMassKg(lastC.weight_kg, lastC.muscle_pct)} unit="kg" />
            <p className="col-span-2 text-sm text-muted">
              {formatShortDay(dayKey(firstC.measured_at))} → {formatShortDay(dayKey(lastC.measured_at))} · 지방량·근육량은 체중계 추정값
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}

function CompStat({ label, a, b, unit }: { label: string; a: number | null; b: number | null; unit: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-4 py-3">
      <p className="text-sm font-semibold text-muted">{label}</p>
      {a != null && b != null ? (
        <p className="text-xl font-bold">
          {Number(b).toFixed(1)}
          {unit}{" "}
          <span className="text-base text-muted">
            ({b - a > 0 ? "+" : ""}
            {(b - a).toFixed(1)})
          </span>
        </p>
      ) : (
        <p className="text-muted">–</p>
      )}
    </div>
  );
}

// ----------------------------------------------------------------- glucose
type GFilter = "fasting" | "after_meal_2h" | "symptom" | "other";
const GFILTER_LABEL: Record<GFilter, string> = { fasting: "공복", after_meal_2h: "식후 2시간", symptom: "증상 있을 때", other: "기타" };
const matches = (f: GFilter, c: GlucoseContext) => (f === "other" ? !["fasting", "after_meal_2h", "symptom"].includes(c) : c === f);

function GlucoseTrend({ range }: { range: Range }) {
  const { glucose_entries, hba1c_entries, profile, insert, remove } = useData();
  const { today } = useStats();
  const [filter, setFilter] = useState<GFilter>("fasting");
  const earliest = [...glucose_entries].sort((a, b) => a.measured_at.localeCompare(b.measured_at))[0];
  const from = fromKey(range, today, earliest && dayKey(earliest.measured_at));
  const list = glucose_entries
    .filter((g) => matches(filter, g.context) && dayKey(g.measured_at) >= from)
    .sort((a, b) => a.measured_at.localeCompare(b.measured_at));
  const points = list.map((g) => ({ x: new Date(g.measured_at).getTime() / 86_400_000 + 9 / 24, mg: g.mg_dl, low: g.mg_dl < 70 }));
  const lows = list.filter((g) => g.mg_dl < 70);
  const min = profile?.fasting_glucose_min;
  const max = profile?.fasting_glucose_max;
  const ys = points.map((p) => p.mg);
  const yDomain = [Math.max(0, Math.min(60, ...ys) - 10), Math.max(160, ...ys) + 10];

  const [hDate, setHDate] = useState(today);
  const [hVal, setHVal] = useState("");
  const [hErr, setHErr] = useState<string | null>(null);
  const addHba1c = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = hba1cSchema.safeParse({ value_pct: hVal });
    if (!r.success) return setHErr(firstError(r));
    setHErr(null);
    setHVal("");
    await insert("hba1c_entries", { measured_on: hDate, value_pct: r.data.value_pct });
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>혈당</SectionTitle>
        <Segmented className="mb-3" value={filter} onChange={setFilter} options={(Object.keys(GFILTER_LABEL) as GFilter[]).map((v) => ({ value: v, label: GFILTER_LABEL[v] }))} />
        {lows.length > 0 && (
          <Banner tone="danger" className="mb-3">
            70 미만 기록 {lows.length}회: {lows.map((g) => formatDateTime(g.measured_at)).join(", ")}
          </Banner>
        )}
        {points.length === 0 ? (
          <Empty>이 기간에 ‘{GFILTER_LABEL[filter]}’ 혈당 기록이 없어요.</Empty>
        ) : (
          <div className="h-72 sm:h-80 -ml-3" role="img" aria-label="혈당 추세 그래프">
            <ResponsiveContainer>
              <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                {filter === "fasting" && min != null && max != null && (
                  <ReferenceArea y1={min} y2={max} fill="var(--chart-band-a)" fillOpacity={1} label={{ value: "목표 범위", position: "insideTopRight", fill: "var(--muted)", fontSize: 13 }} />
                )}
                <ReferenceLine y={70} stroke="var(--danger)" strokeDasharray="4 4" />
                <XAxis dataKey="x" type="number" domain={[dayNumber(from), dayNumber(today) + 1]} tickFormatter={(n) => tickDay(Math.floor(n))} stroke="var(--muted)" tick={{ fontSize: 13 }} />
                <YAxis domain={yDomain} width={44} stroke="var(--muted)" tick={{ fontSize: 13 }} />
                <Tooltip
                  labelFormatter={(v) => tickDay(Math.floor(Number(v)))}
                  formatter={(v) => [`${v} mg/dL`, "혈당"]}
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12 }}
                />
                <Line dataKey="mg" stroke="var(--chart-2)" strokeWidth={2.5} type="monotone" isAnimationActive={false} dot={(p) => <circle key={p.index} cx={p.cx} cy={p.cy} r={p.payload.low ? 6 : 3.5} fill={p.payload.low ? "var(--danger)" : "var(--chart-2)"} />} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="text-sm text-muted mt-2">
          빨간 점선 = 70 mg/dL{filter === "fasting" && (min == null || max == null) ? " · 목표 범위는 설정에서 의료진이 알려준 값을 넣으면 표시돼요" : ""}
        </p>
      </Card>

      <Card>
        <SectionTitle>당화혈색소 (HbA1c)</SectionTitle>
        <form onSubmit={addHba1c} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end mb-3">
          <Field label="검사일">{(id) => <Input id={id} type="date" value={hDate} onChange={(e) => setHDate(e.target.value)} />}</Field>
          <Field label="값 (%)">{(id) => <Input id={id} inputMode="decimal" value={hVal} onChange={(e) => setHVal(e.target.value)} placeholder="6.1" />}</Field>
          <Button variant="primary">추가</Button>
        </form>
        {hErr && <Banner tone="danger" className="mb-2">{hErr}</Banner>}
        {hba1c_entries.length === 0 ? (
          <Empty>기록이 없어요.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {[...hba1c_entries]
              .sort((a, b) => b.measured_on.localeCompare(a.measured_on))
              .map((h) => (
                <li key={h.id} className="flex justify-between items-center py-2 num">
                  <span>{h.measured_on}</span>
                  <span className="flex items-center gap-3">
                    <b>{Number(h.value_pct).toFixed(1)}%</b>
                    <button className="text-sm text-muted underline min-h-10 px-2" onClick={() => confirm("이 기록을 지울까요?") && remove("hba1c_entries", h.id)}>
                      지우기
                    </button>
                  </span>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ----------------------------------------------------------------- symptom
function SymptomTrend() {
  const { symptom_entries, medication_logs, medications } = useData();
  const { today } = useStats();
  const from = addDays(today, -27);
  const counts = new Map<string, number>();
  for (const s of symptom_entries) if (dayKey(s.occurred_at) >= from) counts.set(s.symptom, (counts.get(s.symptom) ?? 0) + 1);
  const data = [...counts.entries()].map(([k, n]) => ({ name: symptomLabel(k), n })).sort((a, b) => b.n - a.n);

  const injectionMeds = new Set(medications.filter((m) => m.is_glp1 || m.kind === "injection").map((m) => m.id));
  const injections = medication_logs
    .filter((l) => injectionMeds.has(l.medication_id) && l.taken_at && l.status !== "skipped")
    .map((l) => l.taken_at!);
  const table = symptomsByInjectionDay(symptom_entries, injections);
  const max = Math.max(1, ...table.flatMap((r) => r.byDay));
  const dayTotals = [0, 1, 2, 3, 4, 5, 6].map((d) => table.reduce((a, r) => a + r.byDay[d], 0));

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>최근 4주 증상 횟수</SectionTitle>
        {data.length === 0 ? (
          <Empty>최근 4주 동안 기록한 증상이 없어요.</Empty>
        ) : (
          <div style={{ height: Math.max(160, data.length * 44) }} role="img" aria-label="증상별 발생 횟수 막대 그래프">
            <ResponsiveContainer>
              <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" allowDecimals={false} stroke="var(--muted)" tick={{ fontSize: 13 }} />
                <YAxis type="category" dataKey="name" width={110} stroke="var(--muted)" tick={{ fontSize: 14 }} />
                <Bar dataKey="n" fill="var(--chart-1)" radius={[0, 6, 6, 0]} isAnimationActive={false} label={{ position: "right", fill: "var(--ink)", fontSize: 14 }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>주사 후 며칠째에 증상이 있었나</SectionTitle>
        {injections.length === 0 ? (
          <Empty>주사 기록이 있어야 볼 수 있어요. 오늘 화면에서 주사를 체크하면 쌓여요.</Empty>
        ) : table.length === 0 ? (
          <Empty>주사 후 6일 안에 기록한 증상이 없어요.</Empty>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-center num border-separate border-spacing-0.5 sm:border-spacing-1">
              <caption className="caption-bottom text-sm text-muted text-left pt-1">숫자 = 주사 후 며칠째 (0 = 주사한 날)</caption>
              <thead className="text-sm text-muted">
                <tr>
                  <th className="text-left font-semibold">증상</th>
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <th key={d} className="font-semibold">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.symptom}>
                    <th scope="row" className="text-left font-semibold pr-1 text-sm sm:text-base">
                      {symptomLabel(r.symptom)}
                    </th>
                    {r.byDay.map((n, d) => (
                      <td
                        key={d}
                        className="rounded-lg h-10 min-w-7 font-semibold"
                        style={{ background: n ? `color-mix(in srgb, var(--chart-1) ${Math.round(15 + (n / max) * 70)}%, transparent)` : "var(--surface-2)" }}
                      >
                        {n || ""}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="text-sm text-muted">
                  <th scope="row" className="text-left font-semibold">합계</th>
                  {dayTotals.map((n, d) => (
                    <td key={d}>{n}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-muted mt-2">전체 기록 기준. 주사한 날 = 0일째, 직전 주사로부터 6일 안의 증상만 셉니다.</p>
      </Card>
    </div>
  );
}
