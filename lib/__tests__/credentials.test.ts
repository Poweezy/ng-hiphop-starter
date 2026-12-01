import { describe, it, expect, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import type { User } from 'next-auth';
import { verifyAdminCredentials } from '@/lib/credentials';

// The real @/app/db constructs PrismaClient and runs validateEnv() at import
// time, which requires DATABASE_URL / NEXTAUTH_SECRET / ADMIN_RESET_SECRET to
// be present. This suite exercises verifyAdminCredentials exclusively through
// injected deps, so stub the db module to keep it hermetic — otherwise the
// suite crashes in CI, where no .env file exists. Plain arrows (not vi.fn())
// keep the hoisted factory free of import-order pitfalls; the mock is never
// invoked because every test passes explicit deps.
vi.mock('@/app/db', () => ({
  prisma: {
    user: { findUnique: () => Promise.resolve(null) },
  },
}));

const req = new Request('http://localhost:3000/api/auth/callback/credentials');

function makeDeps(overrides: Partial<Parameters<typeof verifyAdminCredentials>[2]> = {}) {
  const findUser = vi.fn().mockResolvedValue(null);
  const checkLimit = vi.fn().mockResolvedValue({ allowed: true });
  const deps = { findUser, checkLimit, clientIp: '127.0.0.1', ...overrides } as NonNullable<Parameters<typeof verifyAdminCredentials>[2]>;
  return { deps, findUser, checkLimit };
}

const adminRow = {
  id: 'u1',
  email: 'admin@ng.com',
  role: 'ADMIN',
  password_hash: '',
  tokenVersion: 0,
};

describe('verifyAdminCredentials', () => {
  it('authenticates a valid admin with correct password', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    findUser.mockResolvedValue({
      ...adminRow,
      password_hash: await bcrypt.hash('correct-password', 4),
    });
    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'correct-password' },
      req,
      deps,
    );
    expect(user).toMatchObject({ id: 'u1', email: 'admin@ng.com', role: 'ADMIN' });
  });

  it('rejects a wrong password', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    findUser.mockResolvedValue({
      ...adminRow,
      password_hash: await bcrypt.hash('correct-password', 4),
    });
    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'wrong' },
      req,
      deps,
    );
    expect(user).toBeNull();
  });

  it('rejects users without the ADMIN role', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    findUser.mockResolvedValue({
      ...adminRow,
      role: 'USER',
      password_hash: await bcrypt.hash('correct-password', 4),
    });
    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'correct-password' },
      req,
      deps,
    );
    expect(user).toBeNull();
  });

  it('rejects unknown emails without leaking existence', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    const user = await verifyAdminCredentials(
      { email: 'nobody@ng.com', password: 'whatever' },
      req,
      deps,
    );
    expect(user).toBeNull();
  });

  it('redacts email and ip values in auth failure logs', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    findUser.mockResolvedValue({
      ...adminRow,
      password_hash: await bcrypt.hash('correct-password', 4),
    });
    const logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'wrong' },
      req,
      deps,
    );

    const logText = logSpy.mock.calls.map((args) => JSON.stringify(args)).join(' ');
    expect(logText).not.toContain('admin@ng.com');
    expect(logText).not.toContain('127.0.0.1');
    expect(logText).toContain('emailHash');
    logSpy.mockRestore();
  });

  it('rejects when rate limited before touching the database', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    checkLimit.mockResolvedValue({ allowed: false });
    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'correct-password' },
      req,
      deps,
    );
    expect(user).toBeNull();
    expect(deps.findUser).not.toHaveBeenCalled();
  });

  it('rejects missing credentials', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    expect(await verifyAdminCredentials(undefined, req, deps)).toBeNull();
    expect(await verifyAdminCredentials({ email: 'a@b.c' }, req, deps)).toBeNull();
    expect(await verifyAdminCredentials({ password: 'x' }, req, deps)).toBeNull();
  });

  it('normalizes the email before lookup', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    await verifyAdminCredentials(
      { email: '  ADMIN@NG.com ', password: 'x' },
      req,
      deps,
    );
    expect(deps.findUser).toHaveBeenCalledWith('admin@ng.com');
  });

  it('applies a broad per-IP limit and a lenient per-account limit', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'x' },
      req,
      deps,
    );
    expect(checkLimit).toHaveBeenNthCalledWith(1, {
      key: 'login-ip:127.0.0.1',
      max: 10,
      periodSeconds: 900,
    });
    expect(checkLimit).toHaveBeenNthCalledWith(2, {
      key: 'login-acct:admin@ng.com',
      max: 30,
      periodSeconds: 900,
    });
  });

  it('denies when the per-IP limit trips and does not consult the account limiter', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    checkLimit.mockResolvedValueOnce({ allowed: false }).mockResolvedValueOnce({ allowed: true });
    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'correct-password' },
      req,
      deps,
    );
    expect(user).toBeNull();
    expect(checkLimit).toHaveBeenCalledTimes(1);
    expect(findUser).not.toHaveBeenCalled();
  });

  it('denies with an alert signal when the per-account limit trips', async () => {
    const { deps, findUser, checkLimit } = makeDeps();
    const logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    checkLimit.mockResolvedValueOnce({ allowed: true }).mockResolvedValueOnce({ allowed: false });

    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'correct-password' },
      req,
      deps,
    );

    expect(user).toBeNull();
    expect(findUser).not.toHaveBeenCalled();
    const logText = logSpy.mock.calls.map((args) => JSON.stringify(args)).join(' ');
    expect(logText).toContain('per-account rate limit exceeded');
    expect(logText).not.toContain('admin@ng.com');
    logSpy.mockRestore();
  });

  it('still denies all attempts when rate limiting fails closed', async () => {
    const { deps, checkLimit } = makeDeps();
    checkLimit.mockResolvedValue({ allowed: false });
    const user = await verifyAdminCredentials(
      { email: 'admin@ng.com', password: 'correct-password' },
      req,
      deps,
    );
    expect(user).toBeNull();
    expect(checkLimit).toHaveBeenCalledTimes(1);
  });
});
