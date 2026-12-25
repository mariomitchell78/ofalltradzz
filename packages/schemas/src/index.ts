import { z } from 'zod';

/** Roles a person can pick for themselves during onboarding. Mirrors public.select_role. */
export const selfSelectableRoles = ['client', 'provider'] as const;
export const appRoles = ['client', 'provider', 'studio_owner', 'studio_staff', 'admin', 'support'] as const;
export type AppRole = (typeof appRoles)[number];

export const email = z.string().trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' }));

/** Password policy: length over complexity (NIST SP 800-63B style). */
export const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use 128 characters or fewer');

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, 'Tell us what to call you').max(80),
  email,
  password,
  acceptTerms: z.literal(true, { message: 'Please accept the terms and privacy policy' }),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({ email, password: z.string().min(1, 'Enter your password') });
export type SignInInput = z.infer<typeof signInSchema>;

export const recoverSchema = z.object({ email });

export const roleSelectionSchema = z.object({ role: z.enum(selfSelectableRoles) });

export const serviceCategories = [
  'hair',
  'locs_braids',
  'barbering',
  'skin',
  'nails',
  'lashes_brows',
  'makeup',
  'color',
] as const;
export const serviceInterestsSchema = z.object({
  interests: z.array(z.enum(serviceCategories)).max(serviceCategories.length),
});

export const settingKey = z.string().regex(/^[a-z][a-z0-9_.]{1,63}$/);
export const featureFlagUpdateSchema = z.object({
  key: settingKey,
  enabled: z.boolean(),
  rolloutPercent: z.number().int().min(0).max(100),
});

export * from './record.js';
export * from './csv.js';
export * from './booking.js';
export * from './provider-tools.js';
export * from './growth.js';
export * from './timezone.js';
