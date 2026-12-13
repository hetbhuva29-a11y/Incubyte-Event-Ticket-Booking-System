import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  full_name: z.string().min(2, "Full name must be at least 2 characters.").max(150),
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

export type RegisterFormValues = z.infer<typeof registerSchema>;

export const eventFormSchema = z.object({
  event_code: z.string().min(2, "Event code is required.").max(64),
  name: z.string().min(2, "Event name is required.").max(200),
  description: z.string().max(2000).optional(),
  venue: z.string().min(2, "Venue is required.").max(150),
  category: z.string().min(2, "Category is required.").max(100),
  starts_at: z.string().min(1, "Start date and time is required."),
  ticket_price: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter a valid non-negative price (e.g. 49.50)."),
  capacity: z.coerce.number().int().min(1, "Capacity must be at least 1.").max(1_000_000),
  status: z.enum(["draft", "published"]).default("published"),
});

export type EventFormValues = z.infer<typeof eventFormSchema>;

export const bookTicketsSchema = z.object({
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Select at least 1 ticket.")
    .max(100, "Maximum 100 tickets per booking."),
});

export type BookTicketsFormValues = z.infer<typeof bookTicketsSchema>;
