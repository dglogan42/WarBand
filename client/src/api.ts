import type { CalendarEvent, Channel, Message, User, VideoRoom, Warband } from './types'

const TOKEN_KEY = 'warband-token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export interface Bootstrap {
  users: User[]
  warbands: Warband[]
  channels: Channel[]
  events: CalendarEvent[]
  videoRooms: VideoRoom[]
}

export interface AuthResponse {
  token: string
  user: User & { email?: string }
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getToken()
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error || res.statusText)
  }
  return res.json() as Promise<T>
}

export const api = {
  login: (email: string, password: string) =>
    json<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, password: string, name: string) =>
    json<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),
  me: () => json<{ user: User }>('/api/auth/me'),
  bootstrap: () => json<Bootstrap>('/api/bootstrap'),
  messages: (channelId: string) => json<Message[]>(`/api/channels/${channelId}/messages`),
  sendMessage: (body: { channelId: string; body: string }) =>
    json<Message>('/api/messages', { method: 'POST', body: JSON.stringify(body) }),
  createEvent: (
    body: Partial<CalendarEvent> & {
      warbandId: string
      title: string
      startsAt: string
      endsAt: string
    },
  ) => json<CalendarEvent>('/api/events', { method: 'POST', body: JSON.stringify(body) }),
  createVideoRoom: (body: { warbandId: string; name: string }) =>
    json<VideoRoom>('/api/video-rooms', { method: 'POST', body: JSON.stringify(body) }),
  createChannel: (body: { warbandId: string; name: string; topic?: string }) =>
    json<Channel>('/api/channels', { method: 'POST', body: JSON.stringify(body) }),
  createWarband: (body: { name: string; tagline?: string; system?: string }) =>
    json<Warband>('/api/warbands', { method: 'POST', body: JSON.stringify(body) }),
  calendarIcsUrl: (warbandId: string) => `/api/warbands/${warbandId}/calendar.ics`,
}
