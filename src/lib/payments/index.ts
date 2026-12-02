import "server-only";
import { isProduction } from "@/lib/env";
import { mockProvider } from "./mock";
import { moyasarProvider } from "./moyasar";
import { PaymentConfigError, type PaymentProvider } from "./types";

const registry: Record<string, PaymentProvider> = { mock: mockProvider, moyasar: moyasarProvider };

export function getProvider(id?: string): PaymentProvider {
  const pid = id ?? process.env.PAYMENT_PROVIDER ?? "mock";
  const p = registry[pid];
  if (!p) throw new PaymentConfigError(`مزوّد دفع غير معروف: ${pid}`);
  if (p.id === "mock" && isProduction && process.env.ALLOW_MOCK_PAYMENTS_IN_PRODUCTION !== "true") {
    throw new PaymentConfigError("المزوّد التجريبي معطّل في الإنتاج. اضبط PAYMENT_PROVIDER على مزوّد حقيقي.");
  }
  return p;
}

export type { PaymentProvider };
