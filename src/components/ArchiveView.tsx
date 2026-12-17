import React, { useState, useMemo } from 'react';
import {
  AdminUser,
  RegistrationEvent,
  RegistrationSubmission,
  SystemLog
} from '../types';
import { SYSTEM_LOGS_SQL } from '../lib/supabase';
import {
  Archive,
  RotateCcw,
  Users,
  Activity,
  History,
  User,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  RefreshCw,
  ShieldCheck,
  Copy,
  Check,
  AlertTriangle,
  Building2,
  Layers,
  Clock,
  Sparkles
} from 'lucide-react';

interface ArchiveViewProps {
  events: RegistrationEvent[];
  submissions: RegistrationSubmission[];
  logs: SystemLog[];
  adminUsers?: AdminUser[];
  systemLogsTableMissing?: boolean;
  onRefreshLogs?: () => Promise<void> | void;
  onRestoreEvent: (eventId: string) => void;
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  events,
  submissions,
  logs,
  adminUsers = [],
  systemLogsTableMissing = false,
  onRefreshLogs,
  onRestoreEvent
}) => {
  const archivedEvents = events.filter(e => e.status === 'archived');

  // ── Timeline Filtering & Pagination State ──
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7days' | '30days'>('all');
  const [adminFilter, setAdminFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [batchEventFilter, setBatchEventFilter] = useState<string>('all');
  const logsPerPage = 10;

  const getSubmissionsForEvent = (eventId: string) => {
    return submissions.filter(s => s.eventId === eventId);
  };

  // ── Known admin accounts ──
  const knownAdminEmails = useMemo(() => {
    const emailSet = new Set<string>();
    for (const admin of adminUsers) {
      if (admin.email && admin.is_active) {
        emailSet.add(admin.email.trim().toLowerCase());
      }
    }
    for (const log of logs) {
      if (
        log.userEmail &&
        log.userEmail !== 'Unknown Admin' &&
        log.userEmail !== 'System Action'
      ) {
        emailSet.add(log.userEmail.trim().toLowerCase());
      }
    }
    return Array.from(emailSet).sort();
  }, [adminUsers, logs]);

  const handleRefresh = async () => {
    if (!onRefreshLogs) return;
    setIsRefreshing(true);
    try {
      await onRefreshLogs();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SYSTEM_LOGS_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  // ── Filter Logs by Date & Admin ──
  const filteredLogs = useMemo(() => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return logs.filter(log => {
      if (adminFilter !== 'all') {
        const logEmail = (log.userEmail || '').trim().toLowerCase();
        if (logEmail !== adminFilter) return false;
      }

      if (dateFilter === 'all') return true;

      const logDate = new Date(log.timestamp);
      if (dateFilter === 'today') return logDate >= startOfDay;

      const daysAgo = new Date(startOfDay);
      if (dateFilter === '7days') daysAgo.setDate(daysAgo.getDate() - 7);
      if (dateFilter === '30days') daysAgo.setDate(daysAgo.getDate() - 30);

      return logDate >= daysAgo;
    });
  }, [logs, dateFilter, adminFilter]);

  const totalPages = Math.ceil(filteredLogs.length / logsPerPage);
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * logsPerPage;
    return filteredLogs.slice(start, start + logsPerPage);
  }, [filteredLogs, currentPage]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [dateFilter, adminFilter]);

  // ── Active events + multi-batch tracker ──
  const activeEvents = useMemo(
    () => events.filter(e => e.status !== 'archived'),
    [events]
  );

  const multiBatchChurches = useMemo(() => {
    const activeEventIds = new Set(activeEvents.map(e => e.id));
    const relevantSubs = submissions.filter(s =>
      activeEventIds.has(s.eventId) &&
      (batchEventFilter === 'all' || s.eventId === batchEventFilter)
    );

    const groups = new Map<string, RegistrationSubmission[]>();

    const sorted = [...relevantSubs].sort(
      (a, b) =>
        new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime()
    );

    sorted.forEach(sub => {
      const key =
        sub.data.church_registration_code ||
        sub.data.f_church_name ||
        sub.data.f_company ||
        sub.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(sub);
    });

    return Array.from(groups.entries())
      .map(([code, group]) => {
        const primary = group[0];
        const latest = group[group.length - 1];
        const churchName = String(
          primary.data.f_church_name ||
            primary.data.f_company ||
            'Independent Church'
        );
        const totalCampers = group.reduce((acc, sub) => {
          const campers = (sub.data as any).campers;
          return acc + (Array.isArray(campers) ? campers.length : 0);
        }, 0);

        const latestTime = new Date(latest.submitted_at).getTime();
        const isRecent = Date.now() - latestTime < 48 * 60 * 60 * 1000;

        return {
          code: String(code),
          churchName,
          eventTitle:
            activeEvents.find(e => e.id === primary.eventId)?.title ||
            'Unknown Event',
          batches: group.length,
          latestBatchAt: latest.submitted_at,
          totalCampers,
          isRecent,
          hasMultiBatch: group.length > 1
        };
      })
      .filter(item => item.hasMultiBatch || item.isRecent)
      .sort((a, b) => {
        const tDiff =
          new Date(b.latestBatchAt).getTime() -
          new Date(a.latestBatchAt).getTime();
        if (tDiff !== 0) return tDiff;
        return b.batches - a.batches;
      });
  }, [submissions, activeEvents, batchEventFilter]);

  const multiBatchCount = multiBatchChurches.filter(c => c.hasMultiBatch).length;
  const recentBatchCount = multiBatchChurches.filter(c => c.isRecent).length;

  return (
    <div className="space-y-8 animate-fadeIn font-sans text-slate-100">

      {/* Header Banner */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-sm">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2">
          <Archive className="w-3.5 h-3.5" />
          Archive & History Vault
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          Past Events & <span className="text-amber-500">System Logs</span>
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          Review previous registration sites, historical attendee records, and
          activity timeline. Restore any archived site in 1 click.
        </p>
      </div>

      {/* Quick Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3 shadow-sm">
          <div className="p-2.5 rounded-xl bg-slate-800 text-amber-500">
            <Archive className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Archived Sites</div>
            <div className="text-xl font-black text-white">{archivedEvents.length}</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3 shadow-sm">
          <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Multi-Batch Churches</div>
            <div className="text-xl font-black text-amber-500">{multiBatchCount}</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3 shadow-sm">
          <div className="p-2.5 rounded-xl bg-gold-300/10 text-gold-300 border border-gold-300/20">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">New Batches (48h)</div>
            <div className="text-xl font-black text-gold-300">{recentBatchCount}</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3 shadow-sm">
          <div className="p-2.5 rounded-xl bg-slate-800 text-slate-300">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Log Entries</div>
            <div className="text-xl font-black text-white">{logs.length}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* ══════════ LEFT COLUMN ══════════
            System Usage History  →  Archived Sites below it
        */}
        <div className="lg:col-span-7 space-y-8">

          {/* ── 1. System Usage History ── */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-amber-500" />
                System Usage History
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
                  <User className="w-4 h-4 text-slate-500 shrink-0" />
                  <select
                    value={adminFilter}
                    onChange={e => setAdminFilter(e.target.value)}
                    className="bg-transparent text-xs sm:text-sm text-slate-200 focus:outline-none cursor-pointer max-w-[190px]"
                  >
                    <option value="all" className="bg-slate-900">All Admins</option>
                    {knownAdminEmails.map(email => (
                      <option key={email} value={email} className="bg-slate-900">
                        {email}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
                  <CalendarDays className="w-4 h-4 text-slate-500 shrink-0" />
                  <select
                    value={dateFilter}
                    onChange={e => setDateFilter(e.target.value as any)}
                    className="bg-transparent text-xs sm:text-sm text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="all" className="bg-slate-900">All Time</option>
                    <option value="today" className="bg-slate-900">Today</option>
                    <option value="7days" className="bg-slate-900">Last 7 Days</option>
                    <option value="30days" className="bg-slate-900">Last 30 Days</option>
                  </select>
                </div>

                {onRefreshLogs && (
                  <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    title="Refresh shared admin logs from Supabase"
                    className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-amber-400 hover:border-amber-500/40 transition disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  </button>
                )}
              </div>
            </div>

            {systemLogsTableMissing && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-200 space-y-1">
                      <p className="font-bold">
                        Shared Supabase log table (`system_logs`) not found
                      </p>
                      <p className="text-amber-200/80">
                        Logs are only saved in this browser&apos;s local storage until
                        `public.system_logs` is created in Supabase SQL Editor.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'Copied SQL' : 'Copy SQL'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-sm">
              {paginatedLogs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No activity logged for this time period.
                </p>
              ) : (
                <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-800">
                  {paginatedLogs.map(log => {
                    const logTime = new Date(log.timestamp).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    });

                    const dotColor =
                      log.type === 'success'
                        ? 'bg-amber-500'
                        : log.type === 'warning'
                        ? 'bg-red-400'
                        : log.type === 'error'
                        ? 'bg-red-500'
                        : 'bg-slate-500';

                    const displayEmail =
                      log.userEmail && log.userEmail !== 'Unknown Admin'
                        ? log.userEmail
                        : 'System / Unknown';

                    return (
                      <div key={log.id} className="relative">
                        <div
                          className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ${dotColor} border-2 border-slate-900 shadow-sm`}
                        />
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-white">
                              {log.action}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono whitespace-nowrap">
                              {logTime}
                            </span>
                          </div>
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-amber-400 border border-slate-700">
                              <User className="w-3 h-3" />
                              {displayEmail}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed mt-1">
                            {log.details}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </button>
                  <span className="text-xs text-slate-500 font-medium">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Known accounts chips */}
            {knownAdminEmails.length > 0 && (
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                    Known Accounts ({knownAdminEmails.length})
                  </span>
                  {adminFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setAdminFilter('all')}
                      className="text-[11px] font-semibold text-amber-400 hover:underline"
                    >
                      Show All
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {knownAdminEmails.map(email => {
                    const isSelected = adminFilter === email;
                    return (
                      <button
                        key={email}
                        type="button"
                        onClick={() => setAdminFilter(isSelected ? 'all' : email)}
                        className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        {email}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* ── 2. Archived Sites (MOVED HERE, below System Usage History) ── */}
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <History className="w-5 h-5 text-amber-500" />
              Archived Sites ({archivedEvents.length})
            </h2>

            {archivedEvents.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3 shadow-sm">
                <Archive className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-slate-400 text-sm">No events in the archive.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {archivedEvents.map(event => {
                  const subs = getSubmissionsForEvent(event.id);
                  const createdDate = new Date(event.created_at).toLocaleDateString(
                    [],
                    { month: 'short', day: 'numeric', year: 'numeric' }
                  );

                  return (
                    <div
                      key={event.id}
                      className="p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all flex flex-col gap-4 shadow-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 border border-slate-700 text-slate-400">
                            Archived
                          </span>
                          <span className="text-xs text-slate-500">
                            Created {createdDate}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white">
                          {event.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                          {event.description}
                        </p>
                        <div className="flex items-center gap-3 text-xs text-slate-400 mt-3 font-medium">
                          <span className="flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-amber-500" />{' '}
                            {subs.length} Registrants
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => onRestoreEvent(event.id)}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all shrink-0 shadow-md shadow-amber-500/20"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-950" />
                        <span>Restore to Active</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ══════════ RIGHT COLUMN ══════════
            Churches with New Batches
        */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-amber-500" />
              Churches with New Batches
            </h2>
            {activeEvents.length > 1 && (
              <select
                value={batchEventFilter}
                onChange={e => setBatchEventFilter(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-300 focus:outline-none focus:border-amber-500"
              >
                <option value="all">All Active Events</option>
                {activeEvents.map(ev => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Shows churches that submitted{' '}
            <strong className="text-amber-400">multiple batches</strong> of campers
            (or added a new batch within the last 48 hours) so you can quickly
            identify new entries.
          </p>

          {multiBatchChurches.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2 shadow-sm">
              <Layers className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-400">
                No multi-batch or recent new batches yet.
              </p>
              <p className="text-[11px] text-slate-500">
                Churches that add another batch will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {multiBatchChurches.map(item => {
                const latestDate = new Date(item.latestBatchAt).toLocaleString(
                  [],
                  {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  }
                );

                return (
                  <div
                    key={item.code}
                    className={`p-4 rounded-2xl border shadow-sm transition ${
                      item.isRecent
                        ? 'bg-amber-500/5 border-amber-500/40'
                        : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                          <h3 className="font-bold text-white text-sm truncate">
                            {item.churchName}
                          </h3>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {item.code}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {item.hasMultiBatch && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 border border-amber-500/30 text-amber-400 uppercase">
                            <Layers className="w-3 h-3" />
                            {item.batches} Batches
                          </span>
                        )}
                        {item.isRecent && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold-300/10 border border-gold-300/30 text-gold-300 uppercase">
                            <Sparkles className="w-3 h-3" />
                            New Batch
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 mb-2">
                      <div className="flex items-center gap-1">
                        <Users className="w-3 h-3 text-slate-500" />
                        <span>
                          <span className="text-white font-bold">
                            {item.totalCampers}
                          </span>{' '}
                          Campers total
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        <span className="truncate">{latestDate}</span>
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-500 border-t border-slate-800 pt-2 mt-2">
                      Event:{' '}
                      <span className="text-slate-300 font-medium">
                        {item.eventTitle}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  );
};

export default ArchiveView;