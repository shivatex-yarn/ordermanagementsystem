import { z } from "zod";
import { CANT_PROCEED_REASONS } from "@/lib/feedback-options";

const optionalText = (max = 2000) =>
  z
    .string()
    .max(max)
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined));

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const teamRole = z.enum(["MARKETING", "SALES", "MANAGING_DIRECTOR", "ACCOUNTS", "HEAD"]);

const employeeCode = z.string().trim().max(40);

export const adminCreateUserSchema = z.object({
  name: z.string().min(1).max(255),
  /** Company employee code, e.g. ST-014. Optional but unique. */
  employeeCode: employeeCode.optional().transform((v) => (v ? v : undefined)),
  email: z.string().email(),
  /** Optional — phone is never required. */
  phone: optionalText(30),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: teamRole,
  divisionIds: z.array(z.number().int().positive()).default([]),
  organizationId: z.number().int().positive().nullable().optional(),
});

export const adminUpdateUserSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  employeeCode: employeeCode.nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  email: z.string().email().optional(),
  phone: z.string().max(30).nullable().optional(),
  password: z.string().min(8).optional(),
  role: teamRole.optional(),
  active: z.boolean().optional(),
  divisionIds: z.array(z.number().int().positive()).optional(),
  organizationId: z.number().int().positive().nullable().optional(),
});

export const organizationCreateSchema = z.object({ name: z.string().min(1).max(255).trim() });
export const organizationUpdateSchema = z.object({
  name: z.string().min(1).max(255).trim().optional(),
  active: z.boolean().optional(),
});

export const divisionCreateSchema = z.object({ name: z.string().min(1).max(255).trim() });
export const divisionUpdateSchema = z.object({
  name: z.string().min(1).max(255).trim().optional(),
  active: z.boolean().optional(),
});

export const createOrderSchema = z.object({
  enquiryDate: z.string().min(1, "Enquiry date is required"),
  customerName: z.string().min(1, "Customer name is required").max(500),
  companyName: z.string().trim().min(1, "Company name is required").max(500),
  /** Optional. */
  customerPhone: optionalText(30),
  customerEmail: z.string().email("Invalid email address").max(500).optional().or(z.literal("")),
  customerAddress: optionalText(2000),
  gstNumber: optionalText(50),
  gstCopyUrl: z.string().max(8_000_000).optional(),
  divisionId: z.number().int().positive("Pick a division"),
  productDetails: z.string().min(1, "Describe what the client needs").max(10000),
  isSample: z.boolean().default(false),
  justEnquiry: z.boolean().default(false),
  assignedToId: z.number().int().positive().optional(),
});

/** Edit: every field optional; empty text clears the field. */
export const updateOrderSchema = z
  .object({
    enquiryDate: z.string().min(1),
    customerName: z.string().min(1, "Customer name is required").max(500),
    companyName: z.string().max(500),
    customerPhone: z.string().max(30),
    customerEmail: z.string().email("Invalid email address").max(500).or(z.literal("")),
    customerAddress: z.string().max(2000),
    gstNumber: z.string().max(50),
    gstCopyUrl: z.string().max(8_000_000),
    divisionId: z.number().int().positive(),
    productDetails: z.string().min(1, "Describe what the client needs").max(10000),
    isSample: z.boolean(),
    justEnquiry: z.boolean(),
  })
  .partial();

export const pricingSchema = z.object({
  // Optional here; the route requires a price unless the request is an enquiry only.
  pricePerUnit: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().positive("Enter a price greater than 0").optional()),
  priceUnit: z.string().max(40).optional(),
  quantity: optionalText(100),
  paymentTerms: optionalText(200),
  deliveryTime: optionalText(200),
  pricingNotes: optionalText(5000),
});

/** Remarks on the sample, or on the full order. Just one free-text box. */
export const sampleSchema = z.object({
  sampleRemarks: z.string().trim().min(1, "Write the remarks").max(5000),
});

export const feedbackSchema = z
  .object({
    clientResponse: z.enum(["ACCEPTED", "NEGOTIATING", "DECLINED", "CANT_PROCEED"]),
    clientFeedback: z.string().min(1, "Write what the client said").max(10000),
    cantProceedReason: z.enum(CANT_PROCEED_REASONS).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.clientResponse !== "CANT_PROCEED") return;
    if (!v.cantProceedReason) ctx.addIssue({ code: "custom", path: ["cantProceedReason"], message: "Choose why we can't proceed" });
    if (v.clientFeedback.trim().length < 10) ctx.addIssue({ code: "custom", path: ["clientFeedback"], message: "Explain in a few words why we can't proceed" });
  });

export const cancelOrderSchema = z.object({ reason: z.string().min(3, "Add a short reason").max(2000) });

export const accessRequestSchema = z.object({
  divisionId: z.number().int().positive(),
  reason: z.string().min(3, "Tell the admin why you need access").max(2000),
});
export const accessDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: optionalText(1000),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
