import bcrypt from "bcryptjs";
import crypto from "crypto";
import type { User } from "next-auth";
import { prisma } from "@/app/db";
import { checkRateLimit } from "@/lib/ratelimit";
import { getClientIp } from "@/lib/ip";

function redactValue(value: string): string {
  const hash = crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
  return `sha256:${hash}`;
}

// Login throttling thresholds (see docs/security/M3_LOGIN_THROTTLING_THREAT_MODEL.md).
// Two-tier design replaces the old combined `login:${ip}:${email}` key, which
// gave every fresh IP a new bucket against the same admin account and left
// distributed guessing unbounded.
const LOGIN_IP_LIMIT = { max: 10, periodSeconds: 900 } as const;
const LOGIN_ACCOUNT_LIMIT = { max: 30, periodSeconds: 900 } as const;

// Credential verification logic, extracted from the NextAuth provider so it
// can be unit-tested without booting the NextAuth runtime. Dependencies are
// injectable; when omitted, the real Prisma/rate-limit implementations are used.
export async function verifyAdminCredentials(
  credentials: Partial<Record<'email' | 'password', unknown>> | undefined,
  req: Request,
  deps: {
    findUser: (email: string) => Promise<{
      id: string;
      email: string;
      role: string;
      password_hash: string;
      tokenVersion: number;
    } | null>;
    checkLimit: (opts: { key: string; max: number; periodSeconds: number }) => Promise<{ allowed: boolean }>;
    clientIp: string;
  } = {
    findUser: (email) => prisma.user.findUnique({ where: { email } }),
    checkLimit: (opts) => checkRateLimit(opts),
    clientIp: '',
  },
): Promise<User | null> {
  if (!credentials?.email || !credentials?.password) {
    console.error('[auth] login denied: missing credentials fields');
    return null;
  }

  const email = String(credentials.email).toLowerCase().trim();
  const password = String(credentials.password);

  const ip = deps.clientIp || getClientIp(req);

  // Tier 1 — broad per-IP cap: stops single-source brute force and credential
  // stuffing. Checked first so IP-blocked attackers cannot consume
  // account-level slots.
  const ipLimit = await deps.checkLimit({
    key: `login-ip:${ip}`,
    max: LOGIN_IP_LIMIT.max,
    periodSeconds: LOGIN_IP_LIMIT.periodSeconds,
  });
  if (!ipLimit.allowed) {
    // Production function logs should show this line directly before the
    // generic CredentialsSignin error — the most common cause of a bare
    // CredentialsSignin is fail-closed rate limiting when Upstash env vars
    // are missing on the deployment host.
    console.error('[auth] login denied: per-IP rate limit exceeded', {
      emailHash: redactValue(email),
      ipHash: redactValue(ip),
    });
    return null;
  }

  // Tier 2 — lenient per-account cap: bounds distributed (rotating-IP) guessing
  // against one account. High enough that a legitimate admin is not locked out
  // by ordinary mistakes; tripping it is logged as a distinct alert signal for
  // lockout/brute-force monitoring.
  const accountLimit = await deps.checkLimit({
    key: `login-acct:${email}`,
    max: LOGIN_ACCOUNT_LIMIT.max,
    periodSeconds: LOGIN_ACCOUNT_LIMIT.periodSeconds,
  });
  if (!accountLimit.allowed) {
    console.error(
      '[auth] login denied: per-account rate limit exceeded (possible distributed brute-force or lockout attempt)',
      {
        emailHash: redactValue(email),
        ipHash: redactValue(ip),
      },
    );
    return null;
  }

  const user = await deps.findUser(email);

  if (!user) {
    console.error('[auth] login failed: no user row for email', { emailHash: redactValue(email) });
    return null;
  }
  if (user.role !== "ADMIN") {
    console.error('[auth] login failed: non-admin role', {
      emailHash: redactValue(email),
      role: user.role,
    });
    return null;
  }

  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    console.error('[auth] login failed: invalid password', { emailHash: redactValue(email) });
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
  } as User;
}