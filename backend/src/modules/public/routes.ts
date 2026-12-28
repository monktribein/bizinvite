import { Router } from "express";
import { model, Schema } from "mongoose";
import { z } from "zod";
import { Errors } from "../../common/errors/app-error";
import { baseSchemaOptions } from "../../common/utils/model";
import { sendSuccess } from "../../common/utils/response";
import { slugify } from "../../common/utils/text";
import { objectIdSchema } from "../../common/validators/common";
import { normalizeMobile } from "../../common/utils/mobile";
import { authRateLimit, signupOtpRateLimit } from "../../middleware/rate-limit";
import { hashPassword, passwordSchema } from "../auth/password";
import { login } from "../auth/service";
import { sendSignupOtp, verifySignupOtp } from "../auth/signup-otp";
import { Plan, Subscription } from "../billing/model";
import { ensureDemoPlan, listPlans } from "../billing/service";
import * as packageService from "../billing/package.service";
import { parseId } from "../../common/validators/common";
import { Organization, toOrganizationDto } from "../organizations/model";
import { Membership, User } from "../users/model";

const mobileSchema = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const result = normalizeMobile(value);
    if (result.valid) return result.e164;
    ctx.addIssue({ code: "custom", message: result.error });
    return z.NEVER;
  });

const signupSchema = z.object({
  mobile: mobileSchema,
  otp: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
  organizationName: z.string().trim().min(2, "Organization name is required").max(200),
  ownerName: z.string().trim().min(2, "Your name is required").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  password: passwordSchema,
  planId: objectIdSchema.optional(),
  packageId: objectIdSchema.optional(),
  /** Spam honeypot: must remain empty. */
  website: z.string().max(0, "Spam detected").optional(),
});

export const publicRouter = Router();

const contactLeadSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 32 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    eventType: { type: String, required: true, trim: true, maxlength: 60 },
    guestCount: { type: String, trim: true, maxlength: 40 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    consent: { type: Boolean, required: true },
  },
  { ...baseSchemaOptions(), collection: "contactLeads" }
);
const ContactLead = model("ContactLead", contactLeadSchema);

const contactBodySchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  phone: z.string().trim().min(7, "Phone number is required").max(32),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  eventType: z.string().trim().min(1, "Select an event type").max(60),
  guestCount: z.string().trim().max(40).optional(),
  message: z.string().trim().min(5, "Please share a short message").max(2000),
  consent: z.literal(true, { errorMap: () => ({ message: "Please accept the consent checkbox" }) }),
  /** Spam honeypot: must remain empty. */
  website: z.string().max(0, "Spam detected").optional(),
});

publicRouter.post("/contact", authRateLimit, async (req, res) => {
  const body = contactBodySchema.parse(req.body);
  if (body.website) {
    throw Errors.validation("Invalid submission", { website: ["Spam detected"] });
  }
  const lead = await ContactLead.create({
    name: body.name,
    phone: body.phone,
    email: body.email,
    eventType: body.eventType,
    guestCount: body.guestCount,
    message: body.message,
    consent: body.consent,
  });
  sendSuccess(req, res, { id: lead.id }, { status: 201, message: "Thank you! Our team will reach out shortly." });
});

publicRouter.get("/plans", async (_req, res) => {
  await ensureDemoPlan();
  const plans = await listPlans(false);
  sendSuccess(_req, res, plans);
});

publicRouter.get("/packages/categories", async (req, res) => {
  sendSuccess(req, res, await packageService.listPublicCategories());
});

publicRouter.get("/packages/compare", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  sendSuccess(req, res, await packageService.comparePublicPackages(category));
});

publicRouter.get("/packages", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  sendSuccess(req, res, await packageService.listPublicPackages(category));
});

publicRouter.get("/packages/:id", async (req, res) => {
  const id = parseId(req.params.id, "Package");
  sendSuccess(req, res, await packageService.getPublicPackageById(id));
});

publicRouter.post("/signup/send-otp", signupOtpRateLimit, async (req, res) => {
  const { mobile } = z.object({ mobile: mobileSchema }).parse(req.body);
  sendSuccess(req, res, await sendSignupOtp(mobile), { message: "Verification code sent" });
});

publicRouter.post("/signup", authRateLimit, async (req, res) => {
  const body = signupSchema.parse(req.body);
  if (body.website) {
    throw Errors.validation("Invalid submission", { website: ["Spam detected"] });
  }

  const existingUser = await User.findOne({ email: body.email });
  if (existingUser) {
    throw Errors.conflict("An account with this email already exists");
  }

  if (body.packageId && body.planId) {
    throw Errors.validation("Choose a single package or plan");
  }
  const selected = body.packageId ? await packageService.getPublicPackageById(body.packageId) : undefined;
  const plan = body.planId
    ? await Plan.findOne({ _id: body.planId, isActive: true })
    : await ensureDemoPlan();
  if (!plan) throw Errors.notFound("Plan");

  // Verified last, so a problem with the other fields does not use up the code.
  await verifySignupOtp(body.mobile, body.otp);
  // Checked after verification so only the number's owner learns that it is registered.
  if (await User.exists({ mobile: body.mobile })) {
    throw Errors.conflict("An account with this mobile number already exists");
  }

  const baseSlug = slugify(body.organizationName) || "org";
  let slug = baseSlug;
  let suffix = 1;
  while (await Organization.exists({ slug })) {
    suffix += 1;
    slug = `${baseSlug}-${suffix}`;
  }

  const org = await Organization.create({
    name: body.organizationName,
    slug,
    plan: "starter",
    status: "active",
  });

  const user = await User.create({
    email: body.email,
    name: body.ownerName,
    mobile: body.mobile,
    mobileVerifiedAt: new Date(),
    passwordHash: await hashPassword(body.password),
    status: "active",
    defaultOrganizationId: org._id,
  });

  await Membership.create({
    organizationId: org._id,
    userId: user._id,
    role: "ORGANIZATION_OWNER",
    status: "active",
  });

  const now = new Date();
  const periodEnd = new Date(now);
  periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);

  const subscription = await Subscription.create({
    organizationId: org._id,
    planId: plan._id,
    selectedPackageId: selected?.id,
    selectedPackageVersionId: selected?.version.id,
    plan: "starter",
    status: "pending_payment",
    currentPeriodStart: now,
    currentPeriodEnd: periodEnd,
  });

  const session = await login(
    { email: body.email, password: body.password },
    {
      ip: req.ip,
      userAgent: req.header("user-agent"),
      requestId: req.requestId,
    }
  );

  sendSuccess(
    req,
    res,
    {
      user: session.user,
      organization: toOrganizationDto(org),
      subscription: subscription.toJSON(),
      tokens: session.tokens,
    },
    { status: 201, message: "Organization created (pending plan activation)" }
  );
});
