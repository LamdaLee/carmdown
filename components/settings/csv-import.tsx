"use client";

import Papa from "papaparse";
import { useMemo, useState } from "react";
import { buildGlucoseRows, buildWeightRows, guessColumns } from "@/lib/csv";
import { formatDateTime } from "@/lib/dates";
import { CONDITION_LABEL, GLUCOSE_CONTEXT_LABEL, type GlucoseContext, type WeightCondition } from "@/lib/types";
import { useData } from "../data-provider";
import { Banner, Button, Field, Segmented, Select } from "../ui";
import { useToast } from "../ui/toast";

type Kind = "weight" | "glucose";

const FIELDS: Record<Kind, { key: string; label: string; required?: boolean }[]> = {
  weight: [
    { key: "date", label: "날짜(시각)", required: true },
    { key: "weight", label: "체중", required: true },
    { key: "body_fat", label: "체지방률" },
    { key: "muscle", label: "근육률" },
    { key: "water", label: "체수분" },
    { key: "bone", label: "골질량" },
  ],
  glucose: [
    { key: "date", label: "날짜(시각)", required: true },
    { key: "glucose", label: "혈당", required: true },
    { key: "context", label: "상황(공복/식후 등)" },
  ],
};

export function CsvImport() {
  const { weight_entries, glucose_entries, insertMany } = useData();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>("weight");
  const [file, setFile] = useState<{ name: string; headers: string[]; data: Record<string, string>[] } | null>(null);
  const [cols, setCols] = useState<Record<string, string | null>>({});
  const [condition, setCondition] = useState<WeightCondition | "auto">("auto");
  const [context, setContext] = useState<GlucoseContext>("fasting");
  const [busy, setBusy] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const onFile = (f: File | undefined) => {
    if (!f) return;
    setParseError(null);
    Papa.parse<Record<string, string>>(f, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
      complete: (r) => {
        const headers = r.meta.fields ?? [];
        if (!headers.length) return setParseError("CSV 첫 줄에 열 이름이 있어야 해요");
        setFile({ name: f.name, headers, data: r.data });
        setCols(guessColumns(headers));
      },
      error: (e) => setParseError(e.message),
    });
  };

  const result = useMemo(() => {
    if (!file) return null;
    return kind === "weight"
      ? buildWeightRows(file.data, cols, { condition, existing: weight_entries })
      : buildGlucoseRows(file.data, cols, { context, existing: glucose_entries });
  }, [file, cols, kind, condition, context, weight_entries, glucose_entries]);

  const missing = FIELDS[kind].filter((f) => f.required && !cols[f.key]);

  const save = async () => {
    if (!result?.rows.length) return;
    setBusy(true);
    const n = await insertMany(kind === "weight" ? "weight_entries" : "glucose_entries", result.rows);
    setBusy(false);
    toast.show({ text: `${n}개를 가져왔어요` });
    setFile(null);
  };

  return (
    <div className="space-y-4">
      <Segmented
        value={kind}
        onChange={(k) => {
          setKind(k);
          if (file) setCols(guessColumns(file.headers));
        }}
        options={[
          { value: "weight", label: "체중·체성분" },
          { value: "glucose", label: "혈당" },
        ]}
      />
      <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-line px-4 text-center font-semibold active:bg-surface-2">
        {file ? `${file.name} · ${file.data.length}줄 (다른 파일 고르기)` : "CSV 파일 고르기"}
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {parseError && <Banner tone="danger">{parseError}</Banner>}

      {file && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS[kind].map((f) => (
              <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`}>
                {(id) => (
                  <Select id={id} value={cols[f.key] ?? ""} onChange={(e) => setCols((c) => ({ ...c, [f.key]: e.target.value || null }))}>
                    <option value="">(없음)</option>
                    {file.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ))}
            {kind === "weight" ? (
              <Field label="측정 조건" hint="‘시간으로 판단’은 4–11시 아침 공복, 17시 이후 저녁, 나머지 기타. 시각이 없으면 07:00으로 넣어요.">
                {(id) => (
                  <Select id={id} value={condition} onChange={(e) => setCondition(e.target.value as WeightCondition | "auto")}>
                    <option value="auto">시간으로 판단</option>
                    {Object.entries(CONDITION_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        모두 {l}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <Field label="상황 열이 없을 때">
                {(id) => (
                  <Select id={id} value={context} onChange={(e) => setContext(e.target.value as GlucoseContext)}>
                    {Object.entries(GLUCOSE_CONTEXT_LABEL).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>

          {missing.length > 0 ? (
            <Banner tone="warning">{missing.map((m) => m.label).join(", ")} 열을 골라 주세요</Banner>
          ) : (
            result && (
              <div className="space-y-3">
                <Banner tone="info">
                  새로 넣을 기록 <b>{result.rows.length}</b>개 · 이미 있는 기록(같은 시각·같은 값) <b>{result.duplicates}</b>개 건너뜀 · 읽지 못한 줄 <b>{result.errors.length}</b>개
                </Banner>
                {result.errors.length > 0 && (
                  <details className="text-sm text-muted">
                    <summary className="min-h-10 cursor-pointer">읽지 못한 줄 보기</summary>
                    <ul className="mt-1 space-y-0.5">
                      {result.errors.slice(0, 50).map((e) => (
                        <li key={e.line}>
                          {e.line}번째 줄: {e.message}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {result.rows.length > 0 && (
                  <div className="overflow-x-auto rounded-2xl border border-line">
                    <table className="w-full text-left num text-sm">
                      <thead className="bg-surface-2 text-muted">
                        <tr>
                          <th className="p-2">시각</th>
                          <th className="p-2">{kind === "weight" ? "체중" : "혈당"}</th>
                          <th className="p-2">{kind === "weight" ? "조건" : "상황"}</th>
                          {kind === "weight" && <th className="p-2">체지방률</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {result.rows.slice(0, 8).map((r, i) => (
                          <tr key={i}>
                            <td className="p-2 whitespace-nowrap">{formatDateTime(r.measured_at)}</td>
                            {"weight_kg" in r ? (
                              <>
                                <td className="p-2">{r.weight_kg}kg</td>
                                <td className="p-2">{CONDITION_LABEL[r.condition]}</td>
                                <td className="p-2">{r.body_fat_pct ?? "–"}</td>
                              </>
                            ) : (
                              <>
                                <td className="p-2">{r.mg_dl}</td>
                                <td className="p-2">{GLUCOSE_CONTEXT_LABEL[r.context]}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {result.rows.length > 8 && <p className="p-2 text-sm text-muted">… 외 {result.rows.length - 8}개</p>}
                  </div>
                )}
                <Button variant="primary" size="lg" className="w-full" disabled={busy || result.rows.length === 0} onClick={save}>
                  {busy ? "저장 중…" : `${result.rows.length}개 저장`}
                </Button>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
