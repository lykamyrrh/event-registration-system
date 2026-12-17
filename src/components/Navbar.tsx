import React from 'react';
import {
  Calendar,
  LayoutTemplate,
  Database,
  Archive,
  Wand2,
  Plus,
  CheckCircle2,
  LogOut
} from 'lucide-react';

import { SupabaseConfig } from '../types';
import { AuthUser, Permissions } from '../lib/auth';
import ayosLogo from '../assets/AYOS LOGO.png';

type Tab = 'events' | 'templates' | 'submissions' | 'archive' | 'supabase';

interface NavbarProps {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  onOpenNewEvent: () => void;
  onToggleAIAssistant: () => void;
  onLogout: () => void;
  user: AuthUser;
  permissions: Permissions;
  supabaseConfig: SupabaseConfig;
  eventsCount: number;
}

const roleBadge: Record<AuthUser['role'], { label: string; cls: string }> = {
  admin: {
    label: 'Admin',
    cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30'
  },
  manager: {
    label: 'Manager',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30'
  },
  viewer: {
    label: 'Viewer',
    cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30'
  }
};

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onOpenNewEvent,
  onToggleAIAssistant,
  onLogout,
  user,
  permissions,
  supabaseConfig,
  eventsCount
}) => {
  const badge = roleBadge[user.role];

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800 bg-slate-950/95 backdrop-blur-md shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 h-16">

          {/* Brand / Logo */}
          <div
            className="flex items-center gap-2.5 cursor-pointer group shrink-0"
            onClick={() => setActiveTab('events')}
          >
            <div className="h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <img src={ayosLogo} alt="AYOS Youth Camp" className="h-full w-full object-contain" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-semibold text-base sm:text-lg tracking-wide text-white whitespace-nowrap">
                  MYRRH
                </span>
                <span className="hidden min-[400px]:inline-flex text-[10px] font-bold px-1.5 py-0.5 rounded bg-gold-300/10 text-gold-300 border border-gold-300/20 whitespace-nowrap">
                  REGISTRY
                </span>
              </div>
              <p className="hidden xl:block text-[11px] text-slate-400 whitespace-nowrap leading-tight">
                Event Registration System
              </p>
            </div>
          </div>

          {/* Center Nav Tabs (Desktop) */}
          <nav className="hidden lg:flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 shrink-0">
            <button
              onClick={() => setActiveTab('events')}
              className={`px-3 xl:px-3.5 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'events'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Events ({eventsCount})</span>
            </button>

            {permissions.canManageTemplates && (
              <button
                onClick={() => setActiveTab('templates')}
                className={`px-3 xl:px-3.5 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'templates'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />
                <span>Templates</span>
              </button>
            )}

            <button
              onClick={() => setActiveTab('submissions')}
              className={`px-3 xl:px-3.5 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'submissions'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>Submissions</span>
            </button>

            {permissions.canArchive && (
              <button
                onClick={() => setActiveTab('archive')}
                className={`px-3 xl:px-3.5 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'archive'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Archive className="w-3.5 h-3.5 shrink-0" />
                <span>Archive</span>
              </button>
            )}
          </nav>

          {/* Right System Indicators & CTA */}
          <div className="flex items-center gap-2 shrink-0">

            {/* User chip */}
            <div
              title={`${user.displayName} (@${user.username})`}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800"
            >
              <span className="text-xs font-semibold text-white whitespace-nowrap max-w-[100px] truncate">
                {user.displayName}
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${badge.cls}`}
              >
                {badge.label}
              </span>
            </div>

            {permissions.canEditEventForm && (
              <button
                onClick={() => setActiveTab('supabase')}
                title={
                  supabaseConfig.isConnected
                    ? 'Connected to Supabase'
                    : 'Running in Local Mode (Click to connect Supabase)'
                }
                aria-label={
                  supabaseConfig.isConnected
                    ? 'Supabase Connected'
                    : 'Supabase Ready'
                }
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border transition whitespace-nowrap ${
                  supabaseConfig.isConnected
                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-500'
                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    supabaseConfig.isConnected
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-slate-500'
                  }`}
                />
                <span className="hidden 2xl:inline">
                  {supabaseConfig.isConnected ? 'Supabase Connected' : 'Supabase Ready'}
                </span>
                {supabaseConfig.isConnected ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Database className="w-3.5 h-3.5 text-slate-400 2xl:hidden shrink-0" />
                )}
              </button>
            )}

            {permissions.canEditEventForm && (
              <button
                onClick={onToggleAIAssistant}
                title="AI Assistant"
                aria-label="AI Assistant"
                className="px-2.5 sm:px-3 py-2 text-xs font-bold text-gold-300 bg-gold-300/10 hover:bg-gold-300/20 rounded-lg border border-gold-300/20 transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5 text-gold-300 shrink-0" />
                <span className="hidden xl:inline">AI Assistant</span>
              </button>
            )}

            {permissions.canEditEventForm && (
              <button
                onClick={onOpenNewEvent}
                className="px-3 sm:px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg shadow-md shadow-amber-500/20 transition flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 stroke-[3] shrink-0" />
                <span className="sm:hidden">New</span>
                <span className="hidden sm:inline">Create Event</span>
              </button>
            )}

            <button
              type="button"
              onClick={onLogout}
              title={`Log out (${user.displayName})`}
              aria-label="Log out"
              className="px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-300 hover:text-rose-300 bg-slate-900 hover:bg-rose-500/10 rounded-lg border border-slate-800 hover:border-rose-500/30 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Tablet & Mobile Nav Tabs */}
        <nav className="flex lg:hidden items-center gap-1 pb-2.5 pt-1 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('events')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'events'
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white bg-slate-900/70 hover:bg-slate-800'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>Events ({eventsCount})</span>
          </button>

          {permissions.canManageTemplates && (
            <button
              onClick={() => setActiveTab('templates')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'templates'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white bg-slate-900/70 hover:bg-slate-800'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />
              <span>Templates</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('submissions')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'submissions'
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white bg-slate-900/70 hover:bg-slate-800'
            }`}
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>Submissions</span>
          </button>

          {permissions.canArchive && (
            <button
              onClick={() => setActiveTab('archive')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'archive'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white bg-slate-900/70 hover:bg-slate-800'
              }`}
            >
              <Archive className="w-3.5 h-3.5 shrink-0" />
              <span>Archive</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
};