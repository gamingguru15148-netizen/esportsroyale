import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Route as TopUpRoute } from "./_authenticated/wallet_.topup";

function PreviewTopUp() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!import.meta.env.DEV) return <Navigate to="/wallet/topup" replace />;
  if (!ready) return <div>Loading preview...</div>;
  const Component = TopUpRoute.options.component as ComponentType;
  return <Component />;
}

export const Route = createFileRoute("/preview-topup")({
  component: PreviewTopUp,
});
