"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isExperimentalRoute, useExperimentalFeatures } from "@/components/useExperimentalFeaturesStore";

/** Sends a visitor of an experimental page (typed URL, bookmark) to Dynamic RAD while the flag is off. */
export default function ExperimentalRouteGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const { enabled, ready } = useExperimentalFeatures();
  const blocked = ready && !enabled && isExperimentalRoute(pathname);

  useEffect(() => {
    if (blocked) router.replace("/dynamic-rad");
  }, [blocked, router]);

  return null;
}
