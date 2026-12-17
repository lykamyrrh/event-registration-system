import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  RegistrationEvent,
  RegistrationSubmission,
  SystemLog,
  AdminUser,
  SupabaseConfig,
  FormTemplate,
  CamperItem
} from './types';
import type { SubmissionStatus } from './types';
import { getSupabaseClient, getSavedSupabaseConfig } from './lib/supabase';
import {
  AuthUser,
  Permissions,
  getPermissions,
  getStoredUser,
  logoutUser,
  getKnownUsers
} from './lib/auth';

// Components
import { Navbar } from './components/Navbar';
import { EventsView } from './components/EventsView';
import { TemplatesView } from './components/TemplatesView';
import { SubmissionsView } from './components/SubmissionsView';
import { EventDataView } from './components/EventDataView';
import { ArchiveView } from './components/ArchiveView';
import { FormBuilderModal } from './components/FormBuilderModal';
import { PublicRegistrationPage } from './components/PublicRegistrationPage';
import { SupabaseModal } from './components/SupabaseModal';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { CamperListPage } from './components/CamperListPage';
import { LoginPage } from './components/LoginPage';
import { ToastContainer } from './components/ToastContainer';
import { toast } from './lib/toast';

// ─────────────────────────────────────────────────────────────
// Constants & helpers
// ─────────────────────────────────────────────────────────────

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PUBLIC_FORM_HASH_RE = /^#\/form\/([a-zA-Z0-9-]+)$/;
const CAMPER_LIST_HASH_RE = /^#\/campers\/([a-zA-Z0-9-]+)$/;

const safeRandomUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const makeLogId = (): string =>
  `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const isMissingTableError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
};

const mapCamperRow = (c: any): CamperItem => ({
  id: c.id,
  fullName: c.full_name || '',
  badgeName: c.badge_name || '',
  age: c.age != null ? String(c.age) : '',
  gradeLevel: c.grade_level || 'junior high',
  gender: c.gender || 'male'
});

// Syncs a submission's campers by id (no delete-all/re-insert):
//   existing id in list  -> updated in place
//   id not in the DB yet -> inserted (DB generates the id)
//   DB row not in list   -> deleted (last, so a failure earlier never loses data)
// Returns the saved campers carrying their real DB ids, or null on any failure.
const persistCampers = async (
  client: ReturnType<typeof getSupabaseClient> | null,
  submissionId: string,
  eventId: string,
  campers: CamperItem[]
): Promise<CamperItem[] | null> => {
  if (!client) return null;

  const { data: existing, error: selErr } = await client
    .from('campers')
    .select('id')
    .eq('submission_id', submissionId);
  if (selErr) {
    console.warn('Supabase campers select error:', selErr);
    return null;
  }
  const existingIds = new Set<string>((existing ?? []).map((r: any) => r.id as string));

  const toRow = (c: CamperItem, idx: number) => ({
    submission_id: submissionId,
    event_id: eventId,
    full_name: c.fullName || 'Unnamed',
    badge_name: c.badgeName || null,
    age: c.age || null,
    grade_level: c.gradeLevel || null,
    gender: c.gender || null,
    sort_order: idx
  });

  const toUpdate: { c: CamperItem; idx: number }[] = [];
  const toInsert: { c: CamperItem; idx: number }[] = [];
  (campers ?? []).forEach((c, idx) => {
    if (c.id && existingIds.has(c.id)) toUpdate.push({ c, idx });
    else toInsert.push({ c, idx });
  });

  const keptIds = new Set(toUpdate.map(({ c }) => c.id));
  const removedIds = [...existingIds].filter(id => !keptIds.has(id));

  // 1. Update existing rows in place (needs an UPDATE policy on campers)
  if (toUpdate.length) {
    const { data: upd, error: updErr } = await client
      .from('campers')
      .upsert(
        toUpdate.map(({ c, idx }) => ({ id: c.id, ...toRow(c, idx) })),
        { onConflict: 'id' }
      )
      .select('id');
    if (updErr) {
      console.warn('Supabase campers update error:', updErr);
      return null;
    }
    if (!upd || upd.length !== toUpdate.length) {
      console.warn('Supabase campers update affected fewer rows than expected (RLS?)');
      return null;
    }
  }

  // 2. Insert new rows
  const newIdByOrder = new Map<number, string>();
  if (toInsert.length) {
    const { data: ins, error: insErr } = await client
      .from('campers')
      .insert(toInsert.map(({ c, idx }) => toRow(c, idx)))
      .select('id, sort_order');
    if (insErr) {
      console.warn('Supabase campers insert error:', insErr);
      return null;
    }
    (ins ?? []).forEach((r: any) => newIdByOrder.set(r.sort_order, r.id));
  }

  // 3. Delete rows that were removed from the roster
  if (removedIds.length) {
    const { data: del, error: delErr } = await client
      .from('campers')
      .delete()
      .in('id', removedIds)
      .select('id');
    if (delErr) {
      console.warn('Supabase campers delete error:', delErr);
      return null;
    }
    if (!del || del.length !== removedIds.length) {
      console.warn('Supabase campers delete affected fewer rows than expected (RLS?)');
      return null;
    }
  }

  return (campers ?? []).map((c, idx) =>
    newIdByOrder.has(idx) && !existingIds.has(c.id)
      ? { ...c, id: newIdByOrder.get(idx) as string }
      : c
  );
};

// ─────────────────────────────────────────────────────────────
// App
// ─────────────────────────────────────────────────────────────

export function App() {
  // ── Authentication (hardcoded, role-based) ─────────────────

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() =>
    getStoredUser()
  );

  const permissions: Permissions | null = currentUser
    ? getPermissions(currentUser.role)
    : null;

  const hasLoggedInRef = useRef<string | null>(null);

  // ── Main navigation ────────────────────────────────────────

  const [activeTab, setActiveTab] = useState<
    'events' | 'templates' | 'submissions' | 'archive' | 'supabase'
  >('events');

  // ── Persistent State ───────────────────────────────────────

  const [events, setEvents] = useState<RegistrationEvent[]>([]);
  const [submissions, setSubmissions] = useState<RegistrationSubmission[]>([]);
  // Always-current mirror of `submissions` so async handlers never read a stale closure
  const submissionsRef = useRef<RegistrationSubmission[]>([]);
  submissionsRef.current = submissions;
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [systemLogsTableMissing, setSystemLogsTableMissing] = useState(false);
  const systemLogsMissingRef = useRef(false);
  const [logs, setLogs] = useState<SystemLog[]>(() => {
    const saved = localStorage.getItem('aurum_logs');
    return saved ? JSON.parse(saved) : [];
  });
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(
    getSavedSupabaseConfig
  );

  // ── Modals & navigation state ──────────────────────────────

  const [isFormBuilderOpen, setIsFormBuilderOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<
    Partial<RegistrationEvent> | undefined
  >(undefined);
  const [isAIAssistantOpen, setIsAIAssistantOpen] = useState(false);
  const [publicEventId, setPublicEventId] = useState<string | null>(null);
  const [selectedSubmissionsEventId] = useState<string | undefined>(undefined);
  const [camperListEventId, setCamperListEventId] = useState<string | null>(null);
  const [eventDataViewId, setEventDataViewId] = useState<string | null>(null);
  const hasSyncedRef = useRef(false);

  // ═══════════════════════════════════════════════════════════
  // Logging
  // ═══════════════════════════════════════════════════════════

  const pushLog = useCallback(
    async (
      action: string,
      details: string,
      type: SystemLog['type'],
      eventId?: string
    ): Promise<void> => {
      const actor = currentUser?.displayName || 'System Action';

      const newLog: SystemLog = {
        id: makeLogId(),
        timestamp: new Date().toISOString(),
        action,
        details,
        eventId,
        type,
        userEmail: actor
      };

      setLogs(prev => [newLog, ...prev]);

      const client = getSupabaseClient();
      if (client && !systemLogsMissingRef.current) {
        const { error } = await client.from('system_logs').insert({
          id: newLog.id,
          timestamp: newLog.timestamp,
          action: newLog.action,
          details: newLog.details,
          event_id: newLog.eventId || null,
          type: newLog.type,
          user_email: newLog.userEmail || null
        });

        if (error) {
          if (isMissingTableError(error)) {
            systemLogsMissingRef.current = true;
            setSystemLogsTableMissing(true);
          } else {
            console.warn('Supabase system_logs insert error:', error);
          }
        }
      }
    },
    [currentUser?.displayName]
  );

  // Log login once per session
  useEffect(() => {
    if (currentUser && hasLoggedInRef.current !== currentUser.username) {
      hasLoggedInRef.current = currentUser.username;
      void pushLog(
        'Admin Login',
        `${currentUser.displayName} (${currentUser.username}) signed in.`,
        'success'
      );
    }
    if (!currentUser) {
      hasLoggedInRef.current = null;
    }
  }, [currentUser, pushLog]);

  // ── Persist local logs ─────────────────────────────────────

  useEffect(() => {
    localStorage.setItem('aurum_logs', JSON.stringify(logs));
  }, [logs]);

  // ═══════════════════════════════════════════════════════════
  // Role guard for activeTab (safety net)
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    if (!permissions) return;
    if (activeTab === 'templates' && !permissions.canManageTemplates)
      setActiveTab('events');
    if (activeTab === 'archive' && !permissions.canArchive)
      setActiveTab('events');
    if (activeTab === 'supabase' && !permissions.canEditEventForm)
      setActiveTab('events');
  }, [activeTab, permissions]);

  // ═══════════════════════════════════════════════════════════
  // Load shared logs & admin users from Supabase
  // ═══════════════════════════════════════════════════════════

  const refreshAdminLogs = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !currentUser) return;

    // Hardcoded known users (archive display)
    setAdminUsers(
      getKnownUsers().map(u => ({
        id: u.username,
        email: `${u.displayName} (@${u.username})`,
        is_active: true
      }))
    );

    const { data: logRows, error: logError } = await client
      .from('system_logs')
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(250);

    if (logError) {
      if (isMissingTableError(logError)) {
        systemLogsMissingRef.current = true;
        setSystemLogsTableMissing(true);
      } else {
        console.warn('Supabase system_logs load error:', logError);
      }
    } else if (logRows) {
      systemLogsMissingRef.current = false;
      setSystemLogsTableMissing(false);

      const remoteLogs: SystemLog[] = logRows.map((row: any) => ({
        id: row.id,
        timestamp: row.timestamp,
        action: row.action,
        details: row.details,
        eventId: row.event_id || undefined,
        type: row.type || 'info',
        userEmail: row.user_email || undefined
      }));

      setLogs(prev => {
        const merged = new Map<string, SystemLog>();
        for (const item of remoteLogs) merged.set(item.id, item);
        for (const item of prev) if (!merged.has(item.id)) merged.set(item.id, item);
        return Array.from(merged.values()).sort(
          (a, b) =>
            new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
      });
    }
  }, [currentUser]);

  // ═══════════════════════════════════════════════════════════
  // Load events + registrations + campers
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    if (!currentUser) {
      setEvents([]);
      setSubmissions([]);
      setAdminUsers([]);
      return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    let cancelled = false;

    const loadFromSupabase = async () => {
      const [
        { data: eventRows, error: eventError },
        { data: registrationRows, error: registrationError }
      ] = await Promise.all([
        client.from('events').select('*').order('created_at', { ascending: false }),
        client
          .from('registrations')
          .select(`
            *,
            campers (id, submission_id, full_name, badge_name, age, grade_level, gender, sort_order)
          `)
          .order('submitted_at', { ascending: false })
      ]);

      if (cancelled) return;

      if (eventError) {
        console.warn('Supabase events load error:', eventError);
      } else if (eventRows) {
        const mappedEvents = eventRows.map((row: any) => ({
          id: row.id,
          title: row.title,
          slug: row.slug,
          type: row.type,
          category: row.category,
          description: row.description || '',
          location: row.location || undefined,
          eventDate: row.event_date || undefined,
          status: row.status,
          themeBanner: row.theme_banner || undefined,
          fields: Array.isArray(row.fields) ? row.fields : [],
          created_at: row.created_at,
          last_used_at: row.last_used_at,
          maxRegistrations: row.max_registrations ?? undefined,
          submitButtonText: row.submit_button_text ?? undefined,
          successMessage: row.success_message ?? undefined,
          externalLink: row.external_link ?? undefined,
          isMultiPart: row.is_multi_part ?? undefined
        }));
        if (!hasSyncedRef.current) hasSyncedRef.current = true;
        setEvents(mappedEvents);
      }

      if (registrationError) {
        console.warn('Supabase registrations load error:', registrationError);
      } else if (registrationRows) {
        const mappedSubmissions = registrationRows.map((row: any) => ({
          id: row.id,
          eventId: row.event_id,
          submitted_at: row.submitted_at,
          status: row.status,
          data: row.data || {},
          notes: row.notes || undefined,
          campers: Array.isArray(row.campers)
            ? row.campers
                .slice()
                .sort(
                  (a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
                )
                .map(mapCamperRow)
            : []
        }));
        setSubmissions(mappedSubmissions);
      }

      await refreshAdminLogs();
    };

    void loadFromSupabase();
    return () => {
      cancelled = true;
    };
  }, [supabaseConfig?.url, supabaseConfig?.anonKey, currentUser, refreshAdminLogs]);

  useEffect(() => {
    if (activeTab === 'archive' && currentUser && permissions?.canArchive) {
      void refreshAdminLogs();
    }
  }, [activeTab, currentUser, permissions?.canArchive, refreshAdminLogs]);

  // ── Hash routing ──────────────────────────────────────────

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash || '';
      const camperMatch = hash.match(CAMPER_LIST_HASH_RE);
      if (camperMatch) {
        setCamperListEventId(camperMatch[1]);
        setPublicEventId(null);
        return;
      }
      const formMatch = hash.match(PUBLIC_FORM_HASH_RE);
      setPublicEventId(formMatch ? formMatch[1] : null);
      setCamperListEventId(null);
    };
    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // ── Handler: Save Event (admin only) ──────────────────────

  const handleSaveEvent = async (
    savedEvent: RegistrationEvent
  ): Promise<boolean> => {
    if (!permissions?.canEditEventForm) {
      toast.error('Permission denied', 'You cannot create or edit events.');
      return false;
    }

    const client = getSupabaseClient();
    if (!client) {
      toast.error('Database unavailable', 'Could not connect to Supabase. Try again.');
      return false;
    }

    const existingEvent = events.find(e => e.id === savedEvent.id);
    const now = new Date().toISOString();

    const eventId =
      existingEvent?.id && UUID_RE.test(existingEvent.id)
        ? existingEvent.id
        : savedEvent.id && UUID_RE.test(savedEvent.id)
          ? savedEvent.id
          : safeRandomUUID();

    const eventToSave: RegistrationEvent = {
      ...savedEvent,
      id: eventId,
      created_at: existingEvent?.created_at || savedEvent.created_at || now,
      last_used_at: now
    };

    const dbRowFull = {
      id: eventToSave.id,
      title: eventToSave.title,
      slug: eventToSave.slug,
      type: eventToSave.type,
      category: eventToSave.category,
      description: eventToSave.description,
      location: eventToSave.location || null,
      event_date: eventToSave.eventDate || null,
      status: eventToSave.status,
      fields: eventToSave.fields || [],
      max_registrations: eventToSave.maxRegistrations ?? null,
      submit_button_text: eventToSave.submitButtonText || null,
      success_message: eventToSave.successMessage || null,
      external_link: eventToSave.externalLink ?? null,
      is_multi_part: eventToSave.isMultiPart ?? false,
      created_at: eventToSave.created_at,
      last_used_at: eventToSave.last_used_at
    };

    const dbRowCore = {
      id: eventToSave.id,
      title: eventToSave.title,
      slug: eventToSave.slug,
      type: eventToSave.type,
      category: eventToSave.category,
      description: eventToSave.description,
      location: eventToSave.location || null,
      event_date: eventToSave.eventDate || null,
      status: eventToSave.status,
      fields: eventToSave.fields || [],
      max_registrations: eventToSave.maxRegistrations ?? null,
      submit_button_text: eventToSave.submitButtonText || null,
      success_message: eventToSave.successMessage || null,
      created_at: eventToSave.created_at,
      last_used_at: eventToSave.last_used_at
    };

    let persistedRow: any = null;
    let error: any = null;

    const attemptUpsert = async (row: Record<string, any>) =>
      client.from('events').upsert(row, { onConflict: 'id' }).select('*').single();

    ({ data: persistedRow, error } = await attemptUpsert(dbRowFull));
    if (
      error &&
      (error.message?.includes('external_link') ||
        error.message?.includes('is_multi_part') ||
        error.code === '42703')
    ) {
      ({ data: persistedRow, error } = await attemptUpsert(dbRowCore));
    }
    if (error && (error.code === '23505' || error.message?.includes('events_slug_key'))) {
      const suffix = `-${Date.now().toString(36)}`;
      const dedup = eventToSave.slug + suffix;
      eventToSave.slug = dedup;
      dbRowFull.slug = dedup;
      dbRowCore.slug = dedup;
      ({ data: persistedRow, error } = await attemptUpsert(dbRowFull));
      if (
        error &&
        (error.message?.includes('external_link') ||
          error.message?.includes('is_multi_part') ||
          error.code === '42703')
      ) {
        ({ data: persistedRow, error } = await attemptUpsert(dbRowCore));
      }
    }

    if (error || !persistedRow) {
      console.error('Supabase event save error:', error);
      toast.error(
        'Event not saved',
        error?.message || 'Supabase did not respond.'
      );
      return false;
    }

    const persistedEvent: RegistrationEvent = {
      id: persistedRow.id,
      title: persistedRow.title,
      slug: persistedRow.slug,
      type: persistedRow.type,
      category: persistedRow.category,
      description: persistedRow.description || '',
      location: persistedRow.location || undefined,
      eventDate: persistedRow.event_date || undefined,
      status: persistedRow.status,
      themeBanner: persistedRow.theme_banner || undefined,
      fields: Array.isArray(persistedRow.fields) ? persistedRow.fields : [],
      created_at: persistedRow.created_at,
      last_used_at: persistedRow.last_used_at,
      maxRegistrations: persistedRow.max_registrations ?? undefined,
      submitButtonText: persistedRow.submit_button_text ?? undefined,
      successMessage: persistedRow.success_message ?? undefined,
      externalLink: persistedRow.external_link ?? eventToSave.externalLink ?? undefined,
      isMultiPart: persistedRow.is_multi_part ?? eventToSave.isMultiPart ?? undefined
    };

    setEvents(prev => {
      const exists = prev.some(e => e.id === persistedEvent.id);
      return exists
        ? prev.map(e => (e.id === persistedEvent.id ? persistedEvent : e))
        : [persistedEvent, ...prev];
    });

    toast.success(
      existingEvent ? 'Event updated' : 'Event created',
      `"${persistedEvent.title}" is now live.`
    );

    setIsFormBuilderOpen(false);
    setEditingEvent(undefined);

    pushLog(
      existingEvent ? 'Event Updated' : 'Event Created',
      existingEvent
        ? `Updated registration site "${persistedEvent.title}"`
        : `Created new registration site "${persistedEvent.title}"`,
      'info',
      persistedEvent.id
    );

    return true;
  };

  // ── Handler: Select Template (admin only) ─────────────────

  const handleSelectTemplate = (template: FormTemplate) => {
    if (!permissions?.canManageTemplates) return;
    const draft: Partial<RegistrationEvent> = {
      title: template.defaultTitle,
      type: template.defaultType,
      category: template.category,
      description: template.defaultDescription,
      fields: template.fields,
      submitButtonText:
        template.defaultType === 'pre-registration'
          ? 'Submit Pre-Registration'
          : 'Confirm Registration',
      successMessage:
        'Thank you! Your registration details have been received.'
    };
    setEditingEvent(draft);
    setIsFormBuilderOpen(true);
  };

  // ── Handler: Archive Event (admin only) ───────────────────

  const handleArchiveEvent = async (eventId: string) => {
    if (!permissions?.canArchive) {
      toast.error('Permission denied', 'You cannot archive events.');
      return;
    }
    const ev = events.find(e => e.id === eventId);
    if (!ev) return;

    setEvents(prev =>
      prev.map(e => (e.id === eventId ? { ...e, status: 'archived' as const } : e))
    );

    pushLog(
      'Event Archived',
      `Archived site "${ev.title}" to History Vault`,
      'warning',
      eventId
    );

    const client = getSupabaseClient();
    if (client) {
      const { error } = await client
        .from('events')
        .update({ status: 'archived' })
        .eq('id', eventId);
      if (error) {
        console.warn('Supabase archive error:', error);
        toast.error('Archive failed', error.message);
        return;
      }
    }
    toast.success('Event archived', `"${ev.title}" moved to Archive.`);
  };

  // ── Handler: Delete Event (admin only) ────────────────────

  const handleDeleteEvent = async (eventId: string) => {
    if (!permissions?.canDeleteChurch) {
      toast.error('Permission denied', 'You cannot delete events.');
      return;
    }
    const ev = events.find(e => e.id === eventId);
    if (!ev) return;

    const confirmed = window.confirm(
      `Are you sure you want to PERMANENTLY DELETE "${ev.title}"?\n\nThis will delete the event AND all ${
        submissions.filter(s => s.eventId === eventId).length
      } registration(s) and camper records associated with it. This cannot be undone.`
    );
    if (!confirmed) return;

    const client = getSupabaseClient();
    if (client) {
      const { error: camperErr } = await client
        .from('campers')
        .delete()
        .eq('event_id', eventId);
      if (camperErr) console.warn('Error deleting campers:', camperErr);

      const { error: regErr } = await client
        .from('registrations')
        .delete()
        .eq('event_id', eventId);
      if (regErr) {
        toast.error('Delete failed', `Could not delete registrations: ${regErr.message}`);
        return;
      }

      const { error: eventErr } = await client
        .from('events')
        .delete()
        .eq('id', eventId);
      if (eventErr) {
        toast.error('Delete failed', `Could not delete event: ${eventErr.message}`);
        return;
      }
    }

    setEvents(prev => prev.filter(e => e.id !== eventId));
    setSubmissions(prev => prev.filter(s => s.eventId !== eventId));

    pushLog(
      'Event Deleted',
      `Permanently deleted site "${ev.title}" and all associated records`,
      'error',
      eventId
    );
    toast.success('Event deleted', `"${ev.title}" removed permanently.`);
  };

  // ── Handler: Restore Event (admin only) ───────────────────

  const handleRestoreEvent = async (eventId: string) => {
    if (!permissions?.canArchive) {
      toast.error('Permission denied', 'You cannot restore events.');
      return;
    }
    const ev = events.find(e => e.id === eventId);
    if (!ev) return;

    setEvents(prev =>
      prev.map(e => (e.id === eventId ? { ...e, status: 'active' as const } : e))
    );

    pushLog(
      'Event Restored',
      `Restored site "${ev.title}" back to active dashboard`,
      'success',
      eventId
    );

    const client = getSupabaseClient();
    if (client) {
      const { error } = await client
        .from('events')
        .update({ status: 'active' })
        .eq('id', eventId);
      if (error) {
        console.warn('Supabase restore error:', error);
        toast.error('Restore failed', error.message);
        return;
      }
    }
    toast.success('Event restored', `"${ev.title}" is active again.`);
  };

  // ── Handler: Update Submission Data (admin + manager) ─────

  const handleUpdateSubmissionData = async (
    submissionId: string,
    updatedData: Record<string, any>,
    updatedNotes?: string,
    updatedStatus?: SubmissionStatus,
    updatedCampers?: CamperItem[],
    showSuccessToast = true
  ): Promise<boolean> => {
    if (!permissions?.canEditCamperDetails) {
      toast.error('Permission denied', 'You cannot edit camper or submission details.');
      return false;
    }

    const client = getSupabaseClient();
    if (!client) {
      toast.error('Database unavailable', 'Could not connect to Supabase. Try again.');
      return false;
    }

    // 1. Persist the registration row FIRST
    const patch: Record<string, any> = { data: updatedData };
    if (updatedNotes !== undefined) patch.notes = updatedNotes;
    if (updatedStatus !== undefined) patch.status = updatedStatus;

    // .select('id') lets us detect "0 rows updated" (e.g. RLS silently blocking the write)
    const { data: updatedRows, error } = await client
      .from('registrations')
      .update(patch)
      .eq('id', submissionId)
      .select('id');

    if (error) {
      console.warn('Supabase submission update error:', error);
      toast.error('Save failed', error.message);
      return false;
    }
    if (!updatedRows || updatedRows.length === 0) {
      console.warn('Supabase submission update affected 0 rows for id:', submissionId);
      toast.error('Save failed', 'No matching record was updated. Check your permissions and try again.');
      return false;
    }

    // 2. Persist campers (read eventId from the ref, not a stale closure)
    let savedCampers: CamperItem[] | undefined = updatedCampers;
    if (updatedCampers !== undefined) {
      const sub = submissionsRef.current.find(s => s.id === submissionId);
      const result = await persistCampers(
        client,
        submissionId,
        sub?.eventId || '',
        updatedCampers
      );
      if (!result) {
        toast.error('Save failed', 'Could not save the camper roster. Please try again.');
        return false;
      }
      savedCampers = result; // carries real DB ids, so the next save updates in place
    }

    // 3. Only now that Supabase succeeded, update local state
    setSubmissions(prev =>
      prev.map(s => {
        if (s.id !== submissionId) return s;
        return {
          ...s,
          data: updatedData,
          notes: updatedNotes ?? s.notes,
          status: updatedStatus ?? s.status,
          campers: savedCampers ?? s.campers
        };
      })
    );

    if (showSuccessToast) {
      toast.success('Saved', 'Changes saved to Supabase.');
    }
    return true;
  };

  // ── Handler: Update Submission Status (admin + manager) ───

  const handleUpdateSubmissionStatus = (
    submissionId: string,
    newStatus: SubmissionStatus
  ) => {
    if (!permissions?.canConfirmPayment) {
      toast.error('Permission denied', 'You cannot change submission status.');
      return;
    }

    setSubmissions(prev =>
      prev.map(s => (s.id === submissionId ? { ...s, status: newStatus } : s))
    );

    const client = getSupabaseClient();
    if (client) {
      client
        .from('registrations')
        .update({ status: newStatus })
        .eq('id', submissionId)
        .then(({ error }) => {
          if (error) {
            console.warn('Supabase submission status update error:', error);
            toast.error('Update failed', error.message);
          } else {
            toast.success('Status updated', `Marked as ${newStatus}.`);
          }
        });
    }
  };

  // ── Handler: Delete Submission (admin only) ───────────────

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!permissions?.canDeleteChurch) {
      toast.error('Permission denied', 'You cannot delete church entries.');
      return;
    }

    const client = getSupabaseClient();
    if (client) {
      const { error: camperErr } = await client
        .from('campers')
        .delete()
        .eq('submission_id', submissionId);
      if (camperErr) console.warn('Supabase campers delete error:', camperErr);

      const { error: regErr } = await client
        .from('registrations')
        .delete()
        .eq('id', submissionId);
      if (regErr) {
        console.error('Supabase submission delete error:', regErr);
        toast.error('Delete failed', regErr.message);
        return;
      }
    }

    setSubmissions(prev => prev.filter(s => s.id !== submissionId));
    toast.success('Entry deleted', 'Church submission removed.');
  };

  // ── AI Assistant Router (admin only) ──────────────────────

  const handleAIAction = (actionType: string, payload?: any) => {
    if (!permissions?.canEditEventForm) return;
    if (actionType === 'create_event' && payload && typeof payload === 'object') {
      setEditingEvent(payload);
      setIsFormBuilderOpen(true);
      setIsAIAssistantOpen(false);
    } else if (actionType === 'open_templates') {
      setActiveTab('templates');
      setIsAIAssistantOpen(false);
    } else if (actionType === 'open_table') {
      setEventDataViewId(null);
      setActiveTab('submissions');
      setIsAIAssistantOpen(false);
    } else if (actionType === 'open_archive') {
      setActiveTab('archive');
      setIsAIAssistantOpen(false);
    } else if (actionType === 'open_supabase') {
      setActiveTab('supabase');
      setIsAIAssistantOpen(false);
    }
  };

  // ── Handler: Logout ───────────────────────────────────────

  const handleLogout = async () => {
    if (currentUser) {
      await pushLog(
        'Admin Logout',
        `${currentUser.displayName} (${currentUser.username}) signed out.`,
        'info'
      );
    }

    logoutUser();
    hasLoggedInRef.current = null;
    setCurrentUser(null);
    setEvents([]);
    setSubmissions([]);
    setAdminUsers([]);
    setActiveTab('events');
    setIsFormBuilderOpen(false);
    setEditingEvent(undefined);
    setIsAIAssistantOpen(false);
    setEventDataViewId(null);
  };

  // ═══════════════════════════════════════════════════════════
  // PUBLIC ROUTES
  // ═══════════════════════════════════════════════════════════

  if (camperListEventId) {
    return <CamperListPage eventId={camperListEventId} />;
  }

  if (publicEventId) {
    return (
      <PublicRegistrationPage
        eventId={publicEventId}
        onBackToDashboard={() => {
          window.location.hash = '';
          setPublicEventId(null);
        }}
      />
    );
  }

  // ═══════════════════════════════════════════════════════════
  // AUTH GUARD
  // ═══════════════════════════════════════════════════════════

  if (!currentUser || !permissions) {
    return <LoginPage onAuthenticated={user => setCurrentUser(user)} />;
  }

  // ═══════════════════════════════════════════════════════════
  // ADMIN DASHBOARD
  // ═══════════════════════════════════════════════════════════

  const eventDataViewEvent = eventDataViewId
    ? events.find(e => e.id === eventDataViewId) || null
    : null;

  return (
    <div className="min-h-screen min-h-dvh bg-[#070d19] text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950">
      <Navbar
        activeTab={activeTab}
        setActiveTab={tab => {
          setEventDataViewId(null);
          setActiveTab(tab);
        }}
        onOpenNewEvent={() => {
          if (!permissions.canEditEventForm) return;
          setEditingEvent(undefined);
          setIsFormBuilderOpen(true);
        }}
        onToggleAIAssistant={() => {
          if (!permissions.canEditEventForm) return;
          setIsAIAssistantOpen(!isAIAssistantOpen);
        }}
        onLogout={handleLogout}
        user={currentUser}
        permissions={permissions}
        supabaseConfig={supabaseConfig}
        eventsCount={events.filter(e => e.status !== 'archived').length}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {eventDataViewEvent ? (
          <EventDataView
            event={eventDataViewEvent}
            submissions={submissions.filter(s => s.eventId === eventDataViewEvent.id)}
            onBack={() => setEventDataViewId(null)}
            onUpdateSubmissionStatus={handleUpdateSubmissionStatus}
            onUpdateSubmissionData={handleUpdateSubmissionData}
            onDeleteSubmission={handleDeleteSubmission}
            permissions={permissions}
          />
        ) : (
          <>
            {activeTab === 'events' && (
              <EventsView
                events={events}
                submissions={submissions}
                onOpenNewEvent={() => {
                  if (!permissions.canEditEventForm) return;
                  setEditingEvent(undefined);
                  setIsFormBuilderOpen(true);
                }}
                onEditEvent={event => {
                  if (!permissions.canEditEventForm) return;
                  setEditingEvent(event);
                  setIsFormBuilderOpen(true);
                }}
                onArchiveEvent={handleArchiveEvent}
                onDeleteEvent={handleDeleteEvent}
                onOpenPublicForm={event => {
                  window.location.hash = `/form/${event.id}`;
                }}
                onViewSubmissions={eventId => {
                  setEventDataViewId(eventId);
                }}
                permissions={permissions}
              />
            )}

            {activeTab === 'templates' && permissions.canManageTemplates && (
              <TemplatesView onSelectTemplate={handleSelectTemplate} />
            )}

            {activeTab === 'submissions' && (
              <SubmissionsView
                events={events}
                submissions={submissions}
                selectedEventId={selectedSubmissionsEventId}
                permissions={permissions}
              />
            )}

            {activeTab === 'archive' && permissions.canArchive && (
              <ArchiveView
                events={events}
                submissions={submissions}
                logs={logs}
                adminUsers={adminUsers}
                systemLogsTableMissing={systemLogsTableMissing}
                onRefreshLogs={refreshAdminLogs}
                onRestoreEvent={handleRestoreEvent}
              />
            )}

            {activeTab === 'supabase' && permissions.canEditEventForm && (
              <div className="py-4">
                <SupabaseModal
                  config={supabaseConfig}
                  onClose={() => setActiveTab('events')}
                  onUpdateConfig={newConfig => setSupabaseConfig(newConfig)}
                />
              </div>
            )}
          </>
        )}
      </main>

      {isFormBuilderOpen && permissions.canEditEventForm && (
        <FormBuilderModal
          initialEvent={editingEvent}
          onClose={() => {
            setIsFormBuilderOpen(false);
            setEditingEvent(undefined);
          }}
          onSave={handleSaveEvent}
        />
      )}

      {isAIAssistantOpen && permissions.canEditEventForm && (
        <AIAssistantDrawer
          isOpen={isAIAssistantOpen}
          onClose={() => setIsAIAssistantOpen(false)}
          events={events}
          totalSubmissions={submissions.length}
          onSelectAction={handleAIAction}
        />
      )}

      <footer className="glass-panel border-t border-slate-800/80 py-6 mt-12 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-serif font-bold text-amber-300">MYRRH REGISTRY</span>
            <span>• Event & Registration Platform</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <span>Supabase DB Enabled</span>
            <span>Vercel Deployed</span>
            <span>Lyka Colinares</span>
          </div>
        </div>
      </footer>
      {/* Global toast stack */}
      <ToastContainer />
    </div>
  );
}

export default App;