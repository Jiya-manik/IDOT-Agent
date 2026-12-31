import { z } from 'zod';

export const PII_CATEGORIES = [
  'email',
  'phone',
  'credit_card',
  'ssn',
  'api_key',
  'ip_address',
  'iban',
  'dob',
  'address',
  'credential',
  'national_id',
] as const;

export const piiCategorySchema = z.enum(PII_CATEGORIES);
export const redactionStyleSchema = z.enum(['blackout', 'blur', 'pixelate']);

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter')
    .regex(/[0-9]/, 'Password must include at least one number'),
  organization: z.string().trim().max(100).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  organization: z.string().trim().max(100).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Must include at least one uppercase letter')
    .regex(/[a-z]/, 'Must include at least one lowercase letter')
    .regex(/[0-9]/, 'Must include at least one number'),
});

export const enabledCategoriesSchema = z.object({
  email: z.boolean(),
  phone: z.boolean(),
  credit_card: z.boolean(),
  ssn: z.boolean(),
  api_key: z.boolean(),
  ip_address: z.boolean(),
  iban: z.boolean(),
  dob: z.boolean(),
  address: z.boolean(),
  credential: z.boolean(),
  national_id: z.boolean(),
});

export const updatePrivacySettingsSchema = z.object({
  enabledCategories: enabledCategoriesSchema.partial().optional(),
  redactionStyle: redactionStyleSchema.optional(),
  redactionPaddingPx: z.number().int().min(0).max(24).optional(),
  requireApprovalBeforeAi: z.boolean().optional(),
  requireApprovalBeforeConsequentialAction: z.boolean().optional(),
  blockSensitiveDomains: z.boolean().optional(),
  blockedDomains: z.array(z.string().trim().min(1).max(255)).max(100).optional(),
  allowLocalOcrOnly: z.boolean().optional(),
  storeRedactedScreenshots: z.boolean().optional(),
  retentionDays: z.number().int().min(1).max(365).optional(),
});

export const boundingBoxSchema = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().min(0),
  height: z.number().min(0),
});

export const redactionSummarySchema = z.object({
  totalDetected: z.number().int().min(0),
  totalRedacted: z.number().int().min(0),
  totalSkipped: z.number().int().min(0),
  categories: z.record(z.string(), z.number().int().min(0)),
  residualPiiCount: z.number().int().min(0),
  isSafeForTransmission: z.boolean(),
  imageHashSha256: z.string().max(128).optional(),
  style: redactionStyleSchema,
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  goal: z.string().trim().min(3, 'Please describe what you want the agent to accomplish').max(1500),
  targetUrl: z.string().trim().max(2048).optional(),
  pageTitle: z.string().trim().max(300).optional(),
  redactedText: z.string().max(50000).default(''),
  redactedImageDataUrl: z
    .string()
    .max(7_000_000)
    .refine(
      (val) => !val || val.startsWith('data:image/png;base64,') || val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/webp;base64,'),
      'Redacted screenshot must be a valid base64 PNG/JPEG/WEBP data URL',
    )
    .optional(),
  redactionSummary: redactionSummarySchema,
  captchaDetected: z.boolean().default(false),
  domContext: z
    .object({
      interactiveElements: z
        .array(
          z.object({
            tag: z.string().max(32),
            role: z.string().max(64).optional(),
            label: z.string().max(160).optional(),
            selector: z.string().max(300),
            type: z.string().max(40).optional(),
            sensitive: z.boolean().default(false),
          }),
        )
        .max(120)
        .default([]),
      hasPasswordField: z.boolean().default(false),
      hasPaymentForm: z.boolean().default(false),
      hasOtpField: z.boolean().default(false),
    })
    .optional(),
});

export const analyzeAgentSchema = z.object({
  taskId: z.string().trim().min(1),
  aiTransmissionApproved: z.literal(true, {
    errorMap: () => ({
      message: 'Explicit user approval is required before transmitting redacted data to Gemini Vision.',
    }),
  }),
  redactedText: z.string().max(50000).default(''),
  redactedImageDataUrl: z
    .string()
    .max(7_000_000)
    .refine(
      (val) => !val || val.startsWith('data:image/png;base64,') || val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/webp;base64,'),
      'Image must be a valid base64 data URL',
    )
    .optional(),
  redactionSummary: redactionSummarySchema,
  domContext: createTaskSchema.shape.domContext,
});

export const verifyStepSchema = z.object({
  stepNumber: z.number().int().min(1),
  status: z.enum(['completed', 'failed', 'skipped', 'blocked']),
  verificationNotes: z.string().max(1000).optional(),
  error: z.string().max(1000).optional(),
  durationMs: z.number().min(0).optional(),
  postActionRedactedText: z.string().max(50000).optional(),
});

export const approveStepSchema = z.object({
  stepNumber: z.number().int().min(1),
  approved: z.boolean(),
});

export const extensionHeartbeatSchema = z.object({
  extensionId: z.string().trim().max(128).optional(),
  version: z.string().trim().max(32).default('1.0.0'),
  activeTabUrl: z.string().trim().max(2048).optional(),
  activeTabTitle: z.string().trim().max(300).optional(),
  capturePermissionGranted: z.boolean().default(false),
});

export const DEFAULT_ENABLED_CATEGORIES = {
  email: true,
  phone: true,
  credit_card: true,
  ssn: true,
  api_key: true,
  ip_address: true,
  iban: true,
  dob: true,
  address: true,
  credential: true,
  national_id: true,
};

export const DEFAULT_BLOCKED_DOMAINS = [
  'chase.com',
  'bankofamerica.com',
  'wellsfargo.com',
  'paypal.com',
  'stripe.com',
  'checkout.stripe.com',
  'accounts.google.com',
  'login.microsoftonline.com',
];

export const DEFAULT_PRIVACY_SETTINGS = {
  enabledCategories: { ...DEFAULT_ENABLED_CATEGORIES },
  redactionStyle: 'blackout' as const,
  redactionPaddingPx: 4,
  requireApprovalBeforeAi: true,
  requireApprovalBeforeConsequentialAction: true,
  blockSensitiveDomains: true,
  blockedDomains: [...DEFAULT_BLOCKED_DOMAINS],
  allowLocalOcrOnly: false,
  storeRedactedScreenshots: false,
  retentionDays: 30,
};
