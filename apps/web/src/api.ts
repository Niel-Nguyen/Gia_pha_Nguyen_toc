import type { Membership } from '@giapha/domain';

export interface SessionInfo {
  user: {
    id: string;
    displayName: string;
    avatarUrl?: string;
  };
  memberships: Membership[];
}

export async function fetchSessionInfo(): Promise<SessionInfo | null> {
  try {
    const res = await fetch('/api/me', {
      credentials: 'include',
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as SessionInfo;
  } catch {
    return null;
  }
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    const res = await fetch('/health', { headers: { accept: 'application/json' } });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  }
}
