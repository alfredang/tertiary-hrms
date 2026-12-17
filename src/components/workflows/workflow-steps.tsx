import { Card } from "@/components/ui/card";

/** The "How it works" card at the top of an Agentic Workflow page. */
export function WorkflowSteps({ steps, schedule }: { steps: string[]; schedule: string }) {
  return (
    <Card className="bg-gray-950 border-gray-800 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-400">How it works</h2>
        <span className="text-xs text-gray-500 allow-wrap">{schedule}</span>
      </div>
      <ol className="mt-3 space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm text-gray-300 allow-wrap">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-on-color">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
