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

// ─────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PUBLIC_FORM_HASH_RE = /^#\/form\/([a-zA-Z0-9-]+)$/;
const CAMPER_LIST_HASH_RE = /^#\/campers\/([a-zA-Z0-9-]+)$/;

const safeRandomUUID = (): string => {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
    /[xy]/g,
    c => {
      const r = (Math.random() * 16) | 0;
      const v =
        c === 'x'
          ? r
          : (r & 0x3) | 0x8;

      return v.toString(16);
    }
  );
};

const makeLogId = (): string =>
  `log-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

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

// ═════════════════════════════════════════════════════════════
// Camper mapper + persistence helpers
// ═════════════════════════════════════════════════════════════

const mapCamperRow = (c: any): CamperItem => ({
  id: c.id,
  fullName: c.full_name || '',
  badgeName: c.badge_name || '',
  age: c.age != null ? String(c.age) : '',
  gradeLevel: c.grade_level || 'junior high',
  gender: c.gender || 'male'
});

const persistCampers = async (
  client: ReturnType<typeof getSupabaseClient> | null,
  submissionId: string,
  eventId: string,
  campers: CamperItem[]
) => {
  if (!client) return;

  const { error: delErr } = await client
    .from('campers')
    .delete()
    .eq('submission_id', submissionId);

  if (delErr) {
    console.warn('Supabase campers delete error:', delErr);
    return;
  }

  if (!campers?.length) return;

  const rows = campers.map((c, idx) => ({
    submission_id: submissionId,
    event_id: eventId,
    full_name: c.fullName || 'Unnamed',
    badge_name: c.badgeName || null,
    age: c.age || null,
    grade_level: c.gradeLevel || null,
    gender: c.gender || null,
    sort_order: idx
  }));

  const { error: insErr } = await client
    .from('campers')
    .insert(rows);

  if (insErr) {
    console.warn('Supabase campers insert error:', insErr);
  }
};

// ─────────────────────────────────────────────────────────────
// App
// ─────────────────────────────────────────────────────────────

export function App() {
  // ── Administrator Authentication ────────────────────────────

  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  
  // Track the current admin's email
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  // Use a Ref to bypass React state closure timing issues during login
  const currentUserEmailRef = useRef<string | null>(null);
  const loggedSessionEmailRef = useRef<string | null>(null);

  // ── Main navigation ─────────────────────────────────────────

  const [activeTab, setActiveTab] = useState<
    | 'events'
    | 'templates'
    | 'submissions'
    | 'archive'
    | 'supabase'
  >('events');

  // ── Persistent State ────────────────────────────────────────

  const [events, setEvents] = useState<RegistrationEvent[]>([]);
  const [submissions, setSubmissions] = useState<RegistrationSubmission[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [systemLogsTableMissing, setSystemLogsTableMissing] = useState(false);
  const systemLogsMissingRef = useRef(false);
  const [logs, setLogs] = useState<SystemLog[]>(() => {
    const saved = localStorage.getItem('aurum_logs');
    return saved ? JSON.parse(saved) : [];
  });
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(getSavedSupabaseConfig);

  // ── Modals & Navigation ─────────────────────────────────────

  const [isFormBuilderOpen, setIsFormBuilderOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Partial<RegistrationEvent> | undefined>(undefined);
  const [isAIAssistantOpen, setIsAIAssistantOpen] = useState(false);
  const [publicEventId, setPublicEventId] = useState<string | null>(null);
  const [selectedSubmissionsEventId] = useState<string | undefined>(undefined);
  const [camperListEventId, setCamperListEventId] = useState<string | null>(null);
  const [eventDataViewId, setEventDataViewId] = useState<string | null>(null);
  const hasSyncedRef = useRef(false);

  // ═══════════════════════════════════════════════════════════
  // Log helper
  // ═══════════════════════════════════════════════════════════

  const pushLog = useCallback(
    async (
      action: string,
      details: string,
      type: SystemLog['type'],
      eventId?: string
    ): Promise<void> => {
      // Read from the ref to get the latest email synchronously
      const emailToLog = currentUserEmailRef.current || 'System Action';

      const newLog: SystemLog = {
        id: makeLogId(),
        timestamp: new Date().toISOString(),
        action,
        details,
        eventId,
        type,
        userEmail: emailToLog
      };

      setLogs(prev => [newLog, ...prev]);

      // Persist to shared Supabase `system_logs` table so all admins see it in Archive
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
    [] // No longer depends on state
  );

  // ═══════════════════════════════════════════════════════════
  // Administrator authentication + admin_users authorization
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    const client = getSupabaseClient();

    if (!client) {
      setIsAuthenticated(false);
      setIsAuthorizedAdmin(false);
      setIsAuthChecking(false);
      return;
    }

    let mounted = true;

    const authorizeSession = async (session: any) => {
      if (!mounted) return;

      if (!session?.user) {
        setIsAuthenticated(false);
        setIsAuthorizedAdmin(false);
        setCurrentUserEmail(null);
        currentUserEmailRef.current = null;
        loggedSessionEmailRef.current = null;
        setIsAuthChecking(false);
        return;
      }

      setIsAuthChecking(true);
      setIsAuthenticated(true);
      setIsAuthorizedAdmin(false);

      const email = session.user.email?.trim().toLowerCase();

      if (!email) {
        await client.auth.signOut();
        if (!mounted) return;
        setIsAuthenticated(false);
        setIsAuthorizedAdmin(false);
        setCurrentUserEmail(null);
        currentUserEmailRef.current = null;
        loggedSessionEmailRef.current = null;
        setAuthError('The authenticated account does not have a valid email address.');
        setIsAuthChecking(false);
        return;
      }

      try {
        const { data: admin, error } = await client
          .from('admin_users')
          .select('id, email, is_active')
          .eq('email', email)
          .eq('is_active', true)
          .maybeSingle();

        if (!mounted) return;

        if (error) {
          console.error('Administrator authorization check failed:', error);
          await client.auth.signOut();
          if (!mounted) return;
          setIsAuthenticated(false);
          setIsAuthorizedAdmin(false);
          setCurrentUserEmail(null);
          currentUserEmailRef.current = null;
          loggedSessionEmailRef.current = null;
          setAuthError('Administrator authorization could not be verified.');
          setIsAuthChecking(false);
          return;
        }

        if (!admin) {
          await client.auth.signOut();
          if (!mounted) return;
          setIsAuthenticated(false);
          setIsAuthorizedAdmin(false);
          setCurrentUserEmail(null);
          currentUserEmailRef.current = null;
          loggedSessionEmailRef.current = null;
          setAuthError('This account is not authorized to access MYRRH Registry.');
          setIsAuthChecking(false);
          return;
        }

        // SUCCESSFUL LOGIN
        setIsAuthenticated(true);
        setIsAuthorizedAdmin(true);
        setCurrentUserEmail(email);
        currentUserEmailRef.current = email; // <--- Set the ref immediately
        setAuthError(null);
        setIsAuthChecking(false);

        // Log the login event once per session transition
        if (loggedSessionEmailRef.current !== email) {
          loggedSessionEmailRef.current = email;
          pushLog(
            'Admin Login',
            `Administrator ${email} successfully logged in.`,
            'success'
          );
        }

      } catch (error) {
        console.error('Administrator authentication failed:', error);
        try { await client.auth.signOut(); } catch (e) {}
        if (!mounted) return;
        setIsAuthenticated(false);
        setIsAuthorizedAdmin(false);
        setCurrentUserEmail(null);
        currentUserEmailRef.current = null;
        loggedSessionEmailRef.current = null;
        setAuthError('Administrator authorization could not be verified.');
        setIsAuthChecking(false);
      }
    };

    const checkSession = async () => {
      try {
        const { data: { session }, error } = await client.auth.getSession();
        if (!mounted) return;
        if (error) {
          setIsAuthenticated(false);
          setIsAuthorizedAdmin(false);
          setCurrentUserEmail(null);
          currentUserEmailRef.current = null;
          setIsAuthChecking(false);
          return;
        }
        await authorizeSession(session);
      } catch (error) {
        if (mounted) {
          setIsAuthenticated(false);
          setIsAuthorizedAdmin(false);
          setCurrentUserEmail(null);
          currentUserEmailRef.current = null;
          setIsAuthChecking(false);
        }
      }
    };

    void checkSession();

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => {
        if (mounted) {
          void authorizeSession(session);
        }
      }, 0);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabaseConfig?.url, supabaseConfig?.anonKey, pushLog]); // Added pushLog to dependency array

  // ── Persist non-authoritative UI logs only ─────────────────

  useEffect(() => {
    localStorage.setItem('aurum_logs', JSON.stringify(logs));
  }, [logs]);

  // ═══════════════════════════════════════════════════════════
  // Load shared admin_users & system_logs from Supabase
  // ═══════════════════════════════════════════════════════════

  const refreshAdminLogs = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !isAuthenticated || !isAuthorizedAdmin) return;

    const [
      { data: adminRows, error: adminError },
      { data: logRows, error: logError }
    ] = await Promise.all([
      client.from('admin_users').select('id, email, is_active').order('email', { ascending: true }),
      client.from('system_logs').select('*').order('timestamp', { ascending: false }).limit(250)
    ]);

    if (adminError) {
      console.warn('Supabase admin_users load error:', adminError);
    } else if (adminRows) {
      setAdminUsers(
        adminRows.map((row: any) => ({
          id: row.id,
          email: String(row.email || '').trim().toLowerCase(),
          is_active: Boolean(row.is_active)
        }))
      );
    }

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
        const mergedMap = new Map<string, SystemLog>();
        for (const item of remoteLogs) {
          mergedMap.set(item.id, item);
        }
        for (const item of prev) {
          if (!mergedMap.has(item.id)) {
            mergedMap.set(item.id, item);
          }
        }
        return Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
      });
    }
  }, [isAuthenticated, isAuthorizedAdmin]);

  // ═══════════════════════════════════════════════════════════
  // Load from Supabase + join campers
  // ═══════════════════════════════════════════════════════════

  useEffect(() => {
    if (!isAuthenticated || !isAuthorizedAdmin) {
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
        client.from('registrations').select(`
            *,
            campers (id, submission_id, full_name, badge_name, age, grade_level, gender, sort_order)
          `).order('submitted_at', { ascending: false })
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
            ? row.campers.slice().sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map(mapCamperRow)
            : []
        }));

        setSubmissions(mappedSubmissions);
      }

      await refreshAdminLogs();
    };

    void loadFromSupabase();

    return () => { cancelled = true; };
  }, [supabaseConfig?.url, supabaseConfig?.anonKey, isAuthenticated, isAuthorizedAdmin, refreshAdminLogs]);

  // Refresh shared admin logs whenever switching to the Archive tab
  useEffect(() => {
    if (activeTab === 'archive' && isAuthenticated && isAuthorizedAdmin) {
      void refreshAdminLogs();
    }
  }, [activeTab, isAuthenticated, isAuthorizedAdmin, refreshAdminLogs]);

  // ── Hash routing ────────────────────────────────────────────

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

  // ── Handler: Add or Update Event ────────────────────────────

  const handleSaveEvent = async (savedEvent: RegistrationEvent): Promise<boolean> => {
    const client = getSupabaseClient();

    if (!client) {
      alert('The event was NOT saved because the Supabase database is unavailable. Please check the connection and try again.');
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

    const attemptUpsert = async (row: Record<string, any>) => {
      return client.from('events').upsert(row, { onConflict: 'id' }).select('*').single();
    };

    ({ data: persistedRow, error } = await attemptUpsert(dbRowFull));

    if (error && (error.message?.includes('external_link') || error.message?.includes('is_multi_part') || error.code === '42703')) {
      ({ data: persistedRow, error } = await attemptUpsert(dbRowCore));
    }

    if (error && (error.code === '23505' || error.message?.includes('events_slug_key'))) {
      const suffix = `-${Date.now().toString(36)}`;
      const deduplicatedSlug = eventToSave.slug + suffix;
      eventToSave.slug = deduplicatedSlug;
      dbRowFull.slug = deduplicatedSlug;
      dbRowCore.slug = deduplicatedSlug;

      ({ data: persistedRow, error } = await attemptUpsert(dbRowFull));

      if (error && (error.message?.includes('external_link') || error.message?.includes('is_multi_part') || error.code === '42703')) {
        ({ data: persistedRow, error } = await attemptUpsert(dbRowCore));
      }
    }

    if (error || !persistedRow) {
      console.error('Supabase event save error:', error);
      alert(`Event was NOT saved. No public registration link has been created.\n\n${error?.message || 'Supabase did not return the saved event.'}`);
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
      return exists ? prev.map(e => e.id === persistedEvent.id ? persistedEvent : e) : [persistedEvent, ...prev];
    });

    setIsFormBuilderOpen(false);
    setEditingEvent(undefined);

    pushLog(
      existingEvent ? 'Event Updated' : 'Event Created',
      existingEvent ? `Updated registration site "${persistedEvent.title}"` : `Created new registration site "${persistedEvent.title}"`,
      'info',
      persistedEvent.id
    );

    return true;
  };

  // ── Handler: Select Template ────────────────────────────────

  const handleSelectTemplate = (template: FormTemplate) => {
    const draft: Partial<RegistrationEvent> = {
      title: template.defaultTitle,
      type: template.defaultType,
      category: template.category,
      description: template.defaultDescription,
      fields: template.fields,
      submitButtonText: template.defaultType === 'pre-registration' ? 'Submit Pre-Registration' : 'Confirm Registration',
      successMessage: 'Thank you! Your registration details have been received.'
    };

    setEditingEvent(draft);
    setIsFormBuilderOpen(true);
  };

  // ── Handler: Archive Event ──────────────────────────────────

  const handleArchiveEvent = async (eventId: string) => {
    const ev = events.find(e => e.id === eventId);
    if (!ev) return;

    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, status: 'archived' as const } : e));

    pushLog('Event Archived', `Archived site "${ev.title}" to History Vault`, 'warning', eventId);

    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('events').update({ status: 'archived' }).eq('id', eventId);
      if (error) console.warn('Supabase archive error:', error);
    }
  };

  // ── Handler: Delete Event ──────────────────────────────────

  const handleDeleteEvent = async (eventId: string) => {
    const ev = events.find(e => e.id === eventId);
    if (!ev) return;

    const confirmed = window.confirm(
      `Are you sure you want to PERMANENTLY DELETE "${ev.title}"?\n\nThis will delete the event AND all ${submissions.filter(s => s.eventId === eventId).length} registration(s) and camper records associated with it. This cannot be undone.`
    );

    if (!confirmed) return;

    const client = getSupabaseClient();

    if (client) {
      // Delete all campers for all submissions of this event
      const { error: camperErr } = await client
        .from('campers')
        .delete()
        .eq('event_id', eventId);

      if (camperErr) {
        console.warn('Error deleting campers:', camperErr);
      }

      // Delete all registrations for this event
      const { error: regErr } = await client
        .from('registrations')
        .delete()
        .eq('event_id', eventId);

      if (regErr) {
        alert(`Could not delete registrations from Supabase: ${regErr.message}`);
        return;
      }

      // Delete the event itself
      const { error: eventErr } = await client
        .from('events')
        .delete()
        .eq('id', eventId);

      if (eventErr) {
        alert(`Could not delete event from Supabase: ${eventErr.message}`);
        return;
      }
    }

    // Update Local State
    setEvents(prev => prev.filter(e => e.id !== eventId));
    setSubmissions(prev => prev.filter(s => s.eventId !== eventId));

    // Log the deletion
    pushLog(
      'Event Deleted',
      `Permanently deleted site "${ev.title}" and all associated records`,
      'error',
      eventId
    );
  };

  // ── Handler: Restore Event ──────────────────────────────────

  const handleRestoreEvent = async (eventId: string) => {
    const ev = events.find(e => e.id === eventId);
    if (!ev) return;

    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, status: 'active' as const } : e));

    pushLog('Event Restored', `Restored site "${ev.title}" back to active dashboard`, 'success', eventId);

    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('events').update({ status: 'active' }).eq('id', eventId);
      if (error) console.warn('Supabase restore error:', error);
    }
  };

  // ═══════════════════════════════════════════════════════════
  // Update Submission Data
  // ═══════════════════════════════════════════════════════════

  const handleUpdateSubmissionData = async (
    submissionId: string,
    updatedData: Record<string, any>,
    updatedNotes?: string,
    updatedStatus?: SubmissionStatus,
    updatedCampers?: CamperItem[]
  ) => {
    setSubmissions(prev =>
      prev.map(s => {
        if (s.id !== submissionId) return s;
        return {
          ...s,
          data: updatedData,
          notes: updatedNotes ?? s.notes,
          status: updatedStatus ?? s.status,
          campers: updatedCampers ?? s.campers
        };
      })
    );

    const client = getSupabaseClient();
    if (!client) return;

    const patch: Record<string, any> = { data: updatedData };
    if (updatedNotes !== undefined) patch.notes = updatedNotes;
    if (updatedStatus !== undefined) patch.status = updatedStatus;

    const { error } = await client.from('registrations').update(patch).eq('id', submissionId);

    if (error) console.warn('Supabase submission update error:', error);

    if (updatedCampers !== undefined) {
      const sub = submissions.find(s => s.id === submissionId);
      const eventId = sub?.eventId || '';
      await persistCampers(client, submissionId, eventId, updatedCampers);
    }
  };

  // ── Handler: Update Submission Status ──────────────────────

  const handleUpdateSubmissionStatus = (submissionId: string, newStatus: SubmissionStatus) => {
    setSubmissions(prev => prev.map(s => s.id === submissionId ? { ...s, status: newStatus } : s));

    const client = getSupabaseClient();
    if (client) {
      client.from('registrations').update({ status: newStatus }).eq('id', submissionId).then(({ error }) => {
        if (error) console.warn('Supabase submission status update error:', error);
      });
    }
  };

  // ── Handler: Delete Submission ──────────────────────────────

  const handleDeleteSubmission = async (submissionId: string) => {
    const client = getSupabaseClient();

    if (client) {
      const { error: camperErr } = await client.from('campers').delete().eq('submission_id', submissionId);
      if (camperErr) console.warn('Supabase campers delete error:', camperErr);
    }

    if (client) {
      const { error: regErr } = await client.from('registrations').delete().eq('id', submissionId);
      if (regErr) {
        console.error('Supabase submission delete error:', regErr);
        alert(`Could not delete this registration from Supabase.\n\n${regErr.message}`);
        return;
      }
    }

    setSubmissions(prev => prev.filter(s => s.id !== submissionId));
  };

  // ── AI Assistant Quick Actions Router ──────────────────────

  const handleAIAction = (actionType: string, payload?: any) => {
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

  // ── Handler: Admin Logout ───────────────────────────────────

  const handleLogout = async () => {
    const email = currentUserEmailRef.current;
    if (email) {
      await pushLog('Admin Logout', `Administrator ${email} signed out.`, 'info');
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.auth.signOut();
      } catch (error) {
        console.error('Supabase logout error:', error);
      }
    }

    setIsAuthenticated(false);
    setIsAuthorizedAdmin(false);
    setCurrentUserEmail(null);
    currentUserEmailRef.current = null;
    loggedSessionEmailRef.current = null;
    setAdminUsers([]);
    setAuthError(null);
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
  // ADMIN AUTHENTICATION GUARD
  // ═══════════════════════════════════════════════════════════

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#070d19] flex items-center justify-center px-4">
        <div className="text-center">
          <div className="w-10 h-10 mx-auto border-4 border-slate-700 border-t-amber-400 rounded-full animate-spin" />
          <p className="mt-4 text-sm text-slate-400">Verifying administrator session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !isAuthorizedAdmin) {
    return (
      <div>
        {authError && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)] rounded-xl border border-red-500/30 bg-red-950/90 px-4 py-3 text-sm text-red-200 shadow-xl">
            {authError}
          </div>
        )}
        <LoginPage
          onAuthenticated={() => {
            setAuthError(null);
            setIsAuthChecking(true);
          }}
        />
      </div>
    );
  }

  // ── Selected event for per-event data page ─────────────────

  const eventDataViewEvent = eventDataViewId ? events.find(e => e.id === eventDataViewId) || null : null;

  // ═══════════════════════════════════════════════════════════
  // ADMIN DASHBOARD
  // ═══════════════════════════════════════════════════════════

  return (
    <div className="min-h-screen bg-[#070d19] text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950">
      <Navbar
        activeTab={activeTab}
        setActiveTab={tab => {
          setEventDataViewId(null);
          setActiveTab(tab);
        }}
        onOpenNewEvent={() => {
          setEditingEvent(undefined);
          setIsFormBuilderOpen(true);
        }}
        onToggleAIAssistant={() => setIsAIAssistantOpen(!isAIAssistantOpen)}
        onLogout={handleLogout}
        userEmail={currentUserEmail}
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
          />
        ) : (
          <>
            {activeTab === 'events' && (
              <EventsView
                events={events}
                submissions={submissions}
                onOpenNewEvent={() => {
                  setEditingEvent(undefined);
                  setIsFormBuilderOpen(true);
                }}
                onEditEvent={event => {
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
              />
            )}

            {activeTab === 'templates' && (
              <TemplatesView onSelectTemplate={handleSelectTemplate} />
            )}

            {activeTab === 'submissions' && (
              <SubmissionsView
                events={events}
                submissions={submissions}
                selectedEventId={selectedSubmissionsEventId}
              />
            )}

            {activeTab === 'archive' && (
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

            {activeTab === 'supabase' && (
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

      {isFormBuilderOpen && (
        <FormBuilderModal
          initialEvent={editingEvent}
          onClose={() => {
            setIsFormBuilderOpen(false);
            setEditingEvent(undefined);
          }}
          onSave={handleSaveEvent}
        />
      )}

      <AIAssistantDrawer
        isOpen={isAIAssistantOpen}
        onClose={() => setIsAIAssistantOpen(false)}
        events={events}
        totalSubmissions={submissions.length}
        onSelectAction={handleAIAction}
      />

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
    </div>
  );
}

export default App;