export interface User {
  id: string
  email?: string
  name: string
  avatarColor: string
  status: 'online' | 'away' | 'dnd' | 'offline'
}

export interface Channel {
  id: string
  warbandId: string
  name: string
  topic: string
  kind: 'text' | 'voice' | 'announcement'
}

export interface Message {
  id: string
  channelId: string
  userId: string
  userName: string
  avatarColor: string
  body: string
  createdAt: string
}

export interface CalendarEvent {
  id: string
  warbandId: string
  title: string
  description: string
  startsAt: string
  endsAt: string
  location: string
  gameSystem: string
  hostId: string
  hostName: string
  attendees: string[]
  videoRoomId?: string
  teamsLink?: string
}

export interface VideoRoom {
  id: string
  warbandId: string
  name: string
  jitsiRoom: string
  createdBy: string
  createdAt: string
  active: boolean
}

export interface Warband {
  id: string
  name: string
  tagline: string
  system: string
  icon: string
  memberIds: string[]
  channelIds: string[]
}

export type MainView = 'chat' | 'calendar' | 'video' | 'members'
