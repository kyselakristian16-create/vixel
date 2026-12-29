import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLAN_CREDITS: Record<string, number> = { pro: 200, studio: 1000 };

export async function POST(request: Request) {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secretKey || !webhookSecret) {
    return NextResponse.json(
      {
        error:
          "Stripe webhook čeká na doplnění klíčů. Nastav STRIPE_SECRET_KEY a STRIPE_WEBHOOK_SECRET v .env.local.",
      },
      { status: 503 }
    );
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  const stripe = new Stripe(secretKey);
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Chybí stripe-signature hlavička." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const payload = await request.text();
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Neplatný podpis";
    return NextResponse.json({ error: `Webhook ověření selhalo: ${message}` }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.user_id;
    const plan = (session.metadata?.plan ?? "").toLowerCase();
    const credits = PLAN_CREDITS[plan] ?? Number(session.metadata?.credits ?? 0);

    if (!userId || !PLAN_CREDITS[plan]) {
      console.error("[api/stripe/webhook] chybí metadata user_id/plan", session.metadata);
      return NextResponse.json({ error: "Chybí metadata user_id/plan." }, { status: 400 });
    }

    const { url, anonKey } = getSupabaseEnv();
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await supabase.rpc("apply_stripe_purchase", {
      p_user_id: userId,
      p_plan: plan,
      p_credits: credits,
    });
    if (error) {
      console.error("[api/stripe/webhook] apply_stripe_purchase selhalo:", error.message);
      return NextResponse.json({ error: `Kredity se nepodařilo připsat: ${error.message}` }, { status: 500 });
    }
  }

  return NextResponse.json({ received: true });
}
