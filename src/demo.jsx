// Preview only, never on main: the whole dashboard on the sample shapes that are already in this
// repository's first import. It never asks the database. #phone shows it in a phone-size frame.
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import Dashboard from "@/pages/Dashboard";
import { ConfirmHost } from "@/components/ui/confirm";
import { Toaster } from "@/components/ui/toaster";
import shapes from "@/demo-shapes.json";
const root = createRoot(document.getElementById("root"));
if (location.hash === "#phone") root.render(<iframe title="phone" src="/demo.html#in" style={{ width: 360, height: 693, border: 0, display: "block", margin: "0 auto" }} />);
else {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["map_shapes"], shapes);
  for (const k of ["points_of_interest", "poi_topics", "place_labels"]) client.setQueryData([k], []);
  client.setQueryData(["layer_notes", "search"], new Map());
  root.render(<QueryClientProvider client={client}><Dashboard /><ConfirmHost /><Toaster /></QueryClientProvider>);
}
