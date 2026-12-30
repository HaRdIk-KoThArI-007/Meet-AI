import "server-only";
import { Polar } from "@polar-sh/sdk";
import { ResourceNotFound } from "@polar-sh/sdk/models/errors/resourcenotfound";

export const polarClient = new Polar({
  accessToken: process.env.POLAR_ACCESS_TOKEN,
  server: "sandbox",
});

/** Returns null for users that have no Polar customer yet, e.g. accounts created before billing existed. */
export const getCustomerState = async (userId: string) => {
  try {
    return await polarClient.customers.getStateExternal({ externalId: userId });
  } catch (error) {
    if (error instanceof ResourceNotFound) {
      return null;
    }
    throw error;
  }
};
