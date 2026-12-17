// src/lib/auth.ts

export type UserRole = 'admin' | 'manager' | 'viewer';

export interface AuthUser {
  username: string;
  displayName: string;
  role: UserRole;
}

export interface Permissions {
  canViewTables: boolean;
  canCopyCodes: boolean;
  canSearch: boolean;
  canConfirmPayment: boolean;
  canEditCamperDetails: boolean;
  canAddChurch: boolean;
  canDeleteChurch: boolean;
  canEditEventForm: boolean;
  canManageTemplates: boolean;
  canArchive: boolean;
}

// ─────────────────────────────────────────────────────────────
// Hardcoded Users (Change passwords here as needed)
// ─────────────────────────────────────────────────────────────
interface HardcodedAccount extends AuthUser {
  password: string;
}

const ACCOUNTS: HardcodedAccount[] = [
  // Full BREAD Access (Admin)
  {
    username: 'admin',
    password: 'ACYC26#', // Change this
    displayName: 'Myrrhlyka',
    role: 'admin',
  },
  {
    username: 'edhinedu',
    password: '#A3dH1n3_YC26', // Change this
    displayName: 'Joy',
    role: 'admin',
  },

  // Kaye - Manager: view, search, confirm payment, edit camper details
  // Cannot edit event form, cannot delete church
  {
    username: 'veraniekaye',
    password: 'V3rAn!e@26#aCyC', // Change this
    displayName: 'Kaye',
    role: 'manager',
  },

  {
    username: 'howardcwyth',
    password: 'c$W2y6t#H_A!C7Y@C%', // Change this
    displayName: 'Howard',
    role: 'manager',
  },

  // View-only: Joshua & Von
  {
    username: 'joshua',
    password: 'j$02s6h#U@A_A!C7YC', // Change this
    displayName: 'Joshua',
    role: 'viewer',
  },
  {
    username: 'fritzvon',
    password: '2!v0#n@A$C6YC', // Change this
    displayName: 'Von',
    role: 'viewer',
  },
];

const STORAGE_KEY = 'myrrh_auth_user';

// ─────────────────────────────────────────────────────────────
// Role Permissions Matrix
// ─────────────────────────────────────────────────────────────
export const getPermissions = (role: UserRole): Permissions => {
  switch (role) {
    case 'admin':
      return {
        canViewTables: true,
        canCopyCodes: true,
        canSearch: true,
        canConfirmPayment: true,
        canEditCamperDetails: true,
        canAddChurch: true,
        canDeleteChurch: true,
        canEditEventForm: true,
        canManageTemplates: true,
        canArchive: true,
      };

    case 'manager':
      // Kaye: view, search, confirm payment, edit camper details
      // Cannot edit event form, cannot delete church, cannot add church
      return {
        canViewTables: true,
        canCopyCodes: true,
        canSearch: true,
        canConfirmPayment: true,
        canEditCamperDetails: true,
        canAddChurch: false,
        canDeleteChurch: false,
        canEditEventForm: false,
        canManageTemplates: false,
        canArchive: false,
      };

    case 'viewer':
      // Joshua & Von: view tables, copy church codes
      return {
        canViewTables: true,
        canCopyCodes: true,
        canSearch: true, // allow filtering/searching view if needed, or set false
        canConfirmPayment: false,
        canEditCamperDetails: false,
        canAddChurch: false,
        canDeleteChurch: false,
        canEditEventForm: false,
        canManageTemplates: false,
        canArchive: false,
      };
  }
};

// ─────────────────────────────────────────────────────────────
// Auth Actions
// ─────────────────────────────────────────────────────────────
export const loginWithCredentials = (
  usernameInput: string,
  passwordInput: string
): { user: AuthUser | null; error: string | null } => {
  const username = usernameInput.trim().toLowerCase();

  const account = ACCOUNTS.find(
    acc => acc.username.toLowerCase() === username
  );

  if (!account || account.password !== passwordInput) {
    return { user: null, error: 'Invalid username or password.' };
  }

  const authUser: AuthUser = {
    username: account.username,
    displayName: account.displayName,
    role: account.role,
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
  } catch (e) {
    console.error('Failed to persist session:', e);
  }

  return { user: authUser, error: null };
};

export const logoutUser = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    console.error('Failed to clear session:', e);
  }
};

export const getStoredUser = (): AuthUser | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    // Validate that the user still exists in hardcoded accounts
    const valid = ACCOUNTS.some(a => a.username === parsed.username);
    return valid ? parsed : null;
  } catch {
    return null;
  }
};

export const getKnownUsers = (): AuthUser[] =>
  ACCOUNTS.map(({ password: _pw, ...rest }) => rest);