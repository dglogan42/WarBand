import express from 'express'
import cors from 'cors'
import { createServer } from 'http'
import { Server } from 'socket.io'
import ical, { ICalCalendarMethod } from 'ical-generator'
import bcrypt from 'bcryptjs'
import {
  initDb,
  listUsers,
  listWarbands,
  listChannels,
  listMessages,
  listEvents,
  listVideoRooms,
  addMessage,
  createEvent,
  createVideoRoom,
  createChannel,
  createWarband,
  colorFor,
  createUser,
  getUserByEmail,
  getUserById,
  setUserStatus,
  getWarbandName,
} from './db.js'
import { authRequired, authOptional, signToken, verifyToken, type AuthedRequest } from './auth.js'
import { startSlackBot } from './slackBot.js'

initDb()

const PORT = Number(process.env.PORT) || 4000
const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: {
    origin: [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5174',
      process.env.WARBAND_WEB_ORIGIN || '',
    ].filter(Boolean),
  },
})

app.use(cors())
app.use(express.json())

// ── Health ────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'warband',
    auth: true,
    db: 'sqlite',
    slack: Boolean(process.env.SLACK_BOT_TOKEN),
    time: new Date().toISOString(),
  })
})

// ── Auth ──────────────────────────────────────────────

app.post('/api/auth/register', (req, res) => {
  const { email, password, name } = req.body as {
    email?: string
    password?: string
    name?: string
  }
  if (!email?.trim() || !password || password.length < 6 || !name?.trim()) {
    res.status(400).json({ error: 'email, name, and password (min 6) required' })
    return
  }
  if (getUserByEmail(email)) {
    res.status(409).json({ error: 'Email already registered' })
    return
  }
  const user = createUser({ email: email.trim(), password, name: name.trim() })
  const token = signToken(user)
  res.status(201).json({ token, user })
})

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string }
  if (!email || !password) {
    res.status(400).json({ error: 'email and password required' })
    return
  }
  const row = getUserByEmail(email)
  if (!row || !bcrypt.compareSync(password, row.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password' })
    return
  }
  setUserStatus(row.id, 'online')
  const user = getUserById(row.id)!
  const token = signToken(user)
  res.json({ token, user })
})

app.get('/api/auth/me', authRequired, (req: AuthedRequest, res) => {
  const user = getUserById(req.user!.sub)
  if (!user) {
    res.status(404).json({ error: 'User not found' })
    return
  }
  res.json({ user })
})

// ── Bootstrap & domain ────────────────────────────────

app.get('/api/bootstrap', authRequired, (_req, res) => {
  res.json({
    users: listUsers().map(({ email: _e, ...u }) => u),
    warbands: listWarbands(),
    channels: listChannels(),
    events: listEvents(),
    videoRooms: listVideoRooms(),
  })
})

app.get('/api/channels/:channelId/messages', authRequired, (req, res) => {
  res.json(listMessages(req.params.channelId as string))
})

app.post('/api/messages', authRequired, (req: AuthedRequest, res) => {
  const { channelId, body } = req.body as { channelId?: string; body?: string }
  if (!channelId || !body?.trim()) {
    res.status(400).json({ error: 'channelId and body required' })
    return
  }
  const user = getUserById(req.user!.sub)
  if (!user) {
    res.status(401).json({ error: 'User not found' })
    return
  }
  const msg = addMessage({
    channelId,
    userId: user.id,
    userName: user.name,
    avatarColor: user.avatarColor,
    body,
  })
  io.to(`channel:${channelId}`).emit('message:new', msg)
  res.status(201).json(msg)
})

app.get('/api/warbands/:id/events', authRequired, (req, res) => {
  res.json(listEvents(req.params.id as string))
})

app.post('/api/events', authRequired, (req: AuthedRequest, res) => {
  const b = req.body as {
    warbandId?: string
    title?: string
    description?: string
    startsAt?: string
    endsAt?: string
    location?: string
    gameSystem?: string
    attendees?: string[]
    teamsLink?: string
  }
  if (!b.warbandId || !b.title || !b.startsAt || !b.endsAt) {
    res.status(400).json({ error: 'Missing required event fields' })
    return
  }
  const user = getUserById(req.user!.sub)!
  const event = createEvent({
    warbandId: b.warbandId,
    title: b.title,
    description: b.description || '',
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    location: b.location || 'Online',
    gameSystem: b.gameSystem || '',
    hostId: user.id,
    hostName: user.name,
    attendees: b.attendees || [user.id],
    teamsLink: b.teamsLink,
  })
  io.to(`warband:${b.warbandId}`).emit('event:new', event)
  res.status(201).json(event)
})

/** Calendar sync: public ICS (Teams/Outlook/Google). Optional token query for private tables later. */
app.get('/api/warbands/:id/calendar.ics', authOptional, (req, res) => {
  const id = req.params.id as string
  const name = getWarbandName(id)
  if (!name) {
    res.status(404).send('Warband not found')
    return
  }
  const cal = ical({ name: `Warband — ${name}`, method: ICalCalendarMethod.PUBLISH })
  for (const ev of listEvents(id)) {
    cal.createEvent({
      start: new Date(ev.startsAt),
      end: new Date(ev.endsAt),
      summary: ev.title,
      description: [
        ev.description,
        ev.gameSystem ? `System: ${ev.gameSystem}` : '',
        `Host: ${ev.hostName}`,
        ev.teamsLink ? `Teams: ${ev.teamsLink}` : '',
        'Synced from Warband',
      ]
        .filter(Boolean)
        .join('\n'),
      location: ev.location,
      url: ev.teamsLink,
      organizer: { name: ev.hostName, email: 'gm@warband.local' },
    })
  }
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="warband-${id}.ics"`)
  res.send(cal.toString())
})

app.get('/api/warbands/:id/video-rooms', authRequired, (req, res) => {
  res.json(listVideoRooms(req.params.id as string))
})

app.post('/api/video-rooms', authRequired, (req: AuthedRequest, res) => {
  const { warbandId, name } = req.body as { warbandId?: string; name?: string }
  if (!warbandId || !name) {
    res.status(400).json({ error: 'warbandId and name required' })
    return
  }
  const room = createVideoRoom({ warbandId, name, createdBy: req.user!.sub })
  io.to(`warband:${warbandId}`).emit('video:new', room)
  res.status(201).json(room)
})

app.post('/api/channels', authRequired, (req, res) => {
  const { warbandId, name, topic } = req.body as {
    warbandId?: string
    name?: string
    topic?: string
  }
  if (!warbandId || !name) {
    res.status(400).json({ error: 'warbandId and name required' })
    return
  }
  const ch = createChannel({ warbandId, name, topic })
  io.to(`warband:${warbandId}`).emit('channel:new', ch)
  res.status(201).json(ch)
})

app.post('/api/warbands', authRequired, (req: AuthedRequest, res) => {
  const { name, tagline, system } = req.body as {
    name?: string
    tagline?: string
    system?: string
  }
  if (!name) {
    res.status(400).json({ error: 'name required' })
    return
  }
  const wb = createWarband({
    name,
    tagline,
    system,
    ownerId: req.user!.sub,
  })
  io.emit('warband:new', wb)
  res.status(201).json(wb)
})

// ── Socket.IO (JWT in handshake auth.token) ───────────

io.use((socket, next) => {
  const token =
    (socket.handshake.auth?.token as string | undefined) ||
    (socket.handshake.headers.authorization?.replace('Bearer ', '') as string | undefined)
  if (!token) {
    next(new Error('unauthorized'))
    return
  }
  const payload = verifyToken(token)
  if (!payload) {
    next(new Error('unauthorized'))
    return
  }
  socket.data.user = payload
  next()
})

io.on('connection', (socket) => {
  const user = socket.data.user as { sub: string; name: string }
  setUserStatus(user.sub, 'online')
  io.emit('presence', { userId: user.sub, status: 'online' })

  socket.on('join:channel', (channelId: string) => {
    socket.join(`channel:${channelId}`)
  })
  socket.on('leave:channel', (channelId: string) => {
    socket.leave(`channel:${channelId}`)
  })
  socket.on('join:warband', (warbandId: string) => {
    socket.join(`warband:${warbandId}`)
  })
  socket.on('typing', (payload: { channelId: string; userName: string }) => {
    socket.to(`channel:${payload.channelId}`).emit('typing', payload)
  })
  socket.on('presence', (payload: { status: string }) => {
    if (['online', 'away', 'dnd', 'offline'].includes(payload.status)) {
      setUserStatus(user.sub, payload.status)
      io.emit('presence', { userId: user.sub, status: payload.status })
    }
  })
  socket.on('disconnect', () => {
    setUserStatus(user.sub, 'offline')
    io.emit('presence', { userId: user.sub, status: 'offline' })
  })
})

httpServer.listen(PORT, () => {
  console.log(`⚔ Warband API + sockets on http://localhost:${PORT}`)
  void startSlackBot(io)
})
