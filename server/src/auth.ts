import type { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import type { User } from './types.js'

const JWT_SECRET = process.env.WARBAND_JWT_SECRET || 'warband-dev-secret-change-me'
const JWT_EXPIRES = process.env.WARBAND_JWT_EXPIRES || '7d'

export interface AuthPayload {
  sub: string
  email: string
  name: string
}

export interface AuthedRequest extends Request {
  user?: AuthPayload
}

export function signToken(user: User): string {
  const payload: AuthPayload = {
    sub: user.id,
    email: user.email || '',
    name: user.name,
  }
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES } as jwt.SignOptions)
}

export function verifyToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthPayload
  } catch {
    return null
  }
}

export function authRequired(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  if (!token) {
    res.status(401).json({ error: 'Authentication required' })
    return
  }
  const payload = verifyToken(token)
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired token' })
    return
  }
  req.user = payload
  next()
}

/** Optional auth — attaches user if token present */
export function authOptional(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined
  if (token) {
    const payload = verifyToken(token)
    if (payload) req.user = payload
  }
  next()
}

export { JWT_SECRET }
