"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { leaveDisplayName } from "@/lib/calendar-details";
import { formatDate } from "@/lib/utils";
import { Calendar, Clock, Check, X, Pencil, RotateCcw, Search, ChevronUp, ChevronDown, Eye } from "lucide-react";
import { DocumentPreviewModal } from "@/components/ui/document-preview-modal";
import { TextViewDialog, TruncatedTextButton, type TextView } from "@/components/ui/text-view-dialog";
import { useToast } from "@/hooks/use-toast";
import type { LeaveStatus } from "@prisma/client";

interface LeaveRequest {
  id: string;
  startDate: Date;
  endDate: Date;
  days: any;
  dayType: string;
  halfDayPosition: string | null;
  reason: string | null;
  documentUrl: string | null;
  documentFileName: string | null;
  status: LeaveStatus;
  createdAt: Date;
  otDaysUsed?: any;
  deficitDays?: any;
  rejectionReason?: string | null;
  approvalComment?: string | null;
  employee: {
    id: string;
    name: string;
    department: { name: string } | null;
  };
  leaveType: { name: string; code: string };
  approver: { name: string } | null;
}

interface LeaveListProps {
  requests: LeaveRequest[];
  isManager: boolean;
}

/** An unpaid sick leave reads "No Pay MC", as on the calendar. */
const typeName = (r: LeaveRequest) => leaveDisplayName(r.leaveType, r.reason);

const statusColors: Record<LeaveStatus, string> = {
  PENDING: "bg-amber-900 text-amber-200 border-amber-800",
  APPROVED: "bg-green-900 text-green-200 border-green-800",
  REJECTED: "bg-red-900 text-red-200 border-red-800",
  CANCELLED: "bg-gray-900 text-gray-300 border-gray-800",
};

export function LeaveList({ requests, isManager }: LeaveListProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | LeaveStatus>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkApproving, setBulkApproving] = useState(false);
  const [bulkRejecting, setBulkRejecting] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState<string | null>(null);
  const [resetConfirm, setResetConfirm] = useState<string | null>(null);
  const [rejectConfirm, setRejectConfirm] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [approveConfirm, setApproveConfirm] = useState<string | null>(null);
  const [approveComment, setApproveComment] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{ url: string; fileName: string } | null>(null);
  // Full text of a truncated Reason / Admin Comment cell, shown in a dialog.
  const [textView, setTextView] = useState<TextView | null>(null);
  const { toast } = useToast();

  type LeaveSortKey = "employee" | "type" | "startDate" | "endDate" | "days" | "createdAt" | "status";
  const [sortKey, setSortKey] = useState<LeaveSortKey>("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filteredRequests = requests.filter((r) => {
    const matchesSearch =
      typeName(r).toLowerCase().includes(search.toLowerCase()) ||
      r.employee.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.reason?.toLowerCase().includes(search.toLowerCase()) ?? false);
    const matchesStatus = statusFilter === "all" ? r.status !== "CANCELLED" : r.status === statusFilter;
    const startDate = new Date(r.startDate);
    const matchesDateFrom = !dateFrom || startDate >= new Date(dateFrom);
    const matchesDateTo = !dateTo || startDate <= new Date(dateTo);
    return matchesSearch && matchesStatus && matchesDateFrom && matchesDateTo;
  });

  const sortedRequests = [...filteredRequests].sort((a, b) => {
    let aVal: string | number, bVal: string | number;
    switch (sortKey) {
      case "employee":  aVal = a.employee.name;                bVal = b.employee.name;                break;
      case "type":      aVal = typeName(a);                    bVal = typeName(b);               break;
      case "startDate": aVal = new Date(a.startDate).getTime(); bVal = new Date(b.startDate).getTime(); break;
      case "endDate":   aVal = new Date(a.endDate).getTime();   bVal = new Date(b.endDate).getTime();   break;
      case "days":      aVal = Number(a.days);                 bVal = Number(b.days);                 break;
      case "createdAt": aVal = new Date(a.createdAt).getTime(); bVal = new Date(b.createdAt).getTime(); break;
      case "status": { const r: Record<string,number> = {PENDING:0,APPROVED:1,REJECTED:2,CANCELLED:3}; aVal = r[a.status]??99; bVal = r[b.status]??99; break; }
      default:          aVal = 0;                              bVal = 0;
    }
    if (aVal < bVal) return sortDir === "asc" ? -1 : 1;
    if (aVal > bVal) return sortDir === "asc" ? 1 : -1;
    return 0;
  });

  const togglePending = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkApprove = async () => {
    if (selectedIds.size === 0) return;
    setBulkApproving(true);
    try {
      const res = await fetch(`/api/leave/bulk-approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Bulk approve failed");
      const data = await res.json();
      toast({
        title: `Approved ${data.approved.length} request${data.approved.length === 1 ? "" : "s"}`,
        description: data.skipped.length
          ? `${data.skipped.length} skipped (already actioned or invalid).`
          : "All selected requests approved.",
      });
      setSelectedIds(new Set());
      router.refresh();
    } catch (err) {
      toast({
        title: "Bulk approve failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBulkApproving(false);
    }
  };

  const handleBulkReject = async () => {
    if (selectedIds.size === 0) return;
    const reason = window.prompt(
      `Reject ${selectedIds.size} leave request${selectedIds.size === 1 ? "" : "s"}. Optional rejection reason:`,
      "",
    );
    if (reason === null) return; // user cancelled
    setBulkRejecting(true);
    try {
      const res = await fetch(`/api/leave/bulk-reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds), reason: reason.trim() || undefined }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Bulk reject failed");
      const data = await res.json();
      toast({
        title: `Rejected ${data.rejected.length} request${data.rejected.length === 1 ? "" : "s"}`,
        description: data.skipped.length
          ? `${data.skipped.length} skipped (already actioned or invalid).`
          : "All selected requests rejected.",
      });
      setSelectedIds(new Set());
      router.refresh();
    } catch (err) {
      toast({
        title: "Bulk reject failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBulkRejecting(false);
    }
  };

  const handleApprove = async (id: string) => {
    setIsLoading(id);
    try {
      const res = await fetch(`/api/leave/${id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalComment: approveComment.trim() || undefined }),
      });
      if (!res.ok) throw new Error("Failed to approve");
      toast({ title: "Leave request approved", description: "The employee has been notified." });
      setApproveConfirm(null);
      setApproveComment("");
      router.refresh();
    } catch {
      toast({ title: "Error", description: "Failed to approve leave request", variant: "destructive" });
    } finally {
      setIsLoading(null);
    }
  };

  const handleReject = async (id: string) => {
    setIsLoading(id);
    try {
      const res = await fetch(`/api/leave/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason }),
      });
      if (!res.ok) throw new Error("Failed to reject");
      toast({ title: "Leave request rejected", description: "The employee has been notified." });
      setRejectConfirm(null);
      setRejectReason("");
      router.refresh();
    } catch {
      toast({ title: "Error", description: "Failed to reject leave request", variant: "destructive" });
    } finally {
      setIsLoading(null);
    }
  };

  const handleCancel = async (id: string) => {
    setIsLoading(id);
    try {
      const res = await fetch(`/api/leave/${id}/cancel`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to cancel");
      }
      toast({ title: "Leave request cancelled", description: "Your leave has been cancelled." });
      setCancelConfirm(null);
      router.refresh();
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to cancel leave request",
        variant: "destructive",
      });
    } finally {
      setIsLoading(null);
    }
  };

  const handleReset = async (id: string) => {
    setIsLoading(id);
    try {
      const res = await fetch(`/api/leave/${id}/reset`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to reset");
      }
      toast({ title: "Leave reset to pending", description: "The request is pending review again." });
      setResetConfirm(null);
      router.refresh();
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to reset leave request",
        variant: "destructive",
      });
    } finally {
      setIsLoading(null);
    }
  };

  // Render function (not a sub-component) — avoids unmount/remount on parent re-render
  const renderStaffActions = (id: string) => (
    <div className="flex flex-wrap gap-2 pt-1">
      <Button
        asChild
        size="sm"
        variant="outline"
        className="h-7 px-3 text-xs border-gray-700 text-gray-300 hover:text-white hover:bg-gray-800"
      >
        <Link href={`/leave/edit/${id}`}>
          <Pencil className="h-3 w-3 mr-1" />
          Edit
        </Link>
      </Button>
      {cancelConfirm === id ? (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-amber-400">Cancel this leave?</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleCancel(id)}
            disabled={isLoading === id}
            className="h-7 px-3 text-xs border-red-800 text-red-400 hover:text-red-300 hover:bg-red-950/30"
          >
            {isLoading === id ? "Cancelling..." : "Yes, Cancel"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCancelConfirm(null)}
            disabled={isLoading === id}
            className="h-7 px-3 text-xs border-gray-700 hover:bg-gray-800"
          >
            No
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setCancelConfirm(id)}
          className="h-7 px-2 text-xs border-gray-700 text-red-400 hover:text-red-300 hover:bg-red-950/30 hover:border-red-800"
        >
          <X className="h-3 w-3 mr-1" />
          Cancel
        </Button>
      )}
    </div>
  );

  // Admin reset button for APPROVED/REJECTED rows (render function)
  const renderAdminResetActions = (id: string) => (
    <div className="mt-1">
      {resetConfirm === id ? (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-amber-400">Reset to pending?</span>
          <Button
            size="sm"
            onClick={() => handleReset(id)}
            disabled={isLoading === id}
            className="h-7 px-3 text-xs"
          >
            {isLoading === id ? "Resetting..." : "Yes, Reset"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setResetConfirm(null)}
            disabled={isLoading === id}
            className="h-7 px-3 text-xs border-gray-700 hover:bg-gray-800"
          >
            No
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => { setResetConfirm(id); setRejectConfirm(null); }}
          className="h-7 w-7 p-0 border-gray-700 text-amber-400 hover:text-amber-300 hover:bg-amber-950/30 hover:border-amber-800"
          title="Reset to Pending"
        >
          <RotateCcw className="h-3 w-3" />
        </Button>
      )}
    </div>
  );

  // Admin PENDING row actions (render function)
  const renderAdminPendingActions = (id: string) => (
    <>
      {approveConfirm === id ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-green-400">Approval comment (optional):</span>
          <textarea
            value={approveComment}
            onChange={(e) => setApproveComment(e.target.value)}
            placeholder="Add a note for the employee..."
            rows={2}
            className="text-xs rounded bg-gray-900 border border-gray-700 text-white px-2 py-1 resize-none w-full max-w-xs"
          />
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              onClick={() => handleApprove(id)}
              disabled={isLoading === id}
              className="h-7 px-3 text-xs bg-green-700 hover:bg-green-600 text-on-color"
            >
              {isLoading === id ? "Approving..." : "Confirm Approve"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setApproveConfirm(null); setApproveComment(""); }}
              disabled={isLoading === id}
              className="h-7 px-3 text-xs border-gray-700 hover:bg-gray-800"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : rejectConfirm === id ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-red-400">Rejection reason (optional):</span>
          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Enter reason..."
            rows={2}
            className="text-xs rounded bg-gray-900 border border-gray-700 text-white px-2 py-1 resize-none w-full max-w-xs"
          />
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              onClick={() => handleReject(id)}
              disabled={isLoading === id}
              className="h-7 px-3 text-xs bg-red-800 hover:bg-red-700 text-on-color"
            >
              {isLoading === id ? "Rejecting..." : "Confirm Reject"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setRejectConfirm(null); setRejectReason(""); }}
              disabled={isLoading === id}
              className="h-7 px-3 text-xs border-gray-700 hover:bg-gray-800"
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-1.5">
          <Button
            variant="success"
            size="sm"
            onClick={() => { setApproveConfirm(id); setRejectConfirm(null); setApproveComment(""); }}
            disabled={isLoading === id}
            className="h-7 px-2.5 text-xs"
          >
            <Check className="h-3 w-3 mr-1" />
            Approve
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setRejectConfirm(id); setResetConfirm(null); setApproveConfirm(null); setRejectReason(""); }}
            disabled={isLoading === id}
            className="h-7 px-2.5 text-xs text-red-400 border-red-800/50 hover:bg-red-950/30 hover:text-red-300"
          >
            <X className="h-3 w-3 mr-1" />
            Reject
          </Button>
        </div>
      )}
    </>
  );

  const renderSortTh = (label: string, key: LeaveSortKey) => {
    const active = sortKey === key;
    return (
      <th
        onClick={() => {
          if (active) setSortDir(d => d === "asc" ? "desc" : "asc");
          else { setSortKey(key); setSortDir("asc"); }
        }}
        className={`text-left text-xs sm:text-sm font-medium px-2 sm:px-4 py-3 whitespace-nowrap cursor-pointer select-none group ${active ? "text-white" : "text-gray-400 hover:text-gray-200"}`}
      >
        <span className="flex items-center gap-1">
          {label}
          {active
            ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
            : <ChevronUp className="h-3 w-3 opacity-0 group-hover:opacity-40" />}
        </span>
      </th>
    );
  };

  const renderDaysDisplay = (request: LeaveRequest) => {
    const numDays = Number(request.days);
    const dayLabel = numDays === 1 ? "day" : "days";
    const deficit = Number(request.deficitDays ?? 0);
    const otUsed = Number(request.otDaysUsed ?? 0);

    let base: ReactNode;
    if (request.dayType === "AM_HALF") {
      base = <>{numDays} {dayLabel} <span className="text-xs text-gray-500">(AM)</span></>;
    } else if (request.dayType === "PM_HALF") {
      base = <>{numDays} {dayLabel} <span className="text-xs text-gray-500">(PM)</span></>;
    } else if (request.halfDayPosition && numDays % 1 !== 0) {
      const halfDate = request.halfDayPosition === "first"
        ? formatDate(request.startDate)
        : formatDate(request.endDate);
      base = <>{numDays} {dayLabel} <span className="text-xs text-gray-500">(half on {halfDate})</span></>;
    } else {
      base = <>{numDays} {dayLabel}</>;
    }

    return (
      <div className="flex items-center gap-1 whitespace-nowrap">
        {base}
        {otUsed > 0 && (
          // The total already includes the Off In Lieu days: show what it is made of, not an extra.
          <span
            className="text-xs bg-emerald-950/40 text-emerald-400 border border-emerald-800/50 rounded px-1.5 py-0.5"
            title={`${numDays} ${dayLabel} = ${Math.max(0, numDays - otUsed - deficit)} annual leave + ${otUsed} Off In Lieu`}
          >
            {Math.max(0, numDays - otUsed - deficit)} AL + {otUsed} OIL
          </span>
        )}
        {deficit > 0 && (
          <span className="text-xs bg-red-950/40 text-red-400 border border-red-800/50 rounded px-1.5 py-0.5">
            {deficit}d deficit
          </span>
        )}
      </div>
    );
  };

  // One-line cell: truncated text that opens the full text in a dialog on click.
  const renderTextCell = (text: string | null | undefined, title: string, request: LeaveRequest, tone = "text-white") => (
    <TruncatedTextButton
      text={text}
      tone={tone}
      onOpen={() => setTextView({
        title,
        subtitle: `${request.employee.name} · ${typeName(request)} · ${formatDate(request.startDate)} — ${formatDate(request.endDate)}`,
        text: text ?? "",
        tone,
      })}
    />
  );

  const renderDocButton = (request: LeaveRequest) => {
    if (!request.documentUrl) return null;
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => setPreviewDoc({ url: request.documentUrl!, fileName: request.documentFileName || "document" })}
        className="h-7 w-7 p-0 border-gray-700 text-blue-400 hover:text-blue-300 hover:bg-blue-950/30 hover:border-blue-800"
        title="View Document"
      >
        <Eye className="h-3 w-3" />
      </Button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {/* Row 1: Search + Date range */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search leaves..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <DatePicker
              value={dateFrom}
              onChange={(val) => {
                setDateFrom(val)
                if (dateTo && val && val > dateTo) setDateTo("")
              }}
              className="w-full sm:w-[200px]"
            />
            <span className="text-gray-400 text-sm">to</span>
            <DatePicker
              value={dateTo}
              onChange={(val) => setDateTo(val)}
              min={dateFrom || undefined}
              className="w-full sm:w-[200px]"
            />
          </div>
        </div>
        {/* Row 2: Status filter */}
        {/* Mobile/Zoom: Select dropdown */}
        <div className="md:hidden">
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
            <SelectTrigger className="bg-gray-900 border-gray-700 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
              <SelectItem value="APPROVED">Approved</SelectItem>
              <SelectItem value="REJECTED">Rejected</SelectItem>
              <SelectItem value="CANCELLED">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {/* Desktop: Pill buttons */}
        <div className="hidden md:flex flex-wrap gap-1">
          {(["all", "PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setStatusFilter(v)}
              className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                statusFilter === v
                  ? "bg-primary text-on-color"
                  : "text-gray-400 hover:text-gray-200 hover:bg-gray-800"
              }`}
            >
              {v === "all" ? "All" : v.charAt(0) + v.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {isManager && selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-700/40 bg-amber-950/30 px-4 py-2">
          <p className="text-sm text-amber-200">
            <span className="font-semibold">{selectedIds.size}</span> request{selectedIds.size === 1 ? "" : "s"} selected
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedIds(new Set())}
              disabled={bulkApproving || bulkRejecting}
            >
              Clear
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleBulkReject}
              disabled={bulkApproving || bulkRejecting}
              className="text-red-400 border-red-700 hover:bg-red-950/40 hover:text-red-300"
            >
              <X className="h-4 w-4 mr-1" />
              {bulkRejecting ? "Rejecting..." : `Reject ${selectedIds.size}`}
            </Button>
            <Button
              size="sm"
              variant="success"
              onClick={handleBulkApprove}
              disabled={bulkApproving || bulkRejecting}
            >
              <Check className="h-4 w-4 mr-1" />
              {bulkApproving ? "Approving..." : `Approve ${selectedIds.size}`}
            </Button>
          </div>
        </div>
      )}

      {isManager ? (
        /* Admin View */
        <>
          {/* Mobile Cards */}
          <div className="sm:hidden space-y-3">
            {sortedRequests.map((request) => (
              <div key={request.id} className="bg-gray-950 border border-gray-800 rounded-lg p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <span className="text-sm font-medium text-white">{request.employee.name}</span>
                  <Badge className={`min-w-[88px] justify-center ${statusColors[request.status]}`}>{request.status}</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="border-gray-700 text-gray-300">{typeName(request)}</Badge>
                  <span className="text-xs text-gray-400 flex-1">{renderDaysDisplay(request)}</span>
                  {(request.status === "APPROVED" || request.status === "REJECTED") && renderAdminResetActions(request.id)}
                  {renderDocButton(request)}
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-400">
                  <Calendar className="h-3 w-3" />
                  <span>{formatDate(request.startDate)} — {formatDate(request.endDate)}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <Clock className="h-3 w-3" />
                  <span>Applied {formatDate(request.createdAt)}</span>
                </div>
                {request.status === "PENDING" && renderAdminPendingActions(request.id)}
              </div>
            ))}
            {sortedRequests.length === 0 && (
              <div className="text-center py-12">
                <p className="text-gray-500">No leave requests found</p>
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block rounded-lg border border-gray-800 overflow-x-auto">
            <table className="w-full min-w-[700px]">
              <thead>
                <tr className="bg-gray-950 border-b border-gray-800">
                  <th className="px-2 sm:px-4 py-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all pending"
                      checked={(() => {
                        const pending = sortedRequests.filter((r) => r.status === "PENDING");
                        return pending.length > 0 && pending.every((r) => selectedIds.has(r.id));
                      })()}
                      onChange={(e) => {
                        const pending = sortedRequests.filter((r) => r.status === "PENDING").map((r) => r.id);
                        setSelectedIds(e.target.checked ? new Set(pending) : new Set());
                      }}
                      className="h-4 w-4 rounded border-gray-700 bg-gray-900 accent-amber-500"
                    />
                  </th>
                  {renderSortTh("Employee", "employee")}
                  {renderSortTh("Status", "status")}
                  {renderSortTh("Type", "type")}
                  {renderSortTh("Start", "startDate")}
                  {renderSortTh("End", "endDate")}
                  {renderSortTh("Days", "days")}
                  {renderSortTh("Applied", "createdAt")}
                  <th className="text-left text-xs sm:text-sm font-medium text-gray-400 px-2 sm:px-4 py-3 whitespace-nowrap">Reason</th>
                  <th className="text-left text-xs sm:text-sm font-medium text-gray-400 px-2 sm:px-4 py-3 whitespace-nowrap">Admin Comment</th>
                  <th className="text-left text-xs sm:text-sm font-medium text-gray-400 px-2 sm:px-4 py-3 whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {sortedRequests.map((request) => (
                  <tr key={request.id} className="bg-gray-950 hover:bg-gray-900 transition-colors">
                    <td className="px-2 sm:px-4 py-3 w-8">
                      {request.status === "PENDING" && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${request.employee.name} request`}
                          checked={selectedIds.has(request.id)}
                          onChange={() => togglePending(request.id)}
                          className="h-4 w-4 rounded border-gray-700 bg-gray-900 accent-amber-500"
                        />
                      )}
                    </td>
                    <td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-white whitespace-nowrap">
                      {request.employee.name}
                    </td>
                    <td className="px-2 sm:px-4 py-3 whitespace-nowrap">
                      <Badge className={`min-w-[88px] justify-center ${statusColors[request.status]}`}>
                        {request.status}
                      </Badge>
                    </td>
                    <td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-gray-300 whitespace-nowrap">
                      {typeName(request)}
                    </td>
                    <td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-gray-300 whitespace-nowrap">
                      {formatDate(request.startDate)}
                    </td>
                    <td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-gray-300 whitespace-nowrap">
                      {formatDate(request.endDate)}
                    </td>
                    <td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-gray-300 whitespace-nowrap">
                      {renderDaysDisplay(request)}
                    </td>
                    <td className="px-2 sm:px-4 py-3 text-xs sm:text-sm text-gray-300 whitespace-nowrap">
                      {formatDate(request.createdAt)}
                    </td>
                    <td className="px-2 sm:px-4 py-3">
                      {renderTextCell(request.reason, "Reason", request)}
                    </td>
                    <td className="px-2 sm:px-4 py-3">
                      {request.status === "APPROVED"
                        ? renderTextCell(request.approvalComment, "Admin comment", request, "text-green-400")
                        : request.status === "REJECTED"
                          ? renderTextCell(request.rejectionReason, "Rejection reason", request, "text-red-400")
                          : <span className="text-xs text-gray-500">—</span>}
                    </td>
                    <td className="px-2 sm:px-4 py-3 min-w-[180px]">
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        {renderDocButton(request)}
                        {request.status === "PENDING"
                          ? renderAdminPendingActions(request.id)
                          : (request.status === "APPROVED" || request.status === "REJECTED")
                            ? renderAdminResetActions(request.id)
                            : null
                        }
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {sortedRequests.length === 0 && (
              <div className="text-center py-12">
                <p className="text-gray-500">No leave requests found</p>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Staff View */
        <>
          {/* Mobile Cards */}
          <div className="sm:hidden space-y-3">
            {sortedRequests.map((request) => (
              <div key={request.id} className="bg-gray-950 border border-gray-800 rounded-lg p-4 space-y-2">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-gray-700 text-gray-300">{typeName(request)}</Badge>
                    {renderDocButton(request)}
                  </div>
                  <Badge className={`min-w-[88px] justify-center ${statusColors[request.status]}`}>{request.status}</Badge>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-400">
                  <Calendar className="h-3 w-3" />
                  <span>{formatDate(request.startDate)} — {formatDate(request.endDate)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span>{renderDaysDisplay(request)}</span>
                  <span>Applied {formatDate(request.createdAt)}</span>
                </div>
                {request.status === "PENDING" && renderStaffActions(request.id)}
              </div>
            ))}
            {sortedRequests.length === 0 && (
              <div className="text-center py-12">
                <p className="text-gray-500">No leave requests found</p>
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block rounded-lg border border-gray-800 overflow-x-auto">
            <table className="w-full min-w-[500px]">
              <thead>
                <tr className="bg-gray-950 border-b border-gray-800">
                  {renderSortTh("Type", "type")}
                  {renderSortTh("Start", "startDate")}
                  {renderSortTh("End", "endDate")}
                  {renderSortTh("Days", "days")}
                  {renderSortTh("Applied", "createdAt")}
                  {renderSortTh("Status", "status")}
                  <th className="text-left text-xs sm:text-sm font-medium text-gray-400 px-2 sm:px-4 py-3 whitespace-nowrap">Comment</th>
                  <th className="text-left text-xs sm:text-sm font-medium text-gray-400 px-2 sm:px-4 py-3 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {sortedRequests.map((request) => (
                  <tr key={request.id} className="bg-gray-950 hover:bg-gray-900 transition-colors">
                    <td className="px-4 py-3 text-sm text-gray-300 whitespace-nowrap">
                      {typeName(request)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-300 whitespace-nowrap">
                      {formatDate(request.startDate)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-300 whitespace-nowrap">
                      {formatDate(request.endDate)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-300">
                      {renderDaysDisplay(request)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-300 whitespace-nowrap">
                      {formatDate(request.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={`min-w-[88px] justify-center ${statusColors[request.status]}`}>
                        {request.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 max-w-[180px]">
                      {request.status === "APPROVED" && request.approvalComment ? (
                        <span className="text-xs text-green-400">{request.approvalComment}</span>
                      ) : request.status === "REJECTED" && request.rejectionReason ? (
                        <span className="text-xs text-red-400">{request.rejectionReason}</span>
                      ) : (
                        <span className="text-xs text-gray-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        {renderDocButton(request)}
                        {request.status === "PENDING" && renderStaffActions(request.id)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {sortedRequests.length === 0 && (
              <div className="text-center py-12">
                <p className="text-gray-500">No leave requests found</p>
              </div>
            )}
          </div>
        </>
      )}

      <TextViewDialog view={textView} onClose={() => setTextView(null)} />

      {previewDoc && (
        <DocumentPreviewModal
          open={!!previewDoc}
          onOpenChange={(open) => { if (!open) setPreviewDoc(null); }}
          url={previewDoc.url}
          fileName={previewDoc.fileName}
        />
      )}
    </div>
  );
}
