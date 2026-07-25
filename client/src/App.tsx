import { useEffect, useMemo, useRef, useState } from 'react'
import { io, Socket } from 'socket.io-client'
import {
  CalendarDays,
  Hash,
  LogOut,
  MessageSquare,
  Plus,
  Users,
  Video,
  Download,
  ExternalLink,
  Send,
  Swords,
} from 'lucide-react'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { api, getToken, setToken } from './api'
import type {
  CalendarEvent,
  Channel,
  MainView,
  Message,
  User,
  VideoRoom,
  Warband,
} from './types'

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}

export default function App() {
  const [me, setMe] = useState<(User & { email?: string }) | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('demo@warband.local')
  const [password, setPassword] = useState('warband')
  const [regName, setRegName] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [users, setUsers] = useState<User[]>([])
  const [warbands, setWarbands] = useState<Warband[]>([])
  const [channels, setChannels] = useState<Channel[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [videoRooms, setVideoRooms] = useState<VideoRoom[]>([])
  const [messages, setMessages] = useState<Message[]>([])

  const [warbandId, setWarbandId] = useState<string | null>(null)
  const [channelId, setChannelId] = useState<string | null>(null)
  const [view, setView] = useState<MainView>('chat')
  const [draft, setDraft] = useState('')
  const [typing, setTyping] = useState<string | null>(null)
  const [activeVideo, setActiveVideo] = useState<VideoRoom | null>(null)

  const [modal, setModal] = useState<null | 'event' | 'channel' | 'warband' | 'video'>(null)
  const [form, setForm] = useState<Record<string, string>>({})

  const socketRef = useRef<Socket | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const typingTimer = useRef<number | null>(null)

  const warband = warbands.find((w) => w.id === warbandId) || null
  const channel = channels.find((c) => c.id === channelId) || null
  const wbChannels = useMemo(
    () => channels.filter((c) => c.warbandId === warbandId),
    [channels, warbandId],
  )
  const wbEvents = useMemo(
    () =>
      events
        .filter((e) => e.warbandId === warbandId)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [events, warbandId],
  )
  const wbVideos = useMemo(
    () => videoRooms.filter((r) => r.warbandId === warbandId),
    [videoRooms, warbandId],
  )
  const members = useMemo(() => {
    if (!warband) return []
    return warband.memberIds
      .map((id) => users.find((u) => u.id === id))
      .filter(Boolean) as User[]
  }, [warband, users])

  // Restore session
  useEffect(() => {
    const token = getToken()
    if (!token) {
      setLoading(false)
      return
    }
    api
      .me()
      .then(({ user }) => setMe(user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false))
  }, [])

  const doLogin = async () => {
    setAuthBusy(true)
    setAuthError(null)
    try {
      const res = await api.login(email.trim(), password)
      setToken(res.token)
      setMe(res.user)
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Login failed')
    } finally {
      setAuthBusy(false)
    }
  }

  const doRegister = async () => {
    setAuthBusy(true)
    setAuthError(null)
    try {
      const res = await api.register(email.trim(), password, regName.trim() || email.split('@')[0])
      setToken(res.token)
      setMe(res.user)
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : 'Register failed')
    } finally {
      setAuthBusy(false)
    }
  }

  const logout = () => {
    socketRef.current?.disconnect()
    socketRef.current = null
    setToken(null)
    setMe(null)
    setWarbands([])
    setMessages([])
  }

  // Bootstrap + sockets when authenticated
  useEffect(() => {
    if (!me) return
    const token = getToken()
    if (!token) return

    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const data = await api.bootstrap()
        if (cancelled) return
        setUsers(data.users)
        setWarbands(data.warbands)
        setChannels(data.channels)
        setEvents(data.events)
        setVideoRooms(data.videoRooms)
        const firstWb = data.warbands[0]
        if (firstWb) {
          setWarbandId(firstWb.id)
          const firstCh = data.channels.find((c) => c.warbandId === firstWb.id)
          if (firstCh) setChannelId(firstCh.id)
        }
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    const socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: { token },
    })
    socketRef.current = socket
    socket.on('message:new', (msg: Message) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
    })
    socket.on('event:new', (ev: CalendarEvent) => {
      setEvents((prev) => [...prev, ev])
    })
    socket.on('video:new', (room: VideoRoom) => {
      setVideoRooms((prev) => [...prev, room])
    })
    socket.on('channel:new', (ch: Channel) => {
      setChannels((prev) => [...prev, ch])
    })
    socket.on('warband:new', (wb: Warband) => {
      setWarbands((prev) => [...prev, wb])
    })
    socket.on('typing', (p: { channelId: string; userName: string }) => {
      if (p.userName === me.name) return
      setTyping(`${p.userName} is typing…`)
      window.setTimeout(() => setTyping(null), 2000)
    })
    socket.on('presence', (p: { userId: string; status: User['status'] }) => {
      setUsers((prev) =>
        prev.map((u) => (u.id === p.userId ? { ...u, status: p.status } : u)),
      )
    })

    return () => {
      cancelled = true
      socket.disconnect()
    }
  }, [me?.id])

  useEffect(() => {
    if (!channelId || !me) return
    const socket = socketRef.current
    socket?.emit('join:channel', channelId)
    api.messages(channelId).then(setMessages).catch(console.error)
    return () => {
      socket?.emit('leave:channel', channelId)
    }
  }, [channelId, me?.id])

  useEffect(() => {
    if (warbandId) socketRef.current?.emit('join:warband', warbandId)
  }, [warbandId])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const selectWarband = (id: string) => {
    setWarbandId(id)
    setActiveVideo(null)
    const ch = channels.find((c) => c.warbandId === id)
    setChannelId(ch?.id ?? null)
    setView('chat')
  }

  const send = async () => {
    if (!me || !channelId || !draft.trim()) return
    const body = draft.trim()
    setDraft('')
    try {
      await api.sendMessage({ channelId, body })
    } catch (e) {
      setDraft(body)
      console.error(e)
    }
  }

  const onDraftChange = (value: string) => {
    setDraft(value)
    if (!channelId || !me) return
    if (typingTimer.current) window.clearTimeout(typingTimer.current)
    typingTimer.current = window.setTimeout(() => {
      socketRef.current?.emit('typing', { channelId, userName: me.name })
    }, 200)
  }

  const openModal = (kind: typeof modal) => {
    setForm({})
    setModal(kind)
  }

  const submitModal = async () => {
    if (!me || !warbandId) return
    try {
      if (modal === 'channel' && form.name) {
        const ch = await api.createChannel({
          warbandId,
          name: form.name,
          topic: form.topic,
        })
        setChannelId(ch.id)
        setView('chat')
      }
      if (modal === 'warband' && form.name) {
        const wb = await api.createWarband({
          name: form.name,
          tagline: form.tagline,
          system: form.system,
        })
        setWarbandId(wb.id)
      }
      if (modal === 'video' && form.name) {
        const room = await api.createVideoRoom({ warbandId, name: form.name })
        setActiveVideo(room)
        setView('video')
      }
      if (modal === 'event' && form.title && form.startsAt && form.endsAt) {
        await api.createEvent({
          warbandId,
          title: form.title,
          description: form.description || '',
          startsAt: new Date(form.startsAt).toISOString(),
          endsAt: new Date(form.endsAt).toISOString(),
          location: form.location || 'Online',
          gameSystem: form.gameSystem || warband?.system || '',
          teamsLink: form.teamsLink || undefined,
        })
        setView('calendar')
      }
      setModal(null)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed')
    }
  }

  if (loading && !me) {
    return <div className="loading">Loading Warband…</div>
  }

  if (!me) {
    return (
      <div className="gate">
        <div className="gate-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <Swords size={28} color="var(--accent)" />
            <h1>Warband</h1>
          </div>
          <p className="sub">
            Sign in to your tabletop hub — channels, calendar sync, messaging, and video. JWT auth ·
            SQLite · Teams & Slack ready.
          </p>

          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <button
              type="button"
              className={`btn sm ${authMode === 'login' ? 'primary' : ''}`}
              onClick={() => setAuthMode('login')}
            >
              Log in
            </button>
            <button
              type="button"
              className={`btn sm ${authMode === 'register' ? 'primary' : ''}`}
              onClick={() => setAuthMode('register')}
            >
              Register
            </button>
          </div>

          {authMode === 'register' && (
            <>
              <label htmlFor="reg-name">Display name</label>
              <input
                id="reg-name"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Kael Ironfist"
              />
            </>
          )}

          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void (authMode === 'login' ? doLogin() : doRegister())
            }}
          />

          {authError && (
            <p style={{ color: 'var(--accent-2)', fontSize: 14, marginBottom: 12 }}>{authError}</p>
          )}

          <button
            type="button"
            className="btn primary"
            style={{ width: '100%' }}
            disabled={authBusy}
            onClick={() => void (authMode === 'login' ? doLogin() : doRegister())}
          >
            {authBusy ? 'Please wait…' : authMode === 'login' ? 'Enter the warband' : 'Create account'}
          </button>

          <p className="sub" style={{ marginTop: 16, marginBottom: 0, fontSize: 13 }}>
            Demo: <code>demo@warband.local</code> / <code>warband</code>
          </p>
        </div>
      </div>
    )
  }

  if (loading) {
    return <div className="loading">Gathering the warband…</div>
  }

  if (error) {
    return (
      <div className="loading">
        <div>
          <p>Could not load: {error}</p>
          <button type="button" className="btn primary sm" style={{ marginTop: 12 }} onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <aside className="rail" aria-label="Warbands">
        <div className="rail-logo" title="Warband">
          W
        </div>
        {warbands.map((w) => (
          <button
            key={w.id}
            type="button"
            className={`rail-item ${w.id === warbandId ? 'active' : ''}`}
            title={w.name}
            onClick={() => selectWarband(w.id)}
          >
            {w.icon}
          </button>
        ))}
        <button
          type="button"
          className="rail-item rail-add"
          title="New warband"
          onClick={() => openModal('warband')}
        >
          <Plus size={20} />
        </button>
      </aside>

      <aside className="sidebar">
        <div className="sidebar-head">
          <h2>{warband?.name ?? 'Select a warband'}</h2>
          <p>
            {warband?.system} · {warband?.tagline}
          </p>
        </div>

        <div className="nav-section">
          Channels
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => openModal('channel')}
            title="Add channel"
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="channel-list">
          {wbChannels.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`channel-btn ${c.id === channelId && view === 'chat' ? 'active' : ''}`}
              onClick={() => {
                setChannelId(c.id)
                setView('chat')
              }}
            >
              <Hash size={15} />
              {c.name}
            </button>
          ))}
        </div>

        <div className="view-tabs">
          {(
            [
              { id: 'chat' as const, icon: MessageSquare, label: 'Chat' },
              { id: 'calendar' as const, icon: CalendarDays, label: 'Calendar' },
              { id: 'video' as const, icon: Video, label: 'Video' },
              { id: 'members' as const, icon: Users, label: 'Members' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`view-tab ${view === t.id ? 'active' : ''}`}
              title={t.label}
              onClick={() => setView(t.id)}
            >
              <t.icon size={18} />
            </button>
          ))}
        </div>

        <div className="user-chip">
          <div className="avatar" style={{ background: me.avatarColor }}>
            {initials(me.name)}
            <span className="status-dot online" />
          </div>
          <div className="meta">
            <strong>{me.name}</strong>
            <span>{me.email || 'Online'}</span>
          </div>
          <button type="button" className="btn sm ghost" title="Sign out" onClick={logout}>
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <section className="main">
        {view === 'chat' && channel && (
          <>
            <header className="main-header">
              <div>
                <h1>
                  <Hash size={18} style={{ verticalAlign: -3, marginRight: 4 }} />
                  {channel.name}
                </h1>
                <div className="topic">{channel.topic || 'No topic set'}</div>
              </div>
            </header>
            <div className="main-body">
              <div className="messages">
                {messages.map((m) => (
                  <article key={m.id} className="msg">
                    <div className="avatar lg" style={{ background: m.avatarColor }}>
                      {initials(m.userName)}
                    </div>
                    <div>
                      <div className="head">
                        <strong>{m.userName}</strong>
                        <time dateTime={m.createdAt}>
                          {formatDistanceToNow(parseISO(m.createdAt), { addSuffix: true })}
                        </time>
                      </div>
                      <div className="body">{m.body}</div>
                    </div>
                  </article>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </div>
            <div className="typing">{typing}</div>
            <div className="composer">
              <input
                placeholder={`Message #${channel.name}`}
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void send()
                  }
                }}
              />
              <button
                type="button"
                className="btn primary"
                onClick={() => void send()}
                disabled={!draft.trim()}
              >
                <Send size={16} />
              </button>
            </div>
          </>
        )}

        {view === 'calendar' && warband && (
          <>
            <header className="main-header">
              <div>
                <h1>Session calendar</h1>
                <div className="topic">Sync to Outlook, Google, Apple, or Teams via ICS</div>
              </div>
            </header>
            <div className="main-body calendar-wrap">
              <div className="calendar-toolbar">
                <button type="button" className="btn primary sm" onClick={() => openModal('event')}>
                  <Plus size={14} /> Schedule session
                </button>
                <a className="btn sm" href={api.calendarIcsUrl(warband.id)} download>
                  <Download size={14} /> Export .ics
                </a>
              </div>
              {wbEvents.length === 0 && <div className="empty">No sessions scheduled yet.</div>}
              <div className="event-list">
                {wbEvents.map((ev) => (
                  <article key={ev.id} className="event-card">
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                      <span className="badge">{ev.gameSystem || warband.system}</span>
                    </div>
                    <h3>{ev.title}</h3>
                    <div className="meta">
                      <span>
                        {format(parseISO(ev.startsAt), 'EEE MMM d · h:mm a')} –{' '}
                        {format(parseISO(ev.endsAt), 'h:mm a')}
                      </span>
                      <span>{ev.location}</span>
                      <span>Host: {ev.hostName}</span>
                    </div>
                    {ev.description && <p>{ev.description}</p>}
                    <div className="event-actions">
                      {ev.teamsLink && (
                        <a
                          className="btn teams sm"
                          href={ev.teamsLink}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink size={14} /> Open in Teams
                        </a>
                      )}
                      {ev.videoRoomId && (
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            const room = videoRooms.find((r) => r.id === ev.videoRoomId)
                            if (room) {
                              setActiveVideo(room)
                              setView('video')
                            }
                          }}
                        >
                          <Video size={14} /> Join Warband video
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </>
        )}

        {view === 'video' && warband && (
          <>
            <header className="main-header">
              <div>
                <h1>Video table</h1>
                <div className="topic">Jitsi rooms · Teams links on calendar events</div>
              </div>
              <button type="button" className="btn primary sm" onClick={() => openModal('video')}>
                <Plus size={14} /> New room
              </button>
            </header>
            <div className="main-body video-wrap">
              <div className="video-list">
                {wbVideos.map((room) => (
                  <div key={room.id} className="video-card">
                    <h3>{room.name}</h3>
                    <p>
                      {room.active ? 'Active' : 'Closed'} · created{' '}
                      {formatDistanceToNow(parseISO(room.createdAt), { addSuffix: true })}
                    </p>
                    <button
                      type="button"
                      className="btn primary sm"
                      onClick={() => setActiveVideo(room)}
                    >
                      <Video size={14} /> Join
                    </button>
                  </div>
                ))}
                {wbVideos.length === 0 && (
                  <div className="empty" style={{ gridColumn: '1 / -1' }}>
                    No video rooms yet — create one for your next session.
                  </div>
                )}
              </div>
              {activeVideo && (
                <div className="jitsi-frame">
                  <iframe
                    title={activeVideo.name}
                    allow="camera; microphone; fullscreen; display-capture; autoplay"
                    src={`https://meet.jit.si/${activeVideo.jitsiRoom}#userInfo.displayName="${encodeURIComponent(me.name)}"`}
                  />
                </div>
              )}
            </div>
          </>
        )}

        {view === 'members' && warband && (
          <>
            <header className="main-header">
              <div>
                <h1>Team group</h1>
                <div className="topic">
                  {members.length} members · {warband.name}
                </div>
              </div>
            </header>
            <div className="main-body members-wrap">
              {members.map((u) => (
                <div key={u.id} className="member-card">
                  <div className="avatar lg" style={{ background: u.avatarColor }}>
                    {initials(u.name)}
                    <span className={`status-dot ${u.status}`} />
                  </div>
                  <div>
                    <strong>{u.name}</strong>
                    <span>{u.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {modal && (
        <div className="modal-backdrop" role="dialog" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>
              {modal === 'event' && 'Schedule session'}
              {modal === 'channel' && 'New channel'}
              {modal === 'warband' && 'Create warband'}
              {modal === 'video' && 'New video room'}
            </h2>

            {modal === 'channel' && (
              <>
                <div className="field">
                  <label>Name</label>
                  <input
                    value={form.name || ''}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="session-zero"
                  />
                </div>
                <div className="field">
                  <label>Topic</label>
                  <input
                    value={form.topic || ''}
                    onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
                  />
                </div>
              </>
            )}

            {modal === 'warband' && (
              <>
                <div className="field">
                  <label>Name</label>
                  <input
                    value={form.name || ''}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="The Silver Table"
                  />
                </div>
                <div className="field">
                  <label>Game system</label>
                  <input
                    value={form.system || ''}
                    onChange={(e) => setForm((f) => ({ ...f, system: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Tagline</label>
                  <input
                    value={form.tagline || ''}
                    onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                  />
                </div>
              </>
            )}

            {modal === 'video' && (
              <div className="field">
                <label>Room name</label>
                <input
                  value={form.name || ''}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Saturday Table"
                />
              </div>
            )}

            {modal === 'event' && (
              <>
                <div className="field">
                  <label>Title</label>
                  <input
                    value={form.title || ''}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Starts</label>
                  <input
                    type="datetime-local"
                    value={form.startsAt || ''}
                    onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Ends</label>
                  <input
                    type="datetime-local"
                    value={form.endsAt || ''}
                    onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Location</label>
                  <input
                    value={form.location || ''}
                    onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Teams meeting link</label>
                  <input
                    value={form.teamsLink || ''}
                    onChange={(e) => setForm((f) => ({ ...f, teamsLink: e.target.value }))}
                    placeholder="https://teams.microsoft.com/..."
                  />
                </div>
                <div className="field">
                  <label>Description</label>
                  <textarea
                    value={form.description || ''}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  />
                </div>
              </>
            )}

            <div className="modal-actions">
              <button type="button" className="btn sm" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="button" className="btn primary sm" onClick={() => void submitModal()}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
