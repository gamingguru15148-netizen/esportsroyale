import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Route as TopUpRoute } from "./_authenticated/wallet_.topup";

function PreviewTopUp() {
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (ready && !import.meta.env.DEV) navigate({ to: "/wallet/topup", replace: true });
  }, [ready, navigate]);
  if (!import.meta.env.DEV) return null;
  if (!ready) return <div>Loading preview...</div>;
  const Component = TopUpRoute.options.component as ComponentType;
  return <Component />;
}

export const Route = createFileRoute("/preview-topup")({
  component: PreviewTopUp,
});
