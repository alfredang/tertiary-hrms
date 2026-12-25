"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { bandRange, RATING_LABEL, RATINGS } from "@/lib/appraisal";
import { SECTION_LABEL, type Criterion, type RubricSection } from "@/lib/appraisal-rubric";

/** Edit the items of a rubric and what each band of scores means. `sections`: a person's whole rubric, or the shared part. */
export function RubricEditor({ rubric, sections, onChange }: { rubric: Criterion[]; sections: readonly RubricSection[]; onChange: (r: Criterion[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const set = (key: string, patch: Partial<Criterion>) => onChange(rubric.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const add = (section: RubricSection) => {
    const key = `${section.toLowerCase()}-${Date.now().toString(36)}`;
    onChange([...rubric, { key, section, label: "", weight: 1, levels: ["", "", "", "", ""] }]);
    setOpen(key);
  };
  return (
    <div className="space-y-5">
      {sections.map((section) => (
        <fieldset key={section} className="space-y-2">
          <legend className="text-sm font-semibold text-white">{SECTION_LABEL[section]}</legend>
          {rubric.filter((c) => c.section === section).map((c) => (
            <div key={c.key} className="rounded-lg border border-gray-800 p-2">
              <div className="flex items-center gap-2">
                <button type="button" aria-expanded={open === c.key} aria-label={`What the scores mean: ${c.label || "new item"}`} className="rounded p-1.5 text-gray-400 hover:bg-gray-800" onClick={() => setOpen(open === c.key ? null : c.key)}>
                  {open === c.key ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <Input aria-label="Item" value={c.label} maxLength={300} placeholder="What is scored" onChange={(e) => set(c.key, { label: e.target.value })} />
                <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-gray-400">
                  Weight
                  <Input type="number" min={1} max={10} className="w-16" value={c.weight} onChange={(e) => set(c.key, { weight: Math.round(Number(e.target.value)) || 1 })} />
                </label>
                <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${c.label || "item"}`} onClick={() => onChange(rubric.filter((x) => x.key !== c.key))}><Trash2 className="h-4 w-4" /></Button>
              </div>
              {open === c.key && (
                <div className="mt-2 space-y-2 pl-9">
                  {RATINGS.map((r) => (
                    <label key={r} className="grid gap-1 text-xs text-gray-400 sm:grid-cols-[11rem_1fr] sm:items-center">
                      {bandRange(r)} {RATING_LABEL[r]}
                      <Textarea rows={2} className="min-h-[3rem]" maxLength={500} value={c.levels[r - 1]} onChange={(e) => set(c.key, { levels: c.levels.map((l, i) => (i === r - 1 ? e.target.value : l)) })} />
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => add(section)}><Plus className="mr-1 h-4 w-4" /> Add item</Button>
        </fieldset>
      ))}
    </div>
  );
}
