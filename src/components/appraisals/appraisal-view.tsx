"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Download, Loader2, Lock, Mail, Plus, Trash2, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  AGREEMENT_LABEL, appraisalScores, APPRAISAL_STATUSES, bandOf, bandRange, countedSections, countedShares, emptyFeedback, emptyReview, FEEDBACK_FIELDS, feedbackProblems, needsReason,
  RATING_LABEL, RATINGS, ratingFrom, ratingText, reviewProblems, SCORE_KEY, SCORES, STATUS_LABEL, stepDue,
  type Agreement, type Goal, type Mark, type ReviewForm, type Score, type Scores, type StaffFeedback, type ViewerRole,
} from "@/lib/appraisal";
import type { AppraisalDetail } from "@/lib/appraisal-actions";
import { RUBRIC_SECTIONS, SECTION_LABEL } from "@/lib/appraisal-rubric";
import { prettyDay } from "@/lib/probation";
import { cn } from "@/lib/utils";
import { formatWhen } from "@/lib/workflow-execution-rule";
import { DirectorPanel } from "./director-panel";
import { Qr, SignBox } from "./sign-box";

type Payload = { appraisal: AppraisalDetail; roles: ViewerRole[]; emailed?: boolean };
const BLANK: Mark = { rating: null, comment: "" };

/** One appraisal, for whoever opens it: the appraiser, the staff member or a director. What each may see comes from the server. */
export function AppraisalView({ initial, pageUrl, managers }: { initial: Payload; pageUrl: string; managers: { id: string; name: string }[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [data, setData] = useState(initial);
  const { appraisal: a, roles } = data;
  const [review, setReview] = useState<ReviewForm>(a.review ?? emptyReview());
  const [feedback, setFeedback] = useState<StaffFeedback>(a.feedback ?? emptyFeedback());
  const [version, setVersion] = useState(0);
  const [saved, setSaved] = useState<"saved" | "saving" | "unsaved" | "failed" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [closingNote, setClosingNote] = useState("");
  const [tried, setTried] = useState(false);

  const open = a.cycleStatus === "OPEN";
  const scoring = open && roles.includes("MANAGER") && a.status === "MANAGER_REVIEW";
  const reviewing = open && roles.includes("STAFF") && a.status === "STAFF_REVIEW";
  const closing = open && roles.includes("MANAGER") && a.status === "SIGN_OFF";
  const editing = scoring || reviewing;
  const url = `/api/appraisals/${a.id}`;

  const call = useCallback(async (body: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || "Not saved. Please try again.");
    return out;
  }, [url]);

  // ── The draft saves itself, one save at a time ──
  const latest = useRef({ review, feedback });
  latest.current = { review, feedback };
  const at = useRef(0);
  at.current = version;
  const done = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const save = useCallback((): Promise<void> => {
    const next = queue.current.catch(() => undefined).then(async () => {
      const v = at.current;
      if (done.current >= v) return;
      setSaved("saving");
      try {
        await call(scoring ? { action: "SAVE_REVIEW", form: latest.current.review } : { action: "SAVE_FEEDBACK", form: latest.current.feedback });
        done.current = v;
        setSaved(at.current === v ? "saved" : "unsaved");
      } catch (e) {
        setSaved("failed");
        throw e;
      }
    });
    queue.current = next;
    return next;
  }, [call, scoring]);
  useEffect(() => {
    if (!editing || version === 0) return;
    setSaved("unsaved");
    const t = setTimeout(() => save().catch((e) => toast({ title: "Draft not saved", description: e.message, variant: "destructive" })), 1500);
    return () => clearTimeout(t);
  }, [version, editing, save, toast]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (done.current < at.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const editReview = (patch: Partial<ReviewForm>) => { setReview((r) => ({ ...r, ...patch })); setVersion((v) => v + 1); };
  const editFeedback = (patch: Partial<StaffFeedback>) => { setFeedback((f) => ({ ...f, ...patch })); setVersion((v) => v + 1); };

  const take = useCallback((d: Payload) => {
    setData(d);
    setReview(d.appraisal.review ?? emptyReview());
    setFeedback(d.appraisal.feedback ?? emptyFeedback());
    setClosingNote("");
    setTried(false);
    setSaved(null);
    done.current = at.current;
    router.refresh();
  }, [router]);

  // Signed on a phone, or by the other person: the page follows by itself.
  useEffect(() => {
    if (!open || a.status === "COMPLETED") return;
    const t = setInterval(async () => {
      if (document.hidden) return;
      const res = await fetch(url).catch(() => null);
      if (!res?.ok) return;
      const d = (await res.json()) as Payload;
      if (d.appraisal.status !== a.status) {
        take(d);
        toast({ title: STATUS_LABEL[d.appraisal.status as keyof typeof STATUS_LABEL] ?? "Updated", description: "The appraisal has moved to the next step." });
      }
    }, 4000);
    return () => clearInterval(t);
  }, [open, a.status, url, take, toast]);

  async function act(name: string, body: Record<string, unknown>, ok: string): Promise<boolean> {
    setBusy(name);
    try {
      if (editing) await save();
      const d = (await call(body)) as Payload;
      take(d);
      toast({ title: ok, ...(d.emailed === false ? { description: "The email could not be sent. The notice in the HRMS was.", variant: "destructive" as const } : {}) });
      return true;
    } catch (e) {
      toast({ title: "Not done", description: e instanceof Error ? e.message : "Please try again.", variant: "destructive" });
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function link(role: "STAFF" | "MANAGER") {
    try {
      await save();
      return (await call({ action: "SIGN_LINK", role })) as { url: string; expiresAt: string };
    } catch (e) {
      toast({ title: "No QR code", description: e instanceof Error ? e.message : "Please try again.", variant: "destructive" });
      return null;
    }
  }

  const live = useMemo(() => appraisalScores(a.rubric, a.goals, review, a.weights), [a, review]);
  const scores = scoring ? live : a.scores;
  const problems = scoring ? reviewProblems(a.rubric, a.goals, review) : reviewing ? feedbackProblems(feedback) : [];
  const total = a.rubric.length + a.goals.length;
  const count = [...a.rubric.map((c) => review.marks[c.key]), ...a.goals.map((g) => review.goalMarks[g.id])].filter((m) => m?.rating).length;
  const due = open ? stepDue(a.status, a.dates) : null;
  const shown = scoring || !!a.review;

  const mark = (kind: "marks" | "goalMarks", key: string, patch: Partial<Mark>) => editReview({ [kind]: { ...review[kind], [key]: { ...BLANK, ...review[kind][key], ...patch } } });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/appraisals" className="inline-flex items-center gap-1 text-sm text-gray-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Appraisals</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white sm:text-3xl">{a.name}</h1>
            <p className="mt-1 text-sm text-gray-400">{[a.title, a.jobTitle, a.department].filter(Boolean).join(" · ")}</p>
            <p className="text-sm text-gray-400">{prettyDay(a.dates.periodStart)} to {prettyDay(a.dates.periodEnd)} · Appraised by {a.managerName}</p>
          </div>
          {a.status === "COMPLETED" && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><a href={`${url}/pdf`} target="_blank" rel="noreferrer"><Download className="mr-2 h-4 w-4" /> PDF</a></Button>
              {(roles.includes("MANAGER") || roles.includes("DIRECTOR")) && (
                <Button variant="outline" disabled={!!busy} onClick={() => confirm(`Email the PDF to ${a.name}, Cc ${a.managerName}?`) && act("pdf", { action: "SEND_PDF" }, "PDF sent")}>
                  <Mail className="mr-2 h-4 w-4" /> {a.pdfEmailedAt ? "Send PDF again" : "Send PDF"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <Steps status={a.status} />
      <Now a={a} roles={roles} due={due} />

      {shown && <ScoreCard scores={scores} counted={countedSections(a.rubric, a.goals, scoring ? review : a.review ?? emptyReview())} weights={a.weights} note={scoring ? `${count} of ${total} items scored` : null} />}

      {RUBRIC_SECTIONS.map((s) => (
        <Card key={s}>
          <CardHeader className="pb-3"><CardTitle className="text-lg">{SECTION_LABEL[s]}</CardTitle></CardHeader>
          <CardContent className="divide-y divide-gray-800">
            {a.rubric.filter((c) => c.section === s).map((c) => (
              <ScoreLine
                key={c.key} label={c.label} levels={c.levels} shown={shown} edit={scoring} tried={tried} mark={review.marks[c.key] ?? BLANK}
                onChange={(p) => mark("marks", c.key, p)}
              />
            ))}
          </CardContent>
        </Card>
      ))}

      {a.goals.length > 0 && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">Goals for this year</CardTitle></CardHeader>
          <CardContent className="divide-y divide-gray-800">
            {a.goals.map((g) => (
              <ScoreLine key={g.id} label={g.title} hint={g.measure} shown={shown} edit={scoring} tried={tried} mark={review.goalMarks[g.id] ?? BLANK} onChange={(p) => mark("goalMarks", g.id, p)} />
            ))}
          </CardContent>
        </Card>
      )}

      {shown && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">Manager&apos;s feedback</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {FEEDBACK_FIELDS.map((f) => scoring ? (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={f.key}>{f.label}</Label>
                <Textarea id={f.key} rows={3} maxLength={4000} placeholder={f.hint} value={review[f.key]} onChange={(e) => editReview({ [f.key]: e.target.value })} className={cn(tried && !review[f.key].trim() && "border-red-500")} />
              </div>
            ) : <Answer key={f.key} label={f.label} text={review[f.key]} />)}
          </CardContent>
        </Card>
      )}

      {shown && (scoring || review.nextGoals.length > 0) && <NextGoals goals={review.nextGoals} edit={scoring} onChange={(nextGoals) => editReview({ nextGoals })} />}

      {(scoring || (review.privateNote && !reviewing)) && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Lock className="h-4 w-4" /> Private note to the directors</CardTitle></CardHeader>
          <CardContent>
            {scoring
              ? <Textarea aria-label="Private note to the directors" rows={2} maxLength={4000} value={review.privateNote} placeholder="Optional. The staff member never sees this, and it is not in the PDF." onChange={(e) => editReview({ privateNote: e.target.value })} />
              : <p className="allow-wrap whitespace-pre-wrap text-sm text-gray-200">{review.privateNote}</p>}
          </CardContent>
        </Card>
      )}

      {(reviewing || a.feedback) && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">{roles.includes("STAFF") ? "Your feedback" : `Feedback from ${a.name}`}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {reviewing ? (
              <>
                {a.questions.map((q) => (
                  <div key={q.key} className="space-y-1.5">
                    <Label htmlFor={`q-${q.key}`}>{q.label} <span className="font-normal text-gray-400">(optional)</span></Label>
                    <Textarea id={`q-${q.key}`} rows={2} maxLength={4000} value={feedback.answers[q.key] ?? ""} onChange={(e) => editFeedback({ answers: { ...feedback.answers, [q.key]: e.target.value } })} />
                  </div>
                ))}
                <div className="space-y-1.5">
                  <Label htmlFor="staff-comment">My comments on this appraisal</Label>
                  <Textarea id="staff-comment" rows={4} maxLength={4000} value={feedback.comment} onChange={(e) => editFeedback({ comment: e.target.value })} />
                </div>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Do you agree with this appraisal?</legend>
                  {(Object.keys(AGREEMENT_LABEL) as Agreement[]).map((k) => (
                    <label key={k} className="flex items-center gap-2 text-sm text-gray-200">
                      <input type="radio" name="agreement" className="h-4 w-4 accent-primary" checked={feedback.agreement === k} onChange={() => editFeedback({ agreement: k })} /> {AGREEMENT_LABEL[k]}
                    </label>
                  ))}
                  <p className="allow-wrap text-xs text-gray-400">You can sign either way. If you do not agree, say why in your comments; your manager reads them before signing off.</p>
                </fieldset>
              </>
            ) : (
              <>
                {a.feedback?.agreement && <Badge className={a.feedback.agreement === "AGREED" ? "border-green-800 bg-green-900 text-green-200" : "border-amber-800 bg-amber-900 text-amber-200"}>{a.feedback.agreement === "AGREED" ? "Agrees" : "Does not agree"}</Badge>}
                {a.questions.filter((q) => a.feedback?.answers[q.key]?.trim()).map((q) => <Answer key={q.key} label={q.label} text={a.feedback!.answers[q.key]} />)}
                <Answer label="Comments on this appraisal" text={a.feedback?.comment} />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {editing && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">{scoring ? "Sign and send to the staff member" : "Sign"}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {problems.length > 0 ? (
              <>
                <p className="text-sm text-gray-400">Before you can sign:</p>
                <ul className="allow-wrap list-disc space-y-1 pl-5 text-sm text-gray-200">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                {scoring && !tried && <Button size="sm" variant="outline" onClick={() => setTried(true)}>Mark what is missing</Button>}
              </>
            ) : (
              <SignBox
                role={scoring ? "MANAGER" : "STAFF"} name={scoring ? a.managerName : a.name} busy={busy === "sign"} version={version}
                button={scoring ? `Sign and send to ${a.name}` : "Sign and send to my manager"}
                onSign={(signature) => act("sign", { action: "SIGN", role: scoring ? "MANAGER" : "STAFF", signature }, "Signed and sent")}
                onLink={() => link(scoring ? "MANAGER" : "STAFF")}
              />
            )}
          </CardContent>
        </Card>
      )}

      {open && a.status === "STAFF_REVIEW" && !reviewing && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">Waiting for {a.name} to sign</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-center gap-5">
            <Qr url={pageUrl} label={`QR code that opens this appraisal for ${a.name}`} />
            <p className="allow-wrap max-w-md flex-1 text-sm text-gray-300">
              Going through it together? {a.name} can scan this code, sign in to the HRMS on their own phone, add their feedback and sign there. If they have to sign in first, the appraisal is then under My Appraisal. Only {a.name} can sign for {a.name}.
            </p>
          </CardContent>
        </Card>
      )}

      {(a.managerSignature || a.staffSignature) && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-lg">Signatures</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Signature title="Manager" name={a.managerName} image={a.managerSignature} at={a.managerSignedAt} via={a.managerSignedVia} />
            <Signature title="Staff member" name={a.name} image={a.staffSignature} at={a.staffSignedAt} via={a.staffSignedVia} />
          </CardContent>
        </Card>
      )}

      {closing && (
        <Card className="border-primary">
          <CardHeader className="pb-3"><CardTitle className="text-lg">Sign off</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="allow-wrap text-sm text-gray-300">Both of you have signed. Signing off completes the appraisal and emails the PDF to {a.name}, Cc you. It cannot be changed after that.</p>
            <div className="space-y-1.5">
              <Label htmlFor="closing-note">Your reply to their feedback <span className="font-normal text-gray-400">(optional, printed in the PDF)</span></Label>
              <Textarea id="closing-note" rows={3} maxLength={2000} value={closingNote} onChange={(e) => setClosingNote(e.target.value)} />
            </div>
            <Button disabled={!!busy} onClick={() => act("off", { action: "SIGN_OFF", note: closingNote }, "Signed off. The PDF has been emailed.")}>
              {busy === "off" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />} Sign off and send the PDF
            </Button>
          </CardContent>
        </Card>
      )}
      {a.closingNote && <Card><CardContent className="pt-6"><Answer label="Manager's note when signing off" text={a.closingNote} /></CardContent></Card>}

      {open && (a.status === "STAFF_REVIEW" || a.status === "SIGN_OFF") && (roles.includes("MANAGER") || roles.includes("DIRECTOR")) && (
        <Button variant="outline" disabled={!!busy} onClick={() => confirm("Take it back to change the scores? Both signatures are cleared, and the staff member reviews and signs it again.") && act("back", { action: "TAKE_BACK" }, "Taken back")}>
          <Undo2 className="mr-2 h-4 w-4" /> Take back to score again
        </Button>
      )}

      {roles.includes("DIRECTOR") && <DirectorPanel key={a.updatedAt} a={a} managers={managers} busy={!!busy} act={act} call={call} onRemoved={() => { router.push("/appraisals"); router.refresh(); }} />}

      {editing && (
        <div className="sticky bottom-16 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-gray-800 bg-card px-4 py-3 shadow-lg lg:bottom-4">
          {scoring && <span className="text-sm text-white">Overall <strong className="text-lg tabular-nums">{live.overall ?? "–"}</strong> / 10 {live.overall && <span className="text-gray-400">· {ratingText(ratingFrom(live.overall))}</span>}</span>}
          <span className="ml-auto text-sm text-gray-400" role="status">
            {saved === "saving" ? "Saving…" : saved === "unsaved" ? "Not saved yet" : saved === "failed" ? "Not saved" : saved === "saved" ? "Draft saved" : "Your draft saves by itself"}
          </span>
          <Button size="sm" variant="outline" disabled={saved !== "unsaved" && saved !== "failed"} onClick={() => save().catch((e) => toast({ title: "Draft not saved", description: e.message, variant: "destructive" }))}>Save draft</Button>
        </div>
      )}
    </div>
  );
}

function Steps({ status }: { status: string }) {
  const now = APPRAISAL_STATUSES.indexOf(status as (typeof APPRAISAL_STATUSES)[number]);
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {APPRAISAL_STATUSES.map((s, i) => {
        const past = i < now || status === "COMPLETED";
        return (
          <li key={s} aria-current={i === now ? "step" : undefined} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", past ? "border-green-800 text-green-300" : i === now ? "border-primary font-semibold text-white" : "border-gray-800 text-gray-400")}>
            {past ? <Check className="h-4 w-4 shrink-0" /> : <span className="tabular-nums">{i + 1}.</span>} <span className="allow-wrap">{STATUS_LABEL[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** What this person should do now, or who it waits for. */
function Now({ a, roles, due }: { a: AppraisalDetail; roles: ViewerRole[]; due: string | null }) {
  const by = due ? ` by ${prettyDay(due)}` : "";
  const text =
    a.cycleStatus === "DRAFT" ? "The forms for this year have not been sent yet. You can still change who appraises this person and their rubric."
    : a.status === "COMPLETED" ? `Completed ${formatWhen(a.completedAt)}.${a.pdfEmailedAt ? ` PDF emailed ${formatWhen(a.pdfEmailedAt)}.` : " The PDF has not been emailed yet."}`
    : a.cycleStatus === "CLOSED" ? "This year's appraisal was closed before this one was completed."
    : a.status === "MANAGER_REVIEW" ? (roles.includes("MANAGER") ? `Score each item from 1 to 10, write your feedback, then sign${by}.` : roles.includes("STAFF") ? `${a.managerName} is scoring your appraisal. You will get an email when it is ready to review. These are the items it covers.` : `Waiting for ${a.managerName} to score and sign${by}.`)
    : a.status === "STAFF_REVIEW" ? (roles.includes("STAFF") ? `Please read your appraisal, add your feedback and sign${by}.` : `Waiting for ${a.name} to review and sign${by}.`)
    : roles.includes("MANAGER") ? `${a.name} has signed. Read their feedback below, then sign off${by}.` : `Waiting for ${a.managerName} to sign off${by}.`;
  return <p className="allow-wrap rounded-lg bg-blue-900 px-4 py-3 text-sm text-blue-200">{text}</p>;
}

function ScoreCard({ scores, counted, weights, note }: { scores: Scores; counted: ReturnType<typeof countedSections>; weights: AppraisalDetail["weights"]; note: string | null }) {
  const shares = countedShares(counted, weights);
  const rows = [...RUBRIC_SECTIONS.map((s) => ({ label: SECTION_LABEL[s], key: SCORE_KEY[s] as keyof typeof shares })), { label: "Goals", key: "goals" as const }].filter((r) => r.key !== "goals" || counted.includes("goals"));
  return (
    <Card>
      <CardContent className="grid gap-6 pt-6 sm:grid-cols-[13rem_1fr] sm:items-center">
        <div className="text-center">
          <p className="text-sm text-gray-400">Overall score</p>
          <p className="text-5xl font-bold tabular-nums text-white">{scores.overall ?? "–"}</p>
          <p className="text-sm text-gray-400">out of 10</p>
          <p className="mt-1 font-semibold text-white">{ratingText(ratingFrom(scores.overall))}</p>
          {note && <p className="mt-1 text-xs text-gray-400">{note}</p>}
        </div>
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.key}>
              <div className="flex justify-between gap-3 text-sm"><span className="text-gray-200">{r.label} <span className="text-gray-400">({shares[r.key]} of the score)</span></span><span className="font-semibold tabular-nums text-white">{scores[r.key] ?? "–"}</span></div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-800"><div className="h-full rounded-full bg-primary" style={{ width: `${Number(scores[r.key] ?? 0) * 10}%` }} /></div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ScoreLine({ label, hint, levels, mark, shown, edit, tried, onChange }: {
  label: string; hint?: string; levels?: string[]; mark: Mark; shown: boolean; edit: boolean; tried: boolean; onChange: (p: Partial<Mark>) => void;
}) {
  const [all, setAll] = useState(!shown);
  const score = mark.rating;
  const band = typeof score === "number" ? bandOf(score) : null;
  const missing = tried && edit && (!score || (needsReason(score) && !mark.comment.trim()));
  const pick = (s: Score) => onChange({ rating: s === score ? null : s });
  return (
    <div className={cn("space-y-2 py-4 first:pt-0 last:pb-0", missing && "border-l-2 border-l-red-500 pl-3")}>
      <div className="flex items-start justify-between gap-3">
        <p className="allow-wrap font-medium text-white">{label}</p>
        {!edit && shown && <span className="shrink-0 text-lg font-bold tabular-nums text-white">{score === "NA" ? "N/A" : score ?? "–"}{typeof score === "number" && <span className="text-sm font-normal text-gray-400"> / 10</span>}</span>}
      </div>
      {hint && <p className="allow-wrap text-sm text-gray-400">{hint}</p>}
      {edit && (
        <div role="group" aria-label={`Score for ${label}`} className="flex flex-wrap gap-1">
          {[...SCORES, "NA" as const].map((s) => (
            <button
              key={s} type="button" aria-pressed={score === s} title={s === "NA" ? "Does not apply" : RATING_LABEL[bandOf(s)]} onClick={() => pick(s)}
              className={cn("h-10 min-w-10 rounded-md border px-2 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", score === s ? "border-primary bg-primary text-on-color" : "border-gray-700 text-gray-200 hover:bg-gray-800")}
            >{s === "NA" ? "N/A" : s}</button>
          ))}
        </div>
      )}
      {band && <p className="allow-wrap text-sm text-gray-300"><strong className="font-semibold text-white">{RATING_LABEL[band]}.</strong> {levels?.[band - 1]}</p>}
      {levels && (
        <>
          <button type="button" className="text-xs text-primary hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Hide what the scores mean" : "What the scores mean"}</button>
          {all && <dl className="allow-wrap grid gap-x-3 gap-y-1 rounded-lg bg-gray-900 p-3 text-xs sm:grid-cols-[11rem_1fr]">{RATINGS.map((r) => <div key={r} className="contents"><dt className="font-semibold text-gray-200">{bandRange(r)} {RATING_LABEL[r]}</dt><dd className="mb-1 text-gray-300 sm:mb-0">{levels[r - 1]}</dd></div>)}</dl>}
        </>
      )}
      {edit ? (
        <Textarea aria-label={`Comment on ${label}`} rows={2} maxLength={2000} className="min-h-[3.25rem]" value={mark.comment} placeholder={needsReason(score) ? "Give a reason or an example for this score" : "Comment (optional)"} onChange={(e) => onChange({ comment: e.target.value })} />
      ) : mark.comment.trim() && <p className="allow-wrap whitespace-pre-wrap border-l-2 border-gray-700 pl-3 text-sm text-gray-200">{mark.comment}</p>}
    </div>
  );
}

function NextGoals({ goals, edit, onChange }: { goals: Goal[]; edit: boolean; onChange: (g: Goal[]) => void }) {
  const set = (id: string, patch: Partial<Goal>) => onChange(goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-lg">Goals for next year</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {goals.map((g, i) => edit ? (
          <div key={g.id} className="flex items-start gap-2">
            <div className="grid flex-1 gap-2 sm:grid-cols-2">
              <Input aria-label={`Goal ${i + 1}`} placeholder="Goal" maxLength={200} value={g.title} onChange={(e) => set(g.id, { title: e.target.value })} />
              <Input aria-label={`How goal ${i + 1} is measured`} placeholder="How it is measured, and by when" maxLength={500} value={g.measure} onChange={(e) => set(g.id, { measure: e.target.value })} />
            </div>
            <Button size="icon" variant="ghost" aria-label={`Remove goal ${i + 1}`} onClick={() => onChange(goals.filter((x) => x.id !== g.id))}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ) : <Answer key={g.id} label={g.title} text={g.measure} />)}
        {edit && goals.length < 10 && <Button size="sm" variant="outline" onClick={() => onChange([...goals, { id: `g${Date.now().toString(36)}`, title: "", measure: "", weight: 1 }])}><Plus className="mr-1 h-4 w-4" /> Add goal</Button>}
        {edit && <p className="allow-wrap text-xs text-gray-400">These are scored in next year&apos;s appraisal.</p>}
      </CardContent>
    </Card>
  );
}

const Answer = ({ label, text }: { label: string; text?: string | null }) => (
  <div>
    <p className="text-sm font-medium text-gray-400">{label}</p>
    <p className="allow-wrap mt-0.5 whitespace-pre-wrap text-sm text-gray-200">{text?.trim() || "Nothing written"}</p>
  </div>
);

const Signature = ({ title, name, image, at, via }: { title: string; name: string; image: string | null; at: string | null; via: string | null }) => (
  <figure className="rounded-lg border border-gray-800 p-3">
    <p className="text-xs text-gray-400">{title}</p>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {image ? <img src={image} alt={`Signature of ${name}`} className="light my-2 h-20 rounded bg-on-color object-contain" /> : <p className="my-2 flex h-20 items-center text-sm text-gray-400">Not signed yet</p>}
    <figcaption className="allow-wrap text-sm text-white">{name}{at && <span className="block text-xs text-gray-400">{formatWhen(at)}{via === "QR" ? ", on a phone" : ""}</span>}</figcaption>
  </figure>
);
