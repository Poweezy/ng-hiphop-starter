import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z
    .string()
    .url()
    .refine((value) => /^postgres(?:ql)?:\/\//i.test(value), {
      message: 'must use the postgresql:// or postgres:// protocol',
    }),
  NEXTAUTH_SECRET: z.string().min(32),
  NEXTAUTH_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_QUARANTINE_BUCKET: z.string().optional(),
  AWS_REGION: z.string().optional(),
  S3_PUBLIC_BASE_URL: z.string().url().optional(),
  S3_UPLOAD_URL_TTL_SECONDS: z.string().optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('uploads'),
  SUPABASE_QUARANTINE_BUCKET: z.string().optional(),
  SUPABASE_STORAGE_PUBLIC_URL: z.string().url().optional(),
  EMAIL_PROVIDER: z.enum(['sendgrid', 'console']).optional(),
  SENDGRID_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().email().optional(),
  ADMIN_RESET_SECRET: z.string().min(1),
  CRON_SECRET: z.string().optional(),
  MODERATION_WEBHOOK_URL: z.string().url().optional(),
  VIRUS_SCANNER_ENABLED: z.enum(['true', 'false']).default('false'),
  ALLOW_UNSCANNED_AUDIO: z.enum(['true', 'false']).default('false'),
  ALLOW_UNSCANNED_COVERS: z.enum(['true', 'false']).default('false'),
  VIRUS_SCANNER: z.enum(['clamav', 'webhook']).optional(),
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.string().optional(),
  SCAN_WEBHOOK_URL: z.string().url().optional(),
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.string().optional(),
  TRUSTED_PROXIES: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function validateEnv(): Env {
  if (cachedEnv) return cachedEnv;

  const raw: Record<string, string | undefined> = {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY,
    S3_BUCKET: process.env.S3_BUCKET,
    S3_QUARANTINE_BUCKET: process.env.S3_QUARANTINE_BUCKET,
    AWS_REGION: process.env.AWS_REGION,
    S3_PUBLIC_BASE_URL: process.env.S3_PUBLIC_BASE_URL,
    S3_UPLOAD_URL_TTL_SECONDS: process.env.S3_UPLOAD_URL_TTL_SECONDS,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET,
    SUPABASE_QUARANTINE_BUCKET: process.env.SUPABASE_QUARANTINE_BUCKET,
    SUPABASE_STORAGE_PUBLIC_URL: process.env.SUPABASE_STORAGE_PUBLIC_URL,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    SENDGRID_API_KEY: process.env.SENDGRID_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    ADMIN_RESET_SECRET: process.env.ADMIN_RESET_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    MODERATION_WEBHOOK_URL: process.env.MODERATION_WEBHOOK_URL || undefined,
    VIRUS_SCANNER_ENABLED: process.env.VIRUS_SCANNER_ENABLED,
    ALLOW_UNSCANNED_AUDIO: process.env.ALLOW_UNSCANNED_AUDIO,
    ALLOW_UNSCANNED_COVERS: process.env.ALLOW_UNSCANNED_COVERS,
    VIRUS_SCANNER: process.env.VIRUS_SCANNER,
    CLAMAV_HOST: process.env.CLAMAV_HOST,
    CLAMAV_PORT: process.env.CLAMAV_PORT,
    SCAN_WEBHOOK_URL: process.env.SCAN_WEBHOOK_URL || undefined,
    SENTRY_DSN: process.env.SENTRY_DSN || undefined,
    SENTRY_TRACES_SAMPLE_RATE: process.env.SENTRY_TRACES_SAMPLE_RATE,
    TRUSTED_PROXIES: process.env.TRUSTED_PROXIES,
  };

  // An env var that exists but is set to "" must be treated as unset:
  // zod's `.url()` rejects "" and would otherwise crash every build in
  // environments where optional integration vars are defined-but-empty.
  for (const key of Object.keys(raw) as (keyof typeof raw)[]) {
    if (raw[key] === '') {
      raw[key] = undefined;
    }
  }

  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const missing = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${missing}`);
  }

  cachedEnv = result.data;
  return cachedEnv;
}
