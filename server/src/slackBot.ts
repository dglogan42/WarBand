/**
 * Optional Slack Bolt bot.
 * Starts only when SLACK_BOT_TOKEN + SLACK_SIGNING_SECRET (+ optional SLACK_APP_TOKEN for Socket Mode) are set.
 */
import type { Server as SocketServer } from 'socket.io'
import {
  listEvents,
  listWarbands,
  nextUpcomingEvent,
  addMessage,
  colorFor,
  listChannels,
  getWarbandName,
} from './db.js'

export async function startSlackBot(io: SocketServer): Promise<void> {
  const botToken = process.env.SLACK_BOT_TOKEN
  const signingSecret = process.env.SLACK_SIGNING_SECRET
  const appToken = process.env.SLACK_APP_TOKEN

  if (!botToken || !signingSecret) {
    console.log('Slack bot idle · set SLACK_BOT_TOKEN + SLACK_SIGNING_SECRET to enable')
    return
  }

  const { App } = await import('@slack/bolt')

  const app = new App({
    token: botToken,
    signingSecret,
    socketMode: Boolean(appToken),
    appToken: appToken || undefined,
    port: Number(process.env.SLACK_PORT) || 4001,
  })

  app.command('/warband', async ({ command, ack, respond }) => {
    await ack()
    const text = (command.text || '').trim().toLowerCase()
    const [sub, ...rest] = text.split(/\s+/)

    if (!sub || sub === 'help') {
      await respond({
        response_type: 'ephemeral',
        text: [
          '*Warband* commands:',
          '`/warband next` — next upcoming session',
          '`/warband sessions` — upcoming sessions',
          '`/warband tables` — list warbands',
          '`/warband post <channel-name> <message>` — post into a Warband channel',
          '`/warband help` — this message',
        ].join('\n'),
      })
      return
    }

    if (sub === 'next') {
      const ev = nextUpcomingEvent()
      if (!ev) {
        await respond({ response_type: 'ephemeral', text: 'No upcoming sessions scheduled.' })
        return
      }
      const wb = getWarbandName(ev.warbandId) || ev.warbandId
      await respond({
        response_type: 'in_channel',
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: `⚔ Next session: ${ev.title}` },
          },
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: `*Table*\n${wb}` },
              { type: 'mrkdwn', text: `*System*\n${ev.gameSystem || '—'}` },
              { type: 'mrkdwn', text: `*When*\n<!date^${Math.floor(new Date(ev.startsAt).getTime() / 1000)}^{date_short_pretty} {time}|${ev.startsAt}>` },
              { type: 'mrkdwn', text: `*Host*\n${ev.hostName}` },
            ],
          },
          ...(ev.teamsLink
            ? [
                {
                  type: 'actions' as const,
                  elements: [
                    {
                      type: 'button' as const,
                      text: { type: 'plain_text' as const, text: 'Open Teams' },
                      url: ev.teamsLink,
                      style: 'primary' as const,
                    },
                  ],
                },
              ]
            : []),
        ],
      })
      return
    }

    if (sub === 'sessions') {
      const events = listEvents()
        .filter((e) => new Date(e.endsAt) >= new Date())
        .slice(0, 8)
      if (!events.length) {
        await respond({ response_type: 'ephemeral', text: 'No upcoming sessions.' })
        return
      }
      const lines = events.map((e) => {
        const when = new Date(e.startsAt).toLocaleString()
        return `• *${e.title}* — ${when} (${e.gameSystem || 'TTRPG'})`
      })
      await respond({ response_type: 'ephemeral', text: `*Upcoming sessions*\n${lines.join('\n')}` })
      return
    }

    if (sub === 'tables') {
      const wbs = listWarbands()
      const lines = wbs.map((w) => `• ${w.icon} *${w.name}* — ${w.system} (${w.memberIds.length} members)`)
      await respond({ response_type: 'ephemeral', text: `*Warbands*\n${lines.join('\n')}` })
      return
    }

    if (sub === 'post') {
      const channelName = rest[0]
      const body = rest.slice(1).join(' ').trim()
      if (!channelName || !body) {
        await respond({
          response_type: 'ephemeral',
          text: 'Usage: `/warband post <channel-name> <message>`',
        })
        return
      }
      const ch = listChannels().find((c) => c.name === channelName.replace(/^#/, ''))
      if (!ch) {
        await respond({ response_type: 'ephemeral', text: `Channel not found: ${channelName}` })
        return
      }
      const userName = command.user_name || 'Slack'
      const msg = addMessage({
        channelId: ch.id,
        userId: `slack:${command.user_id}`,
        userName: `${userName} (Slack)`,
        avatarColor: colorFor(userName),
        body: body,
      })
      io.to(`channel:${ch.id}`).emit('message:new', msg)
      await respond({
        response_type: 'ephemeral',
        text: `Posted to Warband *#${ch.name}*: ${body}`,
      })
      return
    }

    await respond({
      response_type: 'ephemeral',
      text: `Unknown subcommand \`${sub}\`. Try \`/warband help\`.`,
    })
  })

  app.event('app_mention', async ({ event, say }) => {
    const ev = nextUpcomingEvent()
    if (!ev) {
      await say(`Hey <@${event.user}> — no upcoming Warband sessions. Schedule one in the app.`)
      return
    }
    await say(
      `Hey <@${event.user}> — next table is *${ev.title}* on ${new Date(ev.startsAt).toLocaleString()}. Use \`/warband next\` for details.`,
    )
  })

  await app.start()
  console.log(
    `Slack bot online · ${appToken ? 'Socket Mode' : `HTTP :${process.env.SLACK_PORT || 4001}`}`,
  )
}
