import Database from 'better-sqlite3'
import bcrypt from 'bcryptjs'
import { v4 as uuid } from 'uuid'
import { addDays, addHours, setHours, setMinutes, startOfDay } from 'date-fns'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import type {
  User,
  Warband,
  Channel,
  Message,
  CalendarEvent,
  VideoRoom,
} from './types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(__dirname, '../../data')
fs.mkdirSync(dataDir, { recursive: true })

const dbPath = process.env.WARBAND_DB || path.join(dataDir, 'warband.sqlite')
export const db = new Database(dbPath)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

const COLORS = ['#e11d48', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6']

export function colorFor(name: string): string {
  let h = 0
  for (const c of name) h = (h + c.charCodeAt(0) * 17) % COLORS.length
  return COLORS[h]
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'offline',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS warbands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      system TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT '🎲',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS warband_members (
      warband_id TEXT NOT NULL REFERENCES warbands(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      PRIMARY KEY (warband_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      warband_id TEXT NOT NULL REFERENCES warbands(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'text'
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      user_name TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      warband_id TEXT NOT NULL REFERENCES warbands(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT 'Online',
      game_system TEXT NOT NULL DEFAULT '',
      host_id TEXT NOT NULL,
      host_name TEXT NOT NULL,
      attendees_json TEXT NOT NULL DEFAULT '[]',
      video_room_id TEXT,
      teams_link TEXT
    );

    CREATE TABLE IF NOT EXISTS video_rooms (
      id TEXT PRIMARY KEY,
      warband_id TEXT NOT NULL REFERENCES warbands(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      jitsi_room TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );
  `)
}

function seedIfEmpty(): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }
  if (count.c > 0) return

  const now = new Date()
  const hash = bcrypt.hashSync('warband', 10)
  const users = [
    { id: 'u-gm', email: 'gm@warband.local', name: 'Aria Voss (GM)' },
    { id: 'u-1', email: 'kael@warband.local', name: 'Kael Ironfist' },
    { id: 'u-2', email: 'lyra@warband.local', name: 'Lyra Nightbloom' },
    { id: 'u-3', email: 'torin@warband.local', name: 'Torin Ashwalker' },
    { id: 'u-4', email: 'mira@warband.local', name: 'Mira Quill' },
    { id: 'u-demo', email: 'demo@warband.local', name: 'Demo Player' },
  ]

  const insertUser = db.prepare(`
    INSERT INTO users (id, email, password_hash, name, avatar_color, status, created_at)
    VALUES (@id, @email, @password_hash, @name, @avatar_color, @status, @created_at)
  `)

  for (const u of users) {
    insertUser.run({
      id: u.id,
      email: u.email,
      password_hash: hash,
      name: u.name,
      avatar_color: colorFor(u.name),
      status: u.id === 'u-demo' || u.id === 'u-gm' || u.id === 'u-1' ? 'online' : 'away',
      created_at: now.toISOString(),
    })
  }

  const wb1 = 'wb-shadows'
  const wb2 = 'wb-stars'
  db.prepare(`
    INSERT INTO warbands (id, name, tagline, system, icon, created_at) VALUES
    (?, ?, ?, ?, ?, ?),
    (?, ?, ?, ?, ?, ?)
  `).run(
    wb1,
    'Shadows of Thornwall',
    'Weekly D&D 5e — gothic frontier',
    'D&D 5e',
    '⚔️',
    now.toISOString(),
    wb2,
    'Starfall Compact',
    'Sci-fi sandbox every other Friday',
    'Stars Without Number',
    '🚀',
    now.toISOString(),
  )

  const addMember = db.prepare(
    'INSERT INTO warband_members (warband_id, user_id, role) VALUES (?, ?, ?)',
  )
  for (const id of ['u-gm', 'u-1', 'u-2', 'u-3', 'u-4', 'u-demo']) {
    addMember.run(wb1, id, id === 'u-gm' ? 'gm' : 'member')
  }
  for (const id of ['u-gm', 'u-1', 'u-3', 'u-demo']) {
    addMember.run(wb2, id, id === 'u-gm' ? 'gm' : 'member')
  }

  const insertCh = db.prepare(`
    INSERT INTO channels (id, warband_id, name, topic, kind) VALUES (?, ?, ?, ?, ?)
  `)
  const channels: [string, string, string, string, string][] = [
    ['ch-general', wb1, 'general', 'Table chatter & logistics', 'text'],
    ['ch-lore', wb1, 'lore-notes', 'World bible & session recaps', 'text'],
    ['ch-tactics', wb1, 'combat-tactics', 'Maps, initiative, and clever plans', 'text'],
    ['ch-announce', wb1, 'announcements', 'Session changes only', 'announcement'],
    ['ch-stars-gen', wb2, 'bridge', 'Crew channel', 'text'],
    ['ch-stars-ops', wb2, 'ops', 'Missions & gear', 'text'],
  ]
  for (const row of channels) insertCh.run(...row)

  const insertMsg = db.prepare(`
    INSERT INTO messages (id, channel_id, user_id, user_name, avatar_color, body, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const seedMsgs = [
    {
      channelId: 'ch-general',
      userId: 'u-gm',
      name: 'Aria Voss (GM)',
      body: 'Welcome to Warband. Tonight we finish the Thornwall siege — bring battle maps if you have them.',
      hoursAgo: 5,
    },
    {
      channelId: 'ch-general',
      userId: 'u-1',
      name: 'Kael Ironfist',
      body: 'Ready. Can we spin up a video room 10 minutes early for character sheet checks?',
      hoursAgo: 4,
    },
    {
      channelId: 'ch-general',
      userId: 'u-2',
      name: 'Lyra Nightbloom',
      body: 'Synced the session to my calendar via the ICS export — nice work.',
      hoursAgo: 3,
    },
    {
      channelId: 'ch-lore',
      userId: 'u-gm',
      name: 'Aria Voss (GM)',
      body: 'Recap: the duke’s envoy is a doppelgänger. Party knows; townsfolk do not.',
      hoursAgo: 26,
    },
    {
      channelId: 'ch-stars-gen',
      userId: 'u-3',
      name: 'Torin Ashwalker',
      body: 'Ship repairs finished. Jump drive is green for next session.',
      hoursAgo: 12,
    },
  ]
  for (const m of seedMsgs) {
    insertMsg.run(
      uuid(),
      m.channelId,
      m.userId,
      m.name,
      colorFor(m.name),
      m.body,
      addHours(now, -m.hoursAgo).toISOString(),
    )
  }

  const tonight = setMinutes(setHours(startOfDay(now), 19), 0)
  const nextWeek = addDays(tonight, 7)
  const midweek = addDays(tonight, 3)

  db.prepare(`
    INSERT INTO video_rooms (id, warband_id, name, jitsi_room, created_by, created_at, active)
    VALUES ('vr-1', ?, 'Thornwall Table', 'WarbandThornwallTable', 'u-gm', ?, 1)
  `).run(wb1, addHours(now, -2).toISOString())

  const insertEv = db.prepare(`
    INSERT INTO events (
      id, warband_id, title, description, starts_at, ends_at, location, game_system,
      host_id, host_name, attendees_json, video_room_id, teams_link
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insertEv.run(
    'ev-1',
    wb1,
    'Session 14 — Siege of Thornwall',
    'Final assault on the outer wall. Roll initiative for mass combat optional rules.',
    tonight.toISOString(),
    addHours(tonight, 4).toISOString(),
    'Warband video room + Discord backup',
    'D&D 5e',
    'u-gm',
    'Aria Voss (GM)',
    JSON.stringify(['u-gm', 'u-1', 'u-2', 'u-3', 'u-4']),
    'vr-1',
    'https://teams.microsoft.com/l/meetup-join/demo-thornwall',
  )
  insertEv.run(
    'ev-2',
    wb1,
    'Session 15 — Aftermath & Downtime',
    'Loot, leveling, and downtime activities in Thornwall.',
    nextWeek.toISOString(),
    addHours(nextWeek, 3.5).toISOString(),
    'Online',
    'D&D 5e',
    'u-gm',
    'Aria Voss (GM)',
    JSON.stringify(['u-gm', 'u-1', 'u-2', 'u-3']),
    null,
    null,
  )
  insertEv.run(
    'ev-3',
    wb2,
    'Starfall — The Derelict Relay',
    'Boarding action. Bring ship sheet and drone loadouts.',
    midweek.toISOString(),
    addHours(midweek, 3).toISOString(),
    'Warband video',
    'Stars Without Number',
    'u-gm',
    'Aria Voss (GM)',
    JSON.stringify(['u-gm', 'u-1', 'u-3']),
    null,
    'https://teams.microsoft.com/l/meetup-join/demo-starfall',
  )

  console.log('SQLite seeded · demo@warband.local / warband')
}

export function initDb(): void {
  initSchema()
  seedIfEmpty()
}

// ── Row mappers ──────────────────────────────────────

export function mapUser(row: Record<string, unknown>): User {
  return {
    id: row.id as string,
    email: row.email as string,
    name: row.name as string,
    avatarColor: row.avatar_color as string,
    status: row.status as User['status'],
  }
}

export function listUsers(): User[] {
  return (db.prepare('SELECT * FROM users ORDER BY name').all() as Record<string, unknown>[]).map(
    mapUser,
  )
}

export function getUserById(id: string): User | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined
  return row ? mapUser(row) : null
}

export function getUserByEmail(email: string): (User & { passwordHash: string }) | null {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as
    | Record<string, unknown>
    | undefined
  if (!row) return null
  return { ...mapUser(row), passwordHash: row.password_hash as string }
}

export function createUser(input: {
  email: string
  password: string
  name: string
}): User {
  const id = uuid()
  const password_hash = bcrypt.hashSync(input.password, 10)
  const avatar_color = colorFor(input.name)
  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, avatar_color, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'online', ?)
  `).run(id, input.email.toLowerCase(), password_hash, input.name, avatar_color, new Date().toISOString())
  return getUserById(id)!
}

export function setUserStatus(userId: string, status: string): void {
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, userId)
}

export function listWarbands(): Warband[] {
  const rows = db.prepare('SELECT * FROM warbands ORDER BY name').all() as Record<string, unknown>[]
  return rows.map((w) => {
    const memberIds = (
      db.prepare('SELECT user_id FROM warband_members WHERE warband_id = ?').all(w.id) as {
        user_id: string
      }[]
    ).map((m) => m.user_id)
    const channelIds = (
      db.prepare('SELECT id FROM channels WHERE warband_id = ?').all(w.id) as { id: string }[]
    ).map((c) => c.id)
    return {
      id: w.id as string,
      name: w.name as string,
      tagline: w.tagline as string,
      system: w.system as string,
      icon: w.icon as string,
      memberIds,
      channelIds,
    }
  })
}

export function listChannels(): Channel[] {
  return (
    db.prepare('SELECT * FROM channels ORDER BY name').all() as Record<string, unknown>[]
  ).map((c) => ({
    id: c.id as string,
    warbandId: c.warband_id as string,
    name: c.name as string,
    topic: c.topic as string,
    kind: c.kind as Channel['kind'],
  }))
}

export function listMessages(channelId: string): Message[] {
  return (
    db
      .prepare('SELECT * FROM messages WHERE channel_id = ? ORDER BY created_at ASC')
      .all(channelId) as Record<string, unknown>[]
  ).map((m) => ({
    id: m.id as string,
    channelId: m.channel_id as string,
    userId: m.user_id as string,
    userName: m.user_name as string,
    avatarColor: m.avatar_color as string,
    body: m.body as string,
    createdAt: m.created_at as string,
  }))
}

export function addMessage(input: {
  channelId: string
  userId: string
  userName: string
  avatarColor: string
  body: string
}): Message {
  const msg: Message = {
    id: uuid(),
    channelId: input.channelId,
    userId: input.userId,
    userName: input.userName,
    avatarColor: input.avatarColor,
    body: input.body.trim(),
    createdAt: new Date().toISOString(),
  }
  db.prepare(`
    INSERT INTO messages (id, channel_id, user_id, user_name, avatar_color, body, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    msg.id,
    msg.channelId,
    msg.userId,
    msg.userName,
    msg.avatarColor,
    msg.body,
    msg.createdAt,
  )
  return msg
}

function mapEvent(e: Record<string, unknown>): CalendarEvent {
  return {
    id: e.id as string,
    warbandId: e.warband_id as string,
    title: e.title as string,
    description: e.description as string,
    startsAt: e.starts_at as string,
    endsAt: e.ends_at as string,
    location: e.location as string,
    gameSystem: e.game_system as string,
    hostId: e.host_id as string,
    hostName: e.host_name as string,
    attendees: JSON.parse((e.attendees_json as string) || '[]') as string[],
    videoRoomId: (e.video_room_id as string) || undefined,
    teamsLink: (e.teams_link as string) || undefined,
  }
}

export function listEvents(warbandId?: string): CalendarEvent[] {
  const rows = (
    warbandId
      ? db.prepare('SELECT * FROM events WHERE warband_id = ? ORDER BY starts_at').all(warbandId)
      : db.prepare('SELECT * FROM events ORDER BY starts_at').all()
  ) as Record<string, unknown>[]
  return rows.map(mapEvent)
}

export function createEvent(partial: Omit<CalendarEvent, 'id'>): CalendarEvent {
  const event: CalendarEvent = { ...partial, id: uuid() }
  db.prepare(`
    INSERT INTO events (
      id, warband_id, title, description, starts_at, ends_at, location, game_system,
      host_id, host_name, attendees_json, video_room_id, teams_link
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    event.id,
    event.warbandId,
    event.title,
    event.description,
    event.startsAt,
    event.endsAt,
    event.location,
    event.gameSystem,
    event.hostId,
    event.hostName,
    JSON.stringify(event.attendees),
    event.videoRoomId ?? null,
    event.teamsLink ?? null,
  )
  return event
}

export function listVideoRooms(warbandId?: string): VideoRoom[] {
  const rows = (
    warbandId
      ? db.prepare('SELECT * FROM video_rooms WHERE warband_id = ?').all(warbandId)
      : db.prepare('SELECT * FROM video_rooms').all()
  ) as Record<string, unknown>[]
  return rows.map((r) => ({
    id: r.id as string,
    warbandId: r.warband_id as string,
    name: r.name as string,
    jitsiRoom: r.jitsi_room as string,
    createdBy: r.created_by as string,
    createdAt: r.created_at as string,
    active: Boolean(r.active),
  }))
}

export function createVideoRoom(input: {
  warbandId: string
  name: string
  createdBy: string
}): VideoRoom {
  const slug = input.name.replace(/[^a-zA-Z0-9]/g, '') || 'Room'
  const room: VideoRoom = {
    id: uuid(),
    warbandId: input.warbandId,
    name: input.name,
    jitsiRoom: `Warband${slug}${Date.now().toString(36)}`,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
    active: true,
  }
  db.prepare(`
    INSERT INTO video_rooms (id, warband_id, name, jitsi_room, created_by, created_at, active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(room.id, room.warbandId, room.name, room.jitsiRoom, room.createdBy, room.createdAt)
  return room
}

export function createChannel(input: {
  warbandId: string
  name: string
  topic?: string
}): Channel {
  const ch: Channel = {
    id: uuid(),
    warbandId: input.warbandId,
    name: input.name.replace(/\s+/g, '-').toLowerCase(),
    topic: input.topic || '',
    kind: 'text',
  }
  db.prepare(`
    INSERT INTO channels (id, warband_id, name, topic, kind) VALUES (?, ?, ?, ?, ?)
  `).run(ch.id, ch.warbandId, ch.name, ch.topic, ch.kind)
  return ch
}

export function createWarband(input: {
  name: string
  tagline?: string
  system?: string
  ownerId: string
}): Warband {
  const id = uuid()
  const generalId = uuid()
  const now = new Date().toISOString()
  db.prepare(`
    INSERT INTO warbands (id, name, tagline, system, icon, created_at)
    VALUES (?, ?, ?, ?, '🎲', ?)
  `).run(id, input.name, input.tagline || 'A new table', input.system || 'System TBD', now)
  db.prepare(
    'INSERT INTO warband_members (warband_id, user_id, role) VALUES (?, ?, ?)',
  ).run(id, input.ownerId, 'gm')
  db.prepare(`
    INSERT INTO channels (id, warband_id, name, topic, kind) VALUES (?, ?, 'general', 'Start here', 'text')
  `).run(generalId, id)
  return listWarbands().find((w) => w.id === id)!
}

export function nextUpcomingEvent(): CalendarEvent | null {
  const row = db
    .prepare(
      `SELECT * FROM events WHERE starts_at >= ? ORDER BY starts_at ASC LIMIT 1`,
    )
    .get(new Date().toISOString()) as Record<string, unknown> | undefined
  return row ? mapEvent(row) : null
}

export function getWarbandName(id: string): string | null {
  const row = db.prepare('SELECT name FROM warbands WHERE id = ?').get(id) as
    | { name: string }
    | undefined
  return row?.name ?? null
}
