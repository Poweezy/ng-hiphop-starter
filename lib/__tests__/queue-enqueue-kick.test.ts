import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Tests for the enqueue() inline drain kick (lib/queue.ts).
 *
 * enqueue() must start processing right away so a new job never waits for a
 * poll tick. On serverless the kick goes through next/server's after(), which
 * keeps the invocation alive until the drain finishes; outside a request
 * scope after() throws and enqueue() falls back to fire-and-forget.
 *
 * NEXT_PHASE is stubbed to 'phase-production-build' BEFORE the module import
 * so the module-level background tick loop (setInterval + self-rescheduling
 * setTimeout chain) never starts in the test process.
 */

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  jobCreate: vi.fn(),
  jobFindMany: vi.fn(),
  captureQueueError: vi.fn(),
}));

vi.mock('next/server', () => ({
  after: mocks.after,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    job: {
      create: mocks.jobCreate,
      findMany: mocks.jobFindMany,
    },
  },
}));

vi.mock('@/lib/observability', () => ({
  captureQueueError: mocks.captureQueueError,
}));

describe('enqueue inline drain kick', () => {
  let enqueue: typeof import('@/lib/queue')['enqueue'];

  beforeAll(async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    ({ enqueue } = await import('@/lib/queue'));
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.jobCreate.mockResolvedValue({});
    // Empty queue: processQueue claims nothing and returns immediately.
    mocks.jobFindMany.mockResolvedValue([]);
  });

  it('persists the job and schedules the drain via after() when a request scope exists', async () => {
    mocks.after.mockImplementation((cb: () => unknown) => cb());

    const task = await enqueue('test.task', { hello: 'world' });

    expect(task.type).toBe('test.task');
    expect(mocks.jobCreate).toHaveBeenCalledTimes(1);
    expect(mocks.jobCreate.mock.calls[0]![0]).toMatchObject({
      data: { type: 'test.task', status: 'pending' },
    });
    expect(mocks.after).toHaveBeenCalledTimes(1);

    // The after() callback runs the drain (processQueue claims jobs).
    await vi.waitFor(() => {
      expect(mocks.jobFindMany).toHaveBeenCalled();
    });
  });

  it('falls back to fire-and-forget processing when after() is unavailable (no request scope)', async () => {
    mocks.after.mockImplementation(() => {
      throw new Error('after() was called outside a request scope');
    });

    const task = await enqueue('test.task', {});

    expect(task.type).toBe('test.task');
    expect(mocks.jobCreate).toHaveBeenCalledTimes(1);

    // The fallback kick still processes the queue.
    await vi.waitFor(() => {
      expect(mocks.jobFindMany).toHaveBeenCalled();
    });

    // Neither path should report an error for a normal empty-queue drain.
    expect(mocks.captureQueueError).not.toHaveBeenCalled();
  });

  it('reports a failing drain to observability without rejecting enqueue()', async () => {
    mocks.after.mockImplementation((cb: () => unknown) => cb());
    mocks.jobFindMany.mockRejectedValue(new Error('database unreachable'));

    await expect(enqueue('test.task', {})).resolves.toMatchObject({ type: 'test.task' });

    await vi.waitFor(() => {
      expect(mocks.captureQueueError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({ jobType: 'enqueue-kick' }),
      );
    });
  });
});
