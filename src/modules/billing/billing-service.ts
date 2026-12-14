import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

export interface PlanCatalogItem {
  code: 'free-starter' | 'student-monthly' | 'parent-yearly' | 'school-annual';
  name: string;
  audience: 'free' | 'student' | 'parent' | 'school';
  billingInterval: 'free' | 'monthly' | 'yearly';
  priceInr: number;
  aiMonthlyQuota: number;
}

export interface PaymentOrderRecord {
  id: string;
  payerUserId: string;
  planCode: PlanCatalogItem['code'];
  method: 'upi' | 'card';
  amountPaise: number;
  currency: 'INR';
  status: 'created' | 'paid' | 'failed' | 'refunded';
  createdAt: string;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  planCode: PlanCatalogItem['code'];
  status: 'active' | 'cancelled' | 'expired';
  activatedAt: string;
  renewedAt?: string;
  cancelledAt?: string;
}

export interface InvoiceRecord {
  invoiceNumber: string;
  userId: string;
  orderId: string;
  amountPaise: number;
  issuedAt: string;
}

export const PLAN_CATALOG: PlanCatalogItem[] = [
  {
    code: 'free-starter',
    name: 'Free Starter Plan',
    audience: 'free',
    billingInterval: 'free',
    priceInr: 0,
    aiMonthlyQuota: 30,
  },
  {
    code: 'student-monthly',
    name: 'Student Plus Monthly',
    audience: 'student',
    billingInterval: 'monthly',
    priceInr: 299,
    aiMonthlyQuota: 500,
  },
  {
    code: 'parent-yearly',
    name: 'Family Annual Plan',
    audience: 'parent',
    billingInterval: 'yearly',
    priceInr: 2999,
    aiMonthlyQuota: 1500,
  },
  {
    code: 'school-annual',
    name: 'School Campus Annual',
    audience: 'school',
    billingInterval: 'yearly',
    priceInr: 24999,
    aiMonthlyQuota: 20000,
  },
];

const paymentOrders = new Map<string, PaymentOrderRecord>();
const processedGatewayEvents = new Set<string>();
const userSubscriptions = new Map<string, SubscriptionRecord>();
const userInvoices: InvoiceRecord[] = [];

function getWebhookSecret(): string {
  const configured = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new ServiceUnavailableError('PAYMENT_WEBHOOK_SECRET is not configured.');
  }
  return 'chutti-dev-payment-webhook-secret';
}

export function computePaymentWebhookSignature(rawBody: string): string {
  return createHmac('sha256', getWebhookSecret()).update(rawBody).digest('hex');
}

export async function createPaymentOrder(
  session: SessionPayload,
  input: { planCode: PlanCatalogItem['code']; method: 'upi' | 'card' },
  requestId: string,
): Promise<PaymentOrderRecord> {
  const plan = PLAN_CATALOG.find((p) => p.code === input.planCode);
  if (!plan) throw new BadRequestError('Unknown plan code.');

  const orderId = `ord_${randomUUID().slice(0, 12)}`;
  const amountPaise = plan.priceInr * 100;
  const nowIso = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const insertRes = await supabaseRestFetch('payment_orders', {
      method: 'POST',
      useServiceRole: true,
      body: {
        payer_user_id: session.userId,
        gateway: input.method === 'upi' ? 'upi_gateway' : 'card_gateway',
        gateway_order_id: orderId,
        amount_paise: amountPaise,
        currency: 'INR',
        status: 'created',
      },
    });
    if (insertRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to create payment order.');
    }
  } else {
    assertLocalDevDatabaseFallback('Billing');
  }

  const order: PaymentOrderRecord = {
    id: orderId,
    payerUserId: session.userId,
    planCode: plan.code,
    method: input.method,
    amountPaise,
    currency: 'INR',
    status: 'created',
    createdAt: nowIso,
  };

  if (!isSupabaseAdminConfigured()) {
    paymentOrders.set(order.id, order);
  }

  logServerEvent('info', 'billing.order_created', {
    requestId,
    orderId: order.id,
    userId: session.userId,
    planCode: plan.code,
  });

  return order;
}

export async function processSignedPaymentWebhook(
  params: {
    rawBody: string;
    signatureHeader: string | null;
  },
  requestId: string,
): Promise<{ processed: boolean; duplicate: boolean; orderStatus?: string }> {
  if (!params.signatureHeader) {
    throw new UnauthorizedError('Missing payment webhook signature.');
  }

  const expected = computePaymentWebhookSignature(params.rawBody);
  const providedBuf = Buffer.from(params.signatureHeader.trim());
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    throw new UnauthorizedError('Invalid payment webhook signature.');
  }

  let payload: {
    eventId?: string;
    eventType?: 'payment.paid' | 'payment.failed' | 'payment.refunded';
    orderId?: string;
    planCode?: PlanCatalogItem['code'];
  };
  try {
    payload = JSON.parse(params.rawBody) as typeof payload;
  } catch {
    throw new BadRequestError('Webhook body must be valid JSON.');
  }

  if (!payload.eventId || !payload.orderId || !payload.eventType) {
    throw new BadRequestError('Webhook payload requires eventId, eventType, and orderId.');
  }

  if (isSupabaseAdminConfigured()) {
    const existingEvent = await supabaseRestFetch<Array<{ id: string }>>(
      `payment_events?select=id&gateway_event_id=eq.${encodeURIComponent(payload.eventId)}`,
      { method: 'GET', useServiceRole: true },
    );
    if (Array.isArray(existingEvent.data) && existingEvent.data.length > 0) {
      return { processed: true, duplicate: true };
    }

    const orderRes = await supabaseRestFetch<
      Array<{ id: string; payer_user_id: string; amount_paise: number; status: string }>
    >(
      `payment_orders?select=id,payer_user_id,amount_paise,status&gateway_order_id=eq.${encodeURIComponent(payload.orderId)}`,
      { method: 'GET', useServiceRole: true },
    );
    const dbOrder = orderRes.data?.[0];
    if (!dbOrder) {
      throw new NotFoundError('Referenced payment order not found.');
    }

    const eventInsertRes = await supabaseRestFetch('payment_events', {
      method: 'POST',
      useServiceRole: true,
      body: {
        gateway: 'signed_webhook',
        gateway_event_id: payload.eventId,
        event_type: payload.eventType,
        payload,
      },
    });
    if (eventInsertRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to record payment webhook event.');
    }

    const nextStatus =
      payload.eventType === 'payment.paid'
        ? 'paid'
        : payload.eventType === 'payment.failed'
          ? 'failed'
          : 'refunded';

    const orderPatchRes = await supabaseRestFetch(
      `payment_orders?id=eq.${encodeURIComponent(dbOrder.id)}`,
      {
        method: 'PATCH',
        useServiceRole: true,
        body: { status: nextStatus },
      },
    );
    if (orderPatchRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to update payment order status.');
    }

    if (payload.eventType === 'payment.paid') {
      const requestedPlan = payload.planCode
        ? PLAN_CATALOG.find((p) => p.code === payload.planCode)
        : PLAN_CATALOG.find((p) => p.priceInr * 100 === dbOrder.amount_paise);
      if (payload.planCode && (!requestedPlan || requestedPlan.priceInr * 100 !== dbOrder.amount_paise)) {
        throw new BadRequestError('Webhook plan does not match payment order amount.');
      }
      const planCode = requestedPlan?.code ?? inferPlanCodeFromAmount(dbOrder.amount_paise);
      const planRes = await supabaseRestFetch<Array<{ id: string }>>(
        `plans?select=id&code=eq.${encodeURIComponent(planCode)}`,
        { method: 'GET', useServiceRole: true },
      );
      const planId = planRes.data?.[0]?.id;
      if (planId) {
        await supabaseRestFetch(
          `subscriptions?subscriber_user_id=eq.${encodeURIComponent(dbOrder.payer_user_id)}&status=eq.active`,
          {
            method: 'PATCH',
            useServiceRole: true,
            body: { status: 'expired' },
          },
        ).catch(() => undefined);
        const subInsertRes = await supabaseRestFetch('subscriptions', {
          method: 'POST',
          useServiceRole: true,
          body: {
            subscriber_user_id: dbOrder.payer_user_id,
            plan_id: planId,
            status: 'active',
          },
        });
        if (subInsertRes.status >= 400) {
          throw new ServiceUnavailableError('Unable to activate subscription.');
        }
      }
      const invInsertRes = await supabaseRestFetch('invoices', {
        method: 'POST',
        useServiceRole: true,
        body: {
          payment_order_id: dbOrder.id,
          user_id: dbOrder.payer_user_id,
          invoice_number: `INV-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`,
          amount_paise: dbOrder.amount_paise,
        },
      });
      if (invInsertRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to record invoice.');
      }
    } else if (payload.eventType === 'payment.refunded') {
      const cancelSubRes = await supabaseRestFetch(
        `subscriptions?subscriber_user_id=eq.${encodeURIComponent(dbOrder.payer_user_id)}&status=eq.active`,
        {
          method: 'PATCH',
          useServiceRole: true,
          body: { status: 'cancelled' },
        },
      );
      if (cancelSubRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to cancel refunded subscription.');
      }
    }

    logServerEvent('info', 'billing.webhook_processed', {
      requestId,
      eventId: payload.eventId,
      eventType: payload.eventType,
      orderId: payload.orderId,
      orderStatus: nextStatus,
      provider: 'supabase',
    });

    return { processed: true, duplicate: false, orderStatus: nextStatus };
  }

  assertLocalDevDatabaseFallback('Billing');

  // Idempotent webhook handling: ignore duplicate deliveries safely
  if (processedGatewayEvents.has(payload.eventId)) {
    return { processed: true, duplicate: true };
  }

  const order = paymentOrders.get(payload.orderId);
  if (!order) {
    throw new NotFoundError('Referenced payment order not found.');
  }

  processedGatewayEvents.add(payload.eventId);

  if (payload.eventType === 'payment.paid') {
    order.status = 'paid';
    userSubscriptions.set(order.payerUserId, {
      id: `sub_${randomUUID().slice(0, 10)}`,
      userId: order.payerUserId,
      planCode: order.planCode,
      status: 'active',
      activatedAt: new Date().toISOString(),
    });
    userInvoices.unshift({
      invoiceNumber: `INV-${new Date().getFullYear()}-${String(userInvoices.length + 1).padStart(4, '0')}`,
      userId: order.payerUserId,
      orderId: order.id,
      amountPaise: order.amountPaise,
      issuedAt: new Date().toISOString(),
    });
  } else if (payload.eventType === 'payment.failed') {
    order.status = 'failed';
  } else if (payload.eventType === 'payment.refunded') {
    order.status = 'refunded';
    const sub = userSubscriptions.get(order.payerUserId);
    if (sub) sub.status = 'cancelled';
  }

  logServerEvent('info', 'billing.webhook_processed', {
    requestId,
    eventId: payload.eventId,
    eventType: payload.eventType,
    orderId: order.id,
    orderStatus: order.status,
  });

  return { processed: true, duplicate: false, orderStatus: order.status };
}

function inferPlanCodeFromAmount(amountPaise: number): PlanCatalogItem['code'] {
  const matched = PLAN_CATALOG.find((p) => p.priceInr * 100 === amountPaise);
  return matched?.code ?? 'student-monthly';
}

function normalizePlanCode(code: unknown): PlanCatalogItem['code'] {
  const matched = PLAN_CATALOG.find((p) => p.code === code);
  return matched?.code ?? 'student-monthly';
}

export async function getUserBillingSummary(session: SessionPayload) {
  if (isSupabaseAdminConfigured()) {
    const [subRes, invRes] = await Promise.all([
      supabaseRestFetch<
        Array<{
          id: string;
          status: SubscriptionRecord['status'];
          current_period_start: string;
          plans?: { code?: string } | null;
        }>
      >(
        `subscriptions?select=id,status,current_period_start,plans(code)&subscriber_user_id=eq.${encodeURIComponent(session.userId)}&order=created_at.desc&limit=1`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<
        Array<{
          invoice_number: string;
          payment_order_id: string;
          amount_paise: number;
          issued_at: string;
        }>
      >(
        `invoices?select=invoice_number,payment_order_id,amount_paise,issued_at&user_id=eq.${encodeURIComponent(session.userId)}&order=issued_at.desc`,
        { method: 'GET', useServiceRole: true },
      ),
    ]);

    const sub = subRes.data?.[0];
    return {
      plans: PLAN_CATALOG,
      subscription: sub
        ? {
            id: sub.id,
            userId: session.userId,
            planCode: normalizePlanCode(sub.plans?.code),
            status: sub.status,
            activatedAt: sub.current_period_start,
          }
        : {
            id: 'sub-free-default',
            userId: session.userId,
            planCode: 'free-starter' as const,
            status: 'active' as const,
            activatedAt: new Date().toISOString(),
          },
      invoices: (invRes.data ?? []).map((inv) => ({
        invoiceNumber: inv.invoice_number,
        userId: session.userId,
        orderId: inv.payment_order_id,
        amountPaise: inv.amount_paise,
        issuedAt: inv.issued_at,
      })),
    };
  }

  assertLocalDevDatabaseFallback('Billing');

  const activeSub = userSubscriptions.get(session.userId) ?? {
    id: 'sub-free-default',
    userId: session.userId,
    planCode: 'free-starter' as const,
    status: 'active' as const,
    activatedAt: new Date().toISOString(),
  };

  return {
    plans: PLAN_CATALOG,
    subscription: activeSub,
    invoices: userInvoices.filter((inv) => inv.userId === session.userId),
  };
}

export async function manageUserSubscription(
  session: SessionPayload,
  input: {
    action: 'renew' | 'cancel' | 'refund';
    orderId?: string;
    reason?: string;
  },
  requestId: string,
): Promise<{ subscription: SubscriptionRecord; refundedOrderId?: string }> {
  if (isSupabaseAdminConfigured()) {
    const nextStatus = input.action === 'renew' ? 'active' : 'cancelled';
    let refundedOrderId: string | undefined;
    let targetSubscriberId = session.userId;

    if (input.action === 'renew') {
      const [subRes, paidOrderRes] = await Promise.all([
        supabaseRestFetch<Array<{ id: string; status: string }>>(
          `subscriptions?select=id,status&subscriber_user_id=eq.${encodeURIComponent(session.userId)}&order=created_at.desc&limit=1`,
          { method: 'GET', useServiceRole: true },
        ),
        supabaseRestFetch<Array<{ id: string; status: string }>>(
          `payment_orders?select=id,status&payer_user_id=eq.${encodeURIComponent(session.userId)}&status=eq.paid&order=created_at.desc&limit=1`,
          { method: 'GET', useServiceRole: true },
        ),
      ]);
      const currentSub = subRes.data?.[0];
      if (!currentSub || currentSub.status === 'cancelled' || (paidOrderRes.data?.length ?? 0) === 0) {
        throw new BadRequestError(
          'Cannot renew without an active paid subscription. Please complete a new payment order.',
        );
      }
    }

    if (input.action === 'refund') {
      const orderQuery = input.orderId
        ? `payment_orders?select=id,gateway_order_id,payer_user_id,status&gateway_order_id=eq.${encodeURIComponent(input.orderId)}&limit=1`
        : `payment_orders?select=id,gateway_order_id,payer_user_id,status&payer_user_id=eq.${encodeURIComponent(session.userId)}&status=eq.paid&order=created_at.desc&limit=1`;
      const orderRes = await supabaseRestFetch<
        Array<{ id: string; gateway_order_id: string; payer_user_id: string; status: string }>
      >(orderQuery, { method: 'GET', useServiceRole: true });
      const targetOrder = orderRes.data?.[0];
      if (!targetOrder) {
        throw new NotFoundError('No paid payment order found to refund.');
      }
      if (targetOrder.payer_user_id !== session.userId && !session.roles.includes('super_admin')) {
        throw new UnauthorizedError('You can refund only your own payment order.');
      }
      if (targetOrder.status !== 'paid') {
        throw new BadRequestError(`Cannot refund an order in "${targetOrder.status}" state.`);
      }
      const patchOrderRes = await supabaseRestFetch(
        `payment_orders?id=eq.${encodeURIComponent(targetOrder.id)}`,
        {
          method: 'PATCH',
          useServiceRole: true,
          body: { status: 'refunded' },
        },
      );
      if (patchOrderRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to update payment order for refund.');
      }
      refundedOrderId = targetOrder.gateway_order_id;
      targetSubscriberId = targetOrder.payer_user_id;
    }

    const patchSubRes = await supabaseRestFetch(
      `subscriptions?subscriber_user_id=eq.${encodeURIComponent(targetSubscriberId)}`,
      {
        method: 'PATCH',
        useServiceRole: true,
        body: { status: nextStatus },
      },
    );
    if (patchSubRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to update subscription status.');
    }

    const summary = await getUserBillingSummary({ ...session, userId: targetSubscriberId });
    return {
      subscription: {
        ...summary.subscription,
        status: nextStatus,
      },
      refundedOrderId,
    };
  }

  assertLocalDevDatabaseFallback('Billing');

  const existingSub = userSubscriptions.get(session.userId) ?? {
    id: `sub_${randomUUID().slice(0, 10)}`,
    userId: session.userId,
    planCode: 'free-starter' as const,
    status: 'active' as const,
    activatedAt: new Date().toISOString(),
  };

  if (input.action === 'renew') {
    const hasPaidOrder = Array.from(paymentOrders.values()).some(
      (o) => o.payerUserId === session.userId && o.status === 'paid',
    );
    if (existingSub.status === 'cancelled' || (existingSub.planCode !== 'free-starter' && !hasPaidOrder)) {
      throw new BadRequestError(
        'Cannot renew a cancelled or refunded subscription without a new payment.',
      );
    }
    existingSub.status = 'active';
    existingSub.renewedAt = new Date().toISOString();
    userSubscriptions.set(session.userId, existingSub);
    logServerEvent('info', 'billing.subscription_renewed', {
      requestId,
      userId: session.userId,
      planCode: existingSub.planCode,
    });
    return { subscription: existingSub };
  }

  if (input.action === 'cancel') {
    existingSub.status = 'cancelled';
    existingSub.cancelledAt = new Date().toISOString();
    userSubscriptions.set(session.userId, existingSub);
    logServerEvent('info', 'billing.subscription_cancelled', {
      requestId,
      userId: session.userId,
      reason: input.reason ?? 'user_requested',
    });
    return { subscription: existingSub };
  }

  const targetOrder = input.orderId
    ? paymentOrders.get(input.orderId)
    : Array.from(paymentOrders.values()).find(
        (o) => o.payerUserId === session.userId && o.status === 'paid',
      );
  if (!targetOrder) {
    throw new NotFoundError('No paid payment order found to refund.');
  }
  if (targetOrder.payerUserId !== session.userId && !session.roles.includes('super_admin')) {
    throw new UnauthorizedError('You can refund only your own payment order.');
  }
  if (targetOrder.status !== 'paid') {
    throw new BadRequestError(`Cannot refund an order in "${targetOrder.status}" state.`);
  }

  targetOrder.status = 'refunded';
  const subscriberSub = userSubscriptions.get(targetOrder.payerUserId) ?? {
    id: `sub_${randomUUID().slice(0, 10)}`,
    userId: targetOrder.payerUserId,
    planCode: targetOrder.planCode,
    status: 'cancelled' as const,
    activatedAt: new Date().toISOString(),
  };
  subscriberSub.status = 'cancelled';
  subscriberSub.cancelledAt = new Date().toISOString();
  userSubscriptions.set(targetOrder.payerUserId, subscriberSub);

  logServerEvent('info', 'billing.payment_refunded', {
    requestId,
    orderId: targetOrder.id,
    actorUserId: session.userId,
    reason: input.reason ?? 'refund_requested',
  });

  return { subscription: subscriberSub, refundedOrderId: targetOrder.id };
}

export async function listBillingOverviewForAdmin() {
  if (isSupabaseAdminConfigured()) {
    const [ordersRes, subsRes, invRes] = await Promise.all([
      supabaseRestFetch<
        Array<{
          gateway_order_id: string;
          payer_user_id: string;
          gateway: string;
          amount_paise: number;
          status: PaymentOrderRecord['status'];
          created_at: string;
        }>
      >('payment_orders?select=*&order=created_at.desc&limit=25', {
        method: 'GET',
        useServiceRole: true,
      }),
      supabaseRestFetch<
        Array<{
          id: string;
          subscriber_user_id: string;
          status: SubscriptionRecord['status'];
          current_period_start: string;
          plans?: { code?: string } | null;
        }>
      >('subscriptions?select=id,subscriber_user_id,status,current_period_start,plans(code)&order=created_at.desc&limit=25', {
        method: 'GET',
        useServiceRole: true,
      }),
      supabaseRestFetch<Array<{ id: string }>>('invoices?select=id', {
        method: 'GET',
        useServiceRole: true,
      }),
    ]);

    return {
      plans: PLAN_CATALOG,
      orders: (ordersRes.data ?? []).map((o) => ({
        id: o.gateway_order_id,
        payerUserId: o.payer_user_id,
        planCode: inferPlanCodeFromAmount(o.amount_paise),
        method: (o.gateway.includes('upi') ? 'upi' : 'card') as 'upi' | 'card',
        amountPaise: o.amount_paise,
        currency: 'INR' as const,
        status: o.status,
        createdAt: o.created_at,
      })),
      subscriptions: (subsRes.data ?? []).map((s) => ({
        id: s.id,
        userId: s.subscriber_user_id,
        planCode: normalizePlanCode(s.plans?.code),
        status: s.status,
        activatedAt: s.current_period_start,
      })),
      invoicesCount: invRes.data?.length ?? 0,
    };
  }

  return {
    plans: PLAN_CATALOG,
    orders: Array.from(paymentOrders.values()),
    subscriptions: Array.from(userSubscriptions.values()),
    invoicesCount: userInvoices.length,
  };
}

export function resetLocalBillingState(): void {
  paymentOrders.clear();
  processedGatewayEvents.clear();
  userSubscriptions.clear();
  userInvoices.length = 0;
}
