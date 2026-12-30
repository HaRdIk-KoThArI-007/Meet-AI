import { getCustomerState, polarClient } from "@/lib/polar";
import { createTRPCRouter, protectedProcedure } from "@/trpc/init";
import { getUsage } from "./usage";

export const premiumRouter = createTRPCRouter({
  getCurrentSubscription: protectedProcedure.query(async ({ ctx }) => {
    const customer = await getCustomerState(ctx.auth.user.id);
    const subscription = customer?.activeSubscriptions[0];

    if (!subscription) {
      return null;
    }

    return polarClient.products.get({ id: subscription.productId });
  }),
  getProducts: protectedProcedure.query(async () => {
    const products = await polarClient.products.list({
      isArchived: false,
      isRecurring: true,
      sorting: ["price_amount"],
    });

    return products.result.items;
  }),
  getFreeUsage: protectedProcedure.query(async ({ ctx }) => {
    const customer = await getCustomerState(ctx.auth.user.id);

    if (customer?.activeSubscriptions[0]) {
      return null;
    }

    return getUsage(ctx.auth.user.id);
  }),
});
