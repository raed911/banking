import { getTranslations } from "next-intl/server";
import { requireMerchant } from "@/lib/auth/session";
import { isDriverOnly } from "@/lib/permissions";
import { DriverApp } from "./driver-app";

export async function generateMetadata() {
  return { title: (await getTranslations("driver"))("title") };
}

/** The driver's phone ("Livreur" role): his deliveries, the map to the customer, live location while on the way. */
export default async function DriverPage() {
  const { merchantId, membership } = await requireMerchant("deliveries.drive");
  return <DriverApp merchantId={merchantId} merchantName={membership.merchant.name} driverOnly={isDriverOnly(membership.role.permissions)} />;
}
