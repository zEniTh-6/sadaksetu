import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";
import type { DuplicateConfig } from "./domain/duplicates";
import type { LocationCheckConfig } from "./domain/locationCheck";
import {
  PRIORITIES,
  type Priority,
  type PriorityConfig,
} from "./domain/priority";
import type { PhoneTimeConfig } from "./domain/phoneTime";
import type { RecurrenceConfig } from "./domain/recurrence";
import type { TrackRecordConfig } from "./domain/trackRecord";
import { WEEKDAYS, type Weekday } from "./domain/workingDays";

const port = z.coerce.number().int().min(1).max(65535);

const points = z.coerce.number().min(0).max(1000);
const priorityName = z.string().trim().min(1).max(30);

const workingDays = z.coerce.number().int().min(1).max(365);

// Such as "SATURDAY,SUNDAY", or empty.
const weekdayList = z
  .string()
  .transform((text) =>
    text
      .split(",")
      .map((day) => day.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum(WEEKDAYS)).max(6));

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: port,
    DB_HOST: z.string().min(1),
    DB_PORT: port,
    DB_SERVICE: z.string().min(1),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    ACCESS_TOKEN_MINUTES: z.coerce.number().int().positive().default(15),
    REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(30),
    MAX_PHOTO_MB: z.coerce.number().positive().max(20).default(5),
    REPORTS_PER_HOUR: z.coerce.number().int().positive().default(10),
    DUPLICATE_RADIUS_M: z.coerce.number().positive().max(1000).default(50),
    DUPLICATE_TEXT_FROM: z.coerce.number().min(0).max(1).default(0.6),
    DUPLICATE_PHOTO_BITS: z.coerce.number().int().min(0).max(64).default(10),
    DUPLICATE_MIN_TEXT: z.coerce.number().int().min(1).max(1000).default(15),
    RECURRENCE_RADIUS_M: z.coerce.number().positive().max(1000).default(50),
    RECURRENCE_WINDOW_DAYS: z.coerce.number().int().min(1).default(90),
    AI_URL: z
      .union([z.literal(""), z.url({ protocol: /^https?$/ })])
      .default(""),
    AI_KEY: z.string().default(""),
    // A check asks three times, and a worker has five minutes for a job.
    AI_TIMEOUT_SECONDS: z.coerce.number().min(1).max(60).default(30),
    AI_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(20),
    BOUNDARY_MARGIN_M: z.coerce.number().min(0).default(500),
    JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(5),
    LOCATION_MISMATCH_M: z.coerce.number().positive().default(100),
    LOCATION_ACCURACY_FACTOR: z.coerce.number().min(0).default(1.5),
    GOOD_ACCURACY_M: z.coerce.number().min(0).default(50),
    CLOCK_LIMIT_MINUTES: z.coerce.number().int().min(1).default(10),
    PHOTO_AGE_LIMIT_HOURS: z.coerce.number().int().min(1).default(72),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    SLA_WORKING_DAYS_HIGH: workingDays.default(2),
    SLA_WORKING_DAYS_NORMAL: workingDays.default(7),
    SLA_WORKING_DAYS_LOW: workingDays.default(15),
    PROGRESS_CHECK_HOUR: z.coerce.number().int().min(0).max(23).default(20),
    MAX_REPAIR_PHOTOS: z.coerce.number().int().min(1).max(10).default(5),
    MAX_SITE_PHOTOS: z.coerce.number().int().min(1).max(10).default(5),
    ASSIGNER_MAY_VERIFY: z.enum(["true", "false"]).default("true"),
    ADMIN_MAY_CHANGE_JOBS: z.enum(["true", "false"]).default("false"),
    DEADLINE_CHECK_MINUTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(1440)
      .default(15),
    VISIT_LIMIT_DAYS: workingDays.default(2),
    DECISION_LIMIT_DAYS: workingDays.default(2),
    DISPUTE_LIMIT_DAYS: workingDays.default(2),
    REINSPECTION_LIMIT_DAYS: workingDays.default(2),
    REMINDER_REPEAT_DAYS: workingDays.default(1),
    FIXED_RECENTLY_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    SITE_CHECK_LIMIT_DAYS: workingDays.default(2),
    DETAIL_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(14),
    VOICE_ENABLED: z.enum(["true", "false"]).default("false"),
    VOICE_MAX_SECONDS: z.coerce.number().int().min(5).max(60).default(60),
    VOICE_WAIT_SECONDS: z.coerce.number().min(1).max(60).default(10),
    VOICE_TEXTS_PER_HOUR: z.coerce.number().int().min(1).default(30),
    TRACK_RECORD_MONTHS: z.coerce.number().int().min(1).max(120).default(12),
    TRACK_RECORD_MIN_CASES: z.coerce.number().int().min(1).default(5),
    ROUTE_LOCATION_AGE_MINUTES: z.coerce.number().min(1).max(1440).default(10),
    ROUTE_LOCATION_ERROR_M: z.coerce.number().min(1).max(10_000).default(500),
    FEEDBACK_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(14),
    WEEKLY_DAYS_OFF: weekdayList.prefault("SUNDAY"),
    PRIORITY_NAME_HIGH: priorityName.default("High"),
    PRIORITY_NAME_NORMAL: priorityName.default("Normal"),
    PRIORITY_NAME_LOW: priorityName.default("Low"),
    PRIORITY_HIGH_FROM: points.default(50),
    PRIORITY_NORMAL_FROM: points.default(20),
    PRIORITY_POINTS_AI_RISK: points.default(50),
    PRIORITY_POINTS_SUPPORTERS: points.default(25),
    PRIORITY_POINTS_TIME_SPREAD: points.default(15),
    PRIORITY_POINTS_SENSITIVE: points.default(30),
    PRIORITY_POINTS_RECURRING: points.default(20),
    PRIORITY_FULL_SUPPORTERS: z.coerce.number().int().positive().default(20),
    PRIORITY_FULL_SPREAD_DAYS: z.coerce.number().positive().default(7),
    NEW_ACCOUNT_DAYS: z.coerce.number().min(0).default(7),
    NEW_ACCOUNT_LIMIT: z.coerce.number().int().min(0).default(5),
    SENSITIVE_RADIUS_M: z.coerce.number().min(0).max(1000).default(150),
    SENSITIVE_MIN_PRIORITY: z.enum(["", ...PRIORITIES]).default(""),
  })
  .refine((env) => !env.AI_URL || env.AI_KEY.length >= 32, {
    path: ["AI_KEY"],
    message: "Must have at least 32 characters when AI_URL is set",
  })
  .refine((env) => env.PRIORITY_NORMAL_FROM < env.PRIORITY_HIGH_FROM, {
    path: ["PRIORITY_NORMAL_FROM"],
    message: "Must be lower than PRIORITY_HIGH_FROM",
  })
  .refine(
    (env) =>
      env.PRIORITY_POINTS_SUPPORTERS + env.PRIORITY_POINTS_TIME_SPREAD <
      env.PRIORITY_HIGH_FROM,
    {
      path: ["PRIORITY_POINTS_SUPPORTERS"],
      message:
        "With PRIORITY_POINTS_TIME_SPREAD it must stay below PRIORITY_HIGH_FROM, because support alone may not suggest the highest priority",
    },
  );

export interface DbConfig {
  user: string;
  password: string;
  connectString: string;
}

export interface AuthConfig {
  jwtSecret: string;
  accessTokenMinutes: number;
  refreshTokenDays: number;
}

export interface VoiceConfig {
  isOn: boolean;
  maxSeconds: number;
  // How long the citizen waits for the text of a recording.
  waitMs: number;
  textsPerHour: number;
}

export interface ReportConfig {
  voice: VoiceConfig;
  maxPhotoBytes: number;
  reportsPerHour: number;
  duplicateRadiusM: number;
  boundaryMarginM: number;
  jobMaxAttempts: number;
  aiJobAttempts: number;
  duplicates: DuplicateConfig;
  recurrence: RecurrenceConfig;
  phoneTime: PhoneTimeConfig;
  // How long a citizen can answer a question, or add details to a rejection.
  detailWindowDays: number;
}

export interface AiConfig {
  url: string;
  key: string;
  timeoutMs: number;
}

export interface DeadlineConfig {
  workingDays: Record<Priority, number>;
  weeklyDaysOff: Weekday[];
}

export interface ContractorConfig {
  // The hour in India when the worker looks for missed progress photos.
  progressCheckHour: number;
  maxRepairPhotos: number;
}

export interface VerificationConfig {
  maxSitePhotos: number;
  // Whether the Officer who assigned a job may also check its repair.
  assignerMayVerify: boolean;
  feedbackWindowDays: number;
}

// When the location of an Officer's phone is good enough to order visits by
// distance. The phone works this out and sends no location.
export interface RouteConfig {
  maxAgeMinutes: number;
  maxErrorM: number;
}

export interface FeedConfig {
  // How long a repaired issue stays in "Fixed recently".
  fixedRecentlyDays: number;
}

export interface SupervisionConfig {
  // Whether an Admin may move the deadline of an overdue job or reassign it.
  adminMayChangeJobs: boolean;
}

export interface AlertConfig {
  // How often the worker looks for late work and ended feedback.
  checkMinutes: number;
  // In working days, without counting the day a wait began.
  visitLimitDays: number;
  decisionLimitDays: number;
  disputeLimitDays: number;
  reinspectionLimitDays: number;
  siteCheckLimitDays: number;
  reminderRepeatDays: number;
}

export interface Config {
  isProduction: boolean;
  port: number;
  trustProxyHops: number;
  auth: AuthConfig;
  reports: ReportConfig;
  locationCheck: LocationCheckConfig;
  priority: PriorityConfig;
  deadlines: DeadlineConfig;
  contractor: ContractorConfig;
  verification: VerificationConfig;
  feed: FeedConfig;
  route: RouteConfig;
  trackRecord: TrackRecordConfig;
  supervision: SupervisionConfig;
  alerts: AlertConfig;
  // Null while there is no AI service. Its checks then wait.
  ai: AiConfig | null;
  db: DbConfig;
}

// Variables already set in the environment win over the ones in .env.
export function readEnv(): NodeJS.ProcessEnv {
  const fromFile = existsSync(".env")
    ? parseEnv(readFileSync(".env", "utf8"))
    : {};
  return { ...fromFile, ...process.env };
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(
      `Invalid environment variables:\n${problems.join("\n")}\nSee .env.example.`,
    );
  }

  const values = result.data;
  return {
    isProduction: values.NODE_ENV === "production",
    port: values.PORT,
    trustProxyHops: values.TRUST_PROXY_HOPS,
    auth: {
      jwtSecret: values.JWT_SECRET,
      accessTokenMinutes: values.ACCESS_TOKEN_MINUTES,
      refreshTokenDays: values.REFRESH_TOKEN_DAYS,
    },
    reports: {
      maxPhotoBytes: values.MAX_PHOTO_MB * 1024 * 1024,
      reportsPerHour: values.REPORTS_PER_HOUR,
      duplicateRadiusM: values.DUPLICATE_RADIUS_M,
      boundaryMarginM: values.BOUNDARY_MARGIN_M,
      jobMaxAttempts: values.JOB_MAX_ATTEMPTS,
      aiJobAttempts: values.AI_JOB_ATTEMPTS,
      voice: {
        isOn: values.VOICE_ENABLED === "true",
        maxSeconds: values.VOICE_MAX_SECONDS,
        waitMs: values.VOICE_WAIT_SECONDS * 1000,
        textsPerHour: values.VOICE_TEXTS_PER_HOUR,
      },
      duplicates: {
        textFrom: values.DUPLICATE_TEXT_FROM,
        photoBits: values.DUPLICATE_PHOTO_BITS,
        minTextLength: values.DUPLICATE_MIN_TEXT,
      },
      recurrence: {
        radiusM: values.RECURRENCE_RADIUS_M,
        windowDays: values.RECURRENCE_WINDOW_DAYS,
      },
      phoneTime: {
        clockLimitMinutes: values.CLOCK_LIMIT_MINUTES,
        ageLimitHours: values.PHOTO_AGE_LIMIT_HOURS,
      },
      detailWindowDays: values.DETAIL_WINDOW_DAYS,
    },
    locationCheck: {
      mismatchM: values.LOCATION_MISMATCH_M,
      accuracyFactor: values.LOCATION_ACCURACY_FACTOR,
      goodAccuracyM: values.GOOD_ACCURACY_M,
    },
    priority: {
      names: {
        HIGH: values.PRIORITY_NAME_HIGH,
        NORMAL: values.PRIORITY_NAME_NORMAL,
        LOW: values.PRIORITY_NAME_LOW,
      },
      highFrom: values.PRIORITY_HIGH_FROM,
      normalFrom: values.PRIORITY_NORMAL_FROM,
      maxPoints: {
        aiRisk: values.PRIORITY_POINTS_AI_RISK,
        supporters: values.PRIORITY_POINTS_SUPPORTERS,
        timeSpread: values.PRIORITY_POINTS_TIME_SPREAD,
        sensitivePlace: values.PRIORITY_POINTS_SENSITIVE,
        recurring: values.PRIORITY_POINTS_RECURRING,
      },
      fullSupporters: values.PRIORITY_FULL_SUPPORTERS,
      fullSpreadDays: values.PRIORITY_FULL_SPREAD_DAYS,
      newAccountDays: values.NEW_ACCOUNT_DAYS,
      newAccountLimit: values.NEW_ACCOUNT_LIMIT,
      sensitiveRadiusM: values.SENSITIVE_RADIUS_M,
      sensitiveMinimum: values.SENSITIVE_MIN_PRIORITY || null,
    },
    deadlines: {
      workingDays: {
        HIGH: values.SLA_WORKING_DAYS_HIGH,
        NORMAL: values.SLA_WORKING_DAYS_NORMAL,
        LOW: values.SLA_WORKING_DAYS_LOW,
      },
      weeklyDaysOff: values.WEEKLY_DAYS_OFF,
    },
    contractor: {
      progressCheckHour: values.PROGRESS_CHECK_HOUR,
      maxRepairPhotos: values.MAX_REPAIR_PHOTOS,
    },
    verification: {
      maxSitePhotos: values.MAX_SITE_PHOTOS,
      assignerMayVerify: values.ASSIGNER_MAY_VERIFY === "true",
      feedbackWindowDays: values.FEEDBACK_WINDOW_DAYS,
    },
    route: {
      maxAgeMinutes: values.ROUTE_LOCATION_AGE_MINUTES,
      maxErrorM: values.ROUTE_LOCATION_ERROR_M,
    },
    trackRecord: {
      months: values.TRACK_RECORD_MONTHS,
      minCases: values.TRACK_RECORD_MIN_CASES,
    },
    feed: { fixedRecentlyDays: values.FIXED_RECENTLY_DAYS },
    supervision: {
      adminMayChangeJobs: values.ADMIN_MAY_CHANGE_JOBS === "true",
    },
    alerts: {
      checkMinutes: values.DEADLINE_CHECK_MINUTES,
      visitLimitDays: values.VISIT_LIMIT_DAYS,
      decisionLimitDays: values.DECISION_LIMIT_DAYS,
      disputeLimitDays: values.DISPUTE_LIMIT_DAYS,
      reinspectionLimitDays: values.REINSPECTION_LIMIT_DAYS,
      siteCheckLimitDays: values.SITE_CHECK_LIMIT_DAYS,
      reminderRepeatDays: values.REMINDER_REPEAT_DAYS,
    },
    ai: values.AI_URL
      ? {
          url: values.AI_URL,
          key: values.AI_KEY,
          timeoutMs: values.AI_TIMEOUT_SECONDS * 1000,
        }
      : null,
    db: {
      user: values.DB_USER,
      password: values.DB_PASSWORD,
      connectString: `${values.DB_HOST}:${values.DB_PORT}/${values.DB_SERVICE}`,
    },
  };
}
