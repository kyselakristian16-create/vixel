import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLANS: Record<string, { name: string; amount: number; credits: number }> = {
  pro: { name: "Vixel Pro", amount: 19900, credits: 200 },
  studio: { name: "Vixel Studio", amount: 49900, credits: 1000 },
};

export async function POST(request: Request) {
  let plan = "";
  try {
    const body = (await request.json()) as { plan?: unknown };
    plan = String(body.plan ?? "").toLowerCase();
  } catch {
    // ignore
  }

  const meta = PLANS[plan];
  if (!meta) {
    return NextResponse.json({ error: "Neznámý tarif. Vyber Pro nebo Studio." }, { status: 400 });
  }

  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return NextResponse.json(
      {
        error:
          "Platby čekají na doplnění Stripe klíčů. Doplň STRIPE_SECRET_KEY (a STRIPE_WEBHOOK_SECRET) do .env.local a restartuj server.",
        code: "stripe_not_configured",
      },
      { status: 503 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase není nakonfigurované." }, { status: 500 });
  }

  const supabase = await createClient();
  let userId: string | null = null;
  try {
    const { data: claimsData } = await supabase.auth.getClaims();
    userId = typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;
  } catch {
    // ignore
  }
  if (!userId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  }
  if (!userId) {
    return NextResponse.json(
      { error: "Pro platbu se musíš nejdřív přihlásit.", code: "unauthorized" },
      { status: 401 }
    );
  }

  const origin = request.headers.get("origin") || new URL(request.url).origin;

  try {
    const stripe = new Stripe(secretKey);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "czk",
            unit_amount: meta.amount,
            product_data: {
              name: meta.name,
              description: `${meta.credits} kreditů pro Vixel`,
            },
          },
        },
      ],
      customer_email: undefined,
      metadata: {
        user_id: userId,
        plan,
        credits: String(meta.credits),
      },
      success_url: `${origin}/profile?payment=success`,
      cancel_url: `${origin}/profile?payment=cancel`,
    });

    if (!session.url) {
      return NextResponse.json({ error: "Stripe nevrátil platební odkaz." }, { status: 502 });
    }
    return NextResponse.json({ url: session.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Neznámá chyba";
    console.error("[api/stripe/checkout]", message);
    return NextResponse.json({ error: `Stripe platbu nešlo vytvořit: ${message}` }, { status: 502 });
  }
}
